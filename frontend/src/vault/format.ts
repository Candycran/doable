// Browser vault format. Metadata is intentionally limited to opaque IDs and versions.
export const FORMAT = 1;
export const MAX_BYTES = 256 * 1024;
export const ATTEMPT_LIMIT = 2 ** 24;
export const PURPOSES = ["records", "outbox", "history", "drafts", "shadow", "aliases", "conflicts", "control"] as const;
export type Purpose = typeof PURPOSES[number];
export type Profile = { name: "argon2id"; memory: number; iterations: number; parallelism: 1; }
  | { name: "pbkdf2"; iterations: number; } | { name: "recovery"; };
export const ARGON: Profile = { name: "argon2id", memory: 65536, iterations: 3, parallelism: 1 };
export const PBKDF2: Profile = { name: "pbkdf2", iterations: 1000000 };
export type Wrapper = {
  format: 1; vaultId: string; keyId: string; kind: "passphrase" | "recovery";
  profile: Profile; salt: string; nonce: string; ciphertext: string;
};
export type Header = {
  key: "header"; format: 1; vaultId: string; keyId: string; generation: string;
  revision: number; lockEpoch: number; schema: number; recoveryVerified: boolean; binding: string; staging?: true;
  passphrase: Wrapper; recovery: Wrapper;
};
export type Kit = { format: 1; vaultId: string; keyId: string; code: string; wrapper: Wrapper; };
export type Packet = {
  format: 1; vaultId: string; keyId: string; generation: string; purpose: Purpose;
  id: string; revision: number; schema: number; nonce: string; ciphertext: string;
};
export type Meta = Omit<Packet, "nonce" | "ciphertext">;
export class VaultError extends Error {
  constructor(public readonly code: string) { super(code); this.name = "VaultError"; }
}
export function requireThat(value: unknown, code = "INVALID_FORMAT"): asserts value {
  if (!value) throw new VaultError(code);
}
export function uuid(value: string) {
  requireThat(typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value));
  return value;
}
const digits = "0123456789abcdef";
const pairs = Array.from({ length: 256 }, (_, i) => digits[i >> 4]! + digits[i & 15]!);
export function hex(bytes: Uint8Array<ArrayBuffer>) {
  const native = (bytes as { toHex?: () => string; }).toHex;
  if (native) return native.call(bytes);
  let result = "";
  for (let i = 0; i < bytes.length; i += 4096) {
    const chunk: string[] = [];
    for (let j = i; j < Math.min(bytes.length, i + 4096); j++) chunk.push(pairs[bytes[j]!]!);
    result += chunk.join("");
  }
  return result;
}
export function unhex(value: string, size?: number) {
  requireThat(typeof value === "string" && value.length <= (MAX_BYTES + 16) * 2 && value.length > 0 && value.length % 2 === 0 && !/[^0-9a-f]/.test(value));
  requireThat(size === undefined || value.length === size * 2);
  const native = (Uint8Array as { fromHex?: (text: string) => Uint8Array<ArrayBuffer>; }).fromHex;
  if (native) return native(value);
  const bytes = new Uint8Array(value.length / 2);
  const nibble = (code: number) => code <= 57 ? code - 48 : code - 87;
  for (let i = 0; i < bytes.length; i++) bytes[i] = nibble(value.charCodeAt(2 * i)) * 16 + nibble(value.charCodeAt(2 * i + 1));
  return bytes;
}
export const random = (size: number) => crypto.getRandomValues(new Uint8Array(size));
export const utf8 = (s: string) => new TextEncoder().encode(s);
export function jsonBytes(value: unknown) {
  // Reject lossy/non-JSON values rather than quietly converting private state.
  const walk = (v: unknown, depth = 0): void => {
    requireThat(depth <= 32, "PAYLOAD_TOO_LARGE");
    if (v === null || typeof v === "boolean" || typeof v === "string") return;
    if (typeof v === "number") { requireThat(Number.isSafeInteger(v)); return; }
    if (Array.isArray(v)) { v.forEach(x => walk(x, depth + 1)); return; }
    requireThat(typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype);
    for (const [k, x] of Object.entries(v)) {
      requireThat(!["__proto__", "constructor", "prototype", "access_token", "refresh_token", "passphrase", "recovery_secret", "raw_key"].includes(k));
      walk(x, depth + 1);
    }
  };
  walk(value);
  const b = utf8(JSON.stringify(value));
  requireThat(b.length <= MAX_BYTES, "PAYLOAD_TOO_LARGE");
  return b;
}
export function validateProfile(p: Profile, kind: Wrapper["kind"]) {
  requireThat(p && typeof p === "object");
  if (kind === "recovery") { requireThat(p.name === "recovery" && Object.keys(p).length === 1); return; }
  if (p.name === "argon2id") {
    requireThat(Object.keys(p).length === 4 && Number.isInteger(p.memory) && p.memory >= 65536 && p.memory <= 131072
      && Number.isInteger(p.iterations) && p.iterations >= 3 && p.iterations <= 10 && p.parallelism === 1, "UNSUPPORTED_KDF");
  } else {
    requireThat(p.name === "pbkdf2" && Object.keys(p).length === 2 && Number.isInteger(p.iterations)
      && p.iterations >= 600000 && p.iterations <= 5000000, "UNSUPPORTED_KDF");
  }
}
export function normalizePassphrase(value: string) {
  requireThat(typeof value === "string", "WEAK_PASSPHRASE");
  const result = value.normalize("NFC");
  requireThat(Array.from(result).length >= 16 && utf8(result).length <= 256
    && !/^\p{N}+$/u.test(result) && new Set(Array.from(result)).size > 1, "WEAK_PASSPHRASE");
  return result;
}
export function validateWrapper(w: Wrapper, vaultId: string, keyId: string) {
  requireThat(w && w.format === FORMAT && w.vaultId === vaultId && w.keyId === keyId);
  uuid(w.vaultId); uuid(w.keyId);
  requireThat(w.kind === "passphrase" || w.kind === "recovery");
  validateProfile(w.profile, w.kind); unhex(w.salt, 16); unhex(w.nonce, 12); unhex(w.ciphertext, 48);
}
export function validateHeader(h: Header) {
  requireThat(h && h.key === "header" && h.format === FORMAT && Number.isSafeInteger(h.revision)
    && h.revision >= 1 && Number.isSafeInteger(h.lockEpoch) && h.lockEpoch >= 0
    && h.schema === 1 && typeof h.recoveryVerified === "boolean", "UNSUPPORTED_FORMAT");
  uuid(h.vaultId); uuid(h.keyId); uuid(h.generation);
  unhex(h.binding, 32);
  validateWrapper(h.passphrase, h.vaultId, h.keyId); validateWrapper(h.recovery, h.vaultId, h.keyId);
  requireThat(h.passphrase.kind === "passphrase" && h.recovery.kind === "recovery");
}
export function validateMeta(m: Meta) {
  requireThat(m.format === FORMAT && PURPOSES.includes(m.purpose) && m.schema === 1
    && Number.isSafeInteger(m.revision) && m.revision > 0);
  uuid(m.vaultId); uuid(m.keyId); uuid(m.generation); uuid(m.id);
}
export function aad(m: Meta) {
  validateMeta(m);
  return utf8(JSON.stringify(["Doable", FORMAT, m.vaultId, m.keyId, m.generation, m.purpose, m.id, m.schema, m.revision]));
}
export const packetKey = (p: Pick<Packet, "generation" | "purpose" | "id">) => [p.generation, p.purpose, p.id];
