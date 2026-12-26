import { argon2id } from "hash-wasm";
import {
  aad, ARGON, Header, hex, Kit, Meta, normalizePassphrase, Packet, Profile, random,
  requireThat, unhex, utf8, validateHeader, validateMeta, validateProfile, validateWrapper, VaultError, Wrapper
} from "./format";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export async function recoveryCode(bytes: Uint8Array<ArrayBuffer>) {
  requireThat(bytes.length === 32);
  let bits = 0, acc = 0, s = "";
  for (const b of bytes) {
    acc = (acc << 8) | b; bits += 8;
    while (bits >= 5) { bits -= 5; s += alphabet[(acc >>> bits) & 31]; }
  }
  if (bits) s += alphabet[(acc << (5 - bits)) & 31];
  const checksum = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).slice(0, 8);
  return `DOABLE1-${s.match(/.{1,4}/g)!.join("-")}-${checksum}`;
}
export async function decodeRecovery(code: string) {
  requireThat(typeof code === "string" && code.length <= 128, "WRONG_SECRET_OR_CORRUPT");
  const compact = code.replace(/[\s-]/g, "").toUpperCase();
  requireThat(/^DOABLE1[A-Z2-7]{52}[0-9A-F]{8}$/.test(compact), "WRONG_SECRET_OR_CORRUPT");
  const encoded = compact.slice(7, 59);
  let bits = 0, acc = 0;
  const out: number[] = [];
  for (const c of encoded) {
    acc = (acc << 5) | alphabet.indexOf(c); bits += 5;
    if (bits >= 8) { bits -= 8; out.push((acc >>> bits) & 255); }
  }
  const bytes = Uint8Array.from(out);
  const canonical = (await recoveryCode(bytes)).replace(/-/g, "").toUpperCase();
  requireThat(canonical === compact, "WRONG_SECRET_OR_CORRUPT");
  return bytes;
}
function wrapperAAD(w: Omit<Wrapper, "ciphertext">) {
  return utf8(JSON.stringify(["DoableWrap", 1, w.vaultId, w.keyId, w.kind, w.profile, w.salt, w.nonce]));
}
export async function derivePassphrase(passphrase: string, profile: Profile, salt: Uint8Array<ArrayBuffer>) {
  validateProfile(profile, "passphrase"); requireThat(salt.length === 16);
  const bytes = utf8(normalizePassphrase(passphrase));
  try {
    let raw: Uint8Array<ArrayBuffer>;
    if (profile.name === "argon2id") {
      raw = new Uint8Array(await argon2id({
        password: bytes, salt, memorySize: profile.memory,
        iterations: profile.iterations, parallelism: profile.parallelism, hashLength: 32, outputType: "binary"
      }));
    } else {
      requireThat(profile.name === "pbkdf2");
      const material = await crypto.subtle.importKey("raw", bytes, "PBKDF2", false, ["deriveBits"]);
      raw = new Uint8Array(await crypto.subtle.deriveBits({
        name: "PBKDF2", hash: "SHA-256", salt,
        iterations: profile.iterations
      }, material, 256));
    }
    try { return await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]); }
    finally { raw.fill(0); }
  } finally { bytes.fill(0); }
}
async function recoveryKey(code: string, salt: Uint8Array<ArrayBuffer>) {
  const raw = await decodeRecovery(code);
  try {
    const base = await crypto.subtle.importKey("raw", raw, "HKDF", false, ["deriveKey"]);
    return await crypto.subtle.deriveKey({
      name: "HKDF", hash: "SHA-256", salt,
      info: utf8("Doable/recovery-wrap/1")
    }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  } finally { raw.fill(0); }
}
async function wrappingKey(secret: string, w: Omit<Wrapper, "ciphertext">) {
  return w.kind === "recovery" ? recoveryKey(secret, unhex(w.salt, 16))
    : derivePassphrase(secret, w.profile, unhex(w.salt, 16));
}
async function wrap(raw: Uint8Array<ArrayBuffer>, secret: string, kind: Wrapper["kind"], vaultId: string,
  keyId: string, profile: Profile): Promise<Wrapper> {
  validateProfile(profile, kind);
  // Each envelope uses an independently salted KEK, for one encryption only.
  const w = { format: 1 as const, vaultId, keyId, kind, profile, salt: hex(random(16)), nonce: hex(random(12)) };
  const key = await wrappingKey(secret, w);
  const ciphertext = await crypto.subtle.encrypt({
    name: "AES-GCM", iv: unhex(w.nonce),
    additionalData: wrapperAAD(w), tagLength: 128
  }, key, raw);
  return { ...w, ciphertext: hex(new Uint8Array(ciphertext)) };
}
async function unwrap(w: Wrapper, secret: string) {
  validateWrapper(w, w.vaultId, w.keyId);
  try {
    const key = await wrappingKey(secret, w);
    return new Uint8Array(await crypto.subtle.decrypt({
      name: "AES-GCM", iv: unhex(w.nonce),
      additionalData: wrapperAAD(w), tagLength: 128
    }, key, unhex(w.ciphertext, 48)));
  } catch { throw new VaultError("WRONG_SECRET_OR_CORRUPT"); }
}

export class VaultCrypto {
  private roots = new Map<string, { vaultId: string; root: CryptoKey; }>();
  private used = new Set<string>();
  private async importRoot(raw: Uint8Array<ArrayBuffer>, h: { keyId: string; vaultId: string; }) {
    this.roots.set(h.keyId, {
      vaultId: h.vaultId,
      root: await crypto.subtle.importKey("raw", raw, "HKDF", false, ["deriveKey"])
    });
  }
  private async purpose(keyId: string, vaultId: string, purpose: string, hmac = false) {
    const root = this.roots.get(keyId);
    requireThat(root?.vaultId === vaultId, "LOCKED");
    return crypto.subtle.deriveKey({
      name: "HKDF", hash: "SHA-256", salt: utf8(`${vaultId}:${keyId}`),
      info: utf8(`Doable/1/${purpose}`)
    }, root.root,
      hmac ? { name: "HMAC", hash: "SHA-256", length: 256 } : { name: "AES-GCM", length: 256 }, false,
      hmac ? ["sign", "verify"] : ["encrypt", "decrypt"]);
  }
  private headerBytes(h: Header) {
    // lockEpoch is an untrusted cross-tab fence, not a cryptographic time/authority claim.
    return utf8(JSON.stringify([h.format, h.vaultId, h.keyId, h.generation, h.revision, h.schema,
    // Only unpublished headers use this suffix. Active format-1 bindings stay byte-identical.
    h.recoveryVerified, h.passphrase, h.recovery, ...(h.staging ? ["restore-incomplete"] : [])]));
  }
  async stamp(h: Header): Promise<Header> {
    const key = await this.purpose(h.keyId, h.vaultId, "header", true);
    return { ...h, binding: hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, this.headerBytes(h)))) };
  }
  async verifyHeader(h: Header) {
    validateHeader(h);
    const key = await this.purpose(h.keyId, h.vaultId, "header", true);
    requireThat(await crypto.subtle.verify("HMAC", key, unhex(h.binding, 32), this.headerBytes(h)), "CORRUPT_HEADER");
  }
  async create(vaultId: string, passphrase: string, profile: Profile = ARGON) {
    normalizePassphrase(passphrase); validateProfile(profile, "passphrase");
    const raw = random(32), recovery = random(32);
    try {
      const code = await recoveryCode(recovery);
      let h: Header = {
        key: "header", format: 1, vaultId, keyId: crypto.randomUUID(), generation: crypto.randomUUID(),
        revision: 1, lockEpoch: 0, schema: 1, recoveryVerified: false, binding: "",
        passphrase: undefined!, recovery: undefined!
      };
      h.passphrase = await wrap(raw, passphrase, "passphrase", vaultId, h.keyId, profile);
      h.recovery = await wrap(raw, code, "recovery", vaultId, h.keyId, { name: "recovery" });
      await this.importRoot(raw, h); h = await this.stamp(h);
      return { header: h, kit: { format: 1 as const, vaultId, keyId: h.keyId, code, wrapper: h.recovery } };
    } finally { raw.fill(0); recovery.fill(0); }
  }
  async unlock(h: Header, secret: string, recovery = false) {
    validateHeader(h);
    const raw = await unwrap(recovery ? h.recovery : h.passphrase, secret);
    try { await this.importRoot(raw, h); await this.verifyHeader(h); }
    catch (error) { this.roots.delete(h.keyId); throw error; }
    finally { raw.fill(0); }
  }
  async changePassphrase(h: Header, oldSecret: string, next: string, recovery = false, profile?: Profile) {
    await this.verifyHeader(h); normalizePassphrase(next);
    const raw = await unwrap(recovery ? h.recovery : h.passphrase, oldSecret);
    try {
      return await this.stamp({
        ...h, revision: h.revision + 1,
        passphrase: await wrap(raw, next, "passphrase", h.vaultId, h.keyId, profile ?? h.passphrase.profile)
      });
    } finally { raw.fill(0); }
  }
  async newRecovery(h: Header, passphrase: string) {
    await this.verifyHeader(h);
    const raw = await unwrap(h.passphrase, passphrase), secret = random(32);
    try {
      const code = await recoveryCode(secret);
      const wrapper = await wrap(raw, code, "recovery", h.vaultId, h.keyId, { name: "recovery" });
      return {
        header: await this.stamp({ ...h, revision: h.revision + 1, recoveryVerified: false, recovery: wrapper }),
        kit: { format: 1 as const, vaultId: h.vaultId, keyId: h.keyId, code, wrapper }
      };
    } finally { raw.fill(0); secret.fill(0); }
  }
  async verifyKit(h: Header, kit: Kit) {
    requireThat(kit?.format === 1 && kit.vaultId === h.vaultId && kit.keyId === h.keyId
      && JSON.stringify(kit.wrapper) === JSON.stringify(h.recovery), "WRONG_SECRET_OR_CORRUPT");
    const raw = await unwrap(kit.wrapper, kit.code);
    try {
      // Verify recovered bytes against the authenticated header without replacing the active root.
      const other = new VaultCrypto(); await other.importRoot(raw, h); await other.verifyHeader(h);
      return true;
    } finally { raw.fill(0); }
  }
  async seal(meta: Meta, nonce: string, value: Uint8Array<ArrayBuffer>): Promise<Packet> {
    validateMeta(meta); unhex(nonce, 12);
    const keyId = `${meta.keyId}:${meta.purpose}:${nonce}`;
    requireThat(!this.used.has(keyId), "NONCE_REUSE"); this.used.add(keyId);
    const key = await this.purpose(meta.keyId, meta.vaultId, meta.purpose);
    try {
      const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: unhex(nonce), additionalData: aad(meta), tagLength: 128 }, key, value);
      return { ...meta, nonce, ciphertext: hex(new Uint8Array(ct)) };
    } finally { value.fill(0); }
  }
  async open(packet: Packet) {
    validateMeta(packet);
    return this.decrypt(packet, await this.purpose(packet.keyId, packet.vaultId, packet.purpose));
  }
  // A single serial worker request. Only read-only AES operations overlap and the
  // derived key never leaves this batch. Settle every operation before returning.
  async openBatch(packets: Packet[]) {
    requireThat(packets.length > 0 && packets.length <= 32, "INVALID_REQUEST");
    const first = packets[0]!;
    let chars = 0;
    for (const packet of packets) {
      validateMeta(packet);
      requireThat(packet.keyId === first.keyId && packet.vaultId === first.vaultId &&
        packet.generation === first.generation && packet.purpose === first.purpose &&
        typeof packet.ciphertext === "string", "CORRUPT_RECORD");
      chars += packet.ciphertext.length;
    }
    requireThat(chars <= 1024 * 1024, "INVALID_REQUEST");
    const key = await this.purpose(first.keyId, first.vaultId, first.purpose);
    const results = await Promise.allSettled(packets.map(packet => this.decrypt(packet, key)));
    return results.map(result => {
      if (result.status === "rejected") throw result.reason;
      return result.value;
    });
  }
  private async decrypt(packet: Packet, key: CryptoKey) {
    const ct = unhex(packet.ciphertext); requireThat(ct.length >= 16);
    try {
      const raw = new Uint8Array(await crypto.subtle.decrypt({
        name: "AES-GCM", iv: unhex(packet.nonce),
        additionalData: aad(packet), tagLength: 128
      }, key, ct));
      try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)) as unknown; }
      finally { raw.fill(0); }
    } catch { throw new VaultError("CORRUPT_RECORD"); }
  }
}
