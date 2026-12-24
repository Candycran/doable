import { decodeRecovery } from "./crypto";
import { hex, jsonBytes, Kit, MAX_BYTES, PURPOSES, random, requireThat as check, unhex, utf8, uuid, validateWrapper } from "./format";
import { Vault } from "./vault";
import { RESTORE } from "../sync/storage";
import { digest, orderPending, Pending, SYNC_CREDENTIALS, validateReceipt } from "../domain/contracts";
import { domainRecords, stageEvents, StageRecord, SYNC_STATE, SyncState, validateEvent, validateRelationships, View } from "../domain/server-state";

export const LIMIT = 64 * 1024 * 1024;
const CHUNK = 512 * 1024, MAX_COUNT = 256;
const magic = "DoableBackup/1";
const suite = "HKDF-SHA256/recovery/AES-256-GCM";
type Bytes = Uint8Array<ArrayBuffer>;
type Cut = { vault: string; key: string; generation: string; revision: number; at: string; };
type Frame = { bytes: number; hash: string; };
const hash = async (data: Bytes) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", data)));
function word(n: number) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n);
  return b;
}
function params(n: number, header: string, label: string) {
  // One fresh archive key per export. Index 0 is reserved for the manifest.
  const iv = new Uint8Array(12);
  iv.set(word(n), 8);
  return { name: "AES-GCM", iv, tagLength: 128, additionalData: utf8(JSON.stringify([magic, label, header, n])) };
}
async function wrapping(kit: Kit, salt: Bytes) {
  check(kit.format === 1 && typeof kit.code === "string" && kit.code.length <= 128);
  validateWrapper(kit.wrapper, uuid(kit.vaultId), uuid(kit.keyId));
  check(kit.wrapper.kind === "recovery");
  const raw = await decodeRecovery(kit.code);
  try {
    const base = await crypto.subtle.importKey("raw", raw, "HKDF", false, ["deriveKey"]);
    return await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: utf8("Doable/backup/recovery-wrap/1") },
      base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  } finally { raw.fill(0); }
}
const importKey = (raw: Bytes) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
const decode = (bytes: Bytes) => new TextDecoder("utf-8", { fatal: true }).decode(bytes);
const parse = (bytes: Bytes) => JSON.parse(decode(bytes));
const banned = /^(?:device_secret|authorization|cookie|session_token|csrf_token|client_secret|id_token|access_token|refresh_token|passphrase|recovery_secret|raw_key)$/i;
function inspect(value: unknown, depth = 0) {
  check(depth < 40);
  if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) {
    check(!banned.test(k)); inspect(v, depth + 1);
  }
}

async function validate(rows: View, guard: () => void) {
  const seen = new Set<string>(), queue: Pending[] = [];
  const totals = Object.fromEntries(PURPOSES.map(p => [p, 0]));
  for (const row of rows) {
    guard();
    check(PURPOSES.includes(row.purpose) && uuid(row.id) && Number.isSafeInteger(row.revision) && row.revision > 0);
    check(row.id !== SYNC_CREDENTIALS && row.id !== RESTORE && Object.keys(row).sort().join() === "id,purpose,revision,value");
    const key = row.purpose + row.id;
    check(!seen.has(key)); seen.add(key); totals[row.purpose]!++;
    jsonBytes(row.value); inspect(row.value);
    const v = row.value as Record<string, unknown>;
    if (row.purpose === "outbox") {
      const p = row.value as Pending;
      check(p.intent.protocol_version === 1 && p.intent.record_schema_version === 1 && row.id === p.intent.operation_id);
      check(p.intent.depends_on.length <= 20 && p.intent.depends_on.every(x => uuid(x)) && p.digest === await digest(p.intent));
      check(["queued", "blocked_dependency", "awaiting_enrolment", "awaiting_auth", "in_flight", "acknowledged",
        "conflict", "rejected", "resolved_superseded", "awaiting_declaration"].includes(p.state));
      if (p.receipt) {
        validateReceipt(p.receipt);
        check(p.receipt.operation_id === row.id && p.digest === p.receipt.digest);
      }
      if (p.state === "acknowledged") check(p.receipt?.status === "accepted");
      if (p.state === "conflict") check(p.receipt?.status === "conflict");
      queue.push(p);
    }
    if (row.purpose === "aliases") {
      uuid(String(v.local_id)); uuid(String(v.creation_operation_id));
      if (v.canonical_id !== null) uuid(String(v.canonical_id));
    }
    if (row.purpose === "records") {
      uuid(String(v.id));
      check(Number.isSafeInteger(v.local_revision) && Number(v.local_revision) > 0 &&
        ["vision", "cycle", "goal", "habit", "schedule", "week", "occurrence", "activity", "outcome", "journal"].includes(String(v.kind)));
    }
    if (row.purpose === "shadow") {
      const stage = row.value as StageRecord;
      check(stage.kind === "sync_stage"); uuid(stage.stage_id);
      for (const event of stageEvents(stage)) validateEvent(event);
    }
  }
  const state = rows.find(r => r.purpose === "control" && r.id === SYNC_STATE)?.value as SyncState;
  check(state?.protocol_version === 1 && typeof state.applied_cursor === "string" && Number.isSafeInteger(state.applied_seq));
  uuid(state.owner_id); uuid(state.device_id); uuid(state.epoch); uuid(state.base_stage);
  orderPending(queue);
  for (const p of queue) check(p.intent.depends_on.every(id => seen.has("outbox" + id)));
  validateRelationships(domainRecords(rows));
  guard();
  return { owner: state.owner_id, totals, pending: queue.filter(p => !["acknowledged", "resolved_superseded"].includes(p.state)).length };
}

export async function createBackup(vault: Vault, kit: Kit) {
  return vault.exportCut(kit, async (all, h, guard) => {
    const rows = all.filter(r => r.purpose !== "control" || ![SYNC_CREDENTIALS, RESTORE].includes(r.id));
    const summary = await validate(rows, guard);
    const cut: Cut = { vault: h.vaultId, key: h.keyId, generation: h.generation, revision: h.revision, at: new Date().toISOString() };
    const groups: string[][] = [[]];
    let size = 0, total = 0;
    for (const row of rows) {
      const line = JSON.stringify(row) + "\n";
      const length = utf8(line).length;
      total += length; check(total < LIMIT && length <= CHUNK, "BACKUP_LIMIT");
      if (size + length > CHUNK) { groups.push([]); size = 0; }
      groups.at(-1)!.push(line); size += length;
    }
    check(groups.length <= MAX_COUNT, "BACKUP_LIMIT");
    const raw = random(32), salt = random(16);
    const meta = [magic, 1, suite, crypto.randomUUID(), hex(salt), groups.length];
    const wrap = await wrapping(kit, salt);
    let key: CryptoKey, wrapped: string;
    try {
      key = await importKey(raw);
      wrapped = hex(new Uint8Array(await crypto.subtle.encrypt(params(0, JSON.stringify(meta), "key"), wrap, raw)));
    } finally { raw.fill(0); }
    const header = JSON.stringify([...meta, wrapped]);
    const frames: Frame[] = [], parts: Bytes[] = [word(utf8(header).length), utf8(header)];
    for (const [index, group] of groups.entries()) {
      guard();
      const plain = utf8(group.join("")); group.length = 0;
      const cipher = new Uint8Array(await crypto.subtle.encrypt(params(index + 1, header, "chunk"), key, plain));
      plain.fill(0);
      frames.push({ bytes: cipher.length, hash: await hash(cipher) });
      parts.push(word(cipher.length), cipher);
    }
    const manifest = jsonBytes({ cut, count: rows.length, frames, ...summary });
    const tail = new Uint8Array(await crypto.subtle.encrypt(params(0, header, "manifest"), key, manifest));
    parts.push(word(tail.length), tail);
    const file = new Blob(parts, { type: "application/octet-stream" });
    check(file.size <= LIMIT, "BACKUP_LIMIT"); guard();
    return { file, cut, pending: summary.pending, count: rows.length };
  });
}

export async function readBackup(file: Blob, kit: Kit, guard: () => void, owner?: string) {
  check(file.size <= LIMIT && file.size >= 128, "BACKUP_LIMIT");
  let offset = 0;
  const next = async (max: number) => {
    guard(); check(offset + 4 <= file.size);
    const len = new DataView(await file.slice(offset, offset + 4).arrayBuffer()).getUint32(0);
    offset += 4; check(len > 0 && len <= max && offset + len <= file.size);
    const bytes = new Uint8Array(await file.slice(offset, offset + len).arrayBuffer());
    offset += len; guard(); return bytes;
  };
  const header = decode(await next(1024));
  const meta = JSON.parse(header);
  check(Array.isArray(meta) && meta.length === 7 && header === JSON.stringify(meta) && meta[0] === magic && meta[1] === 1 && meta[2] === suite);
  uuid(meta[3]);
  const count = meta[5];
  check(Number.isSafeInteger(count) && count > 0 && count <= MAX_COUNT);
  const wrap = await wrapping(kit, unhex(meta[4], 16));
  const raw = new Uint8Array(await crypto.subtle.decrypt(params(0, JSON.stringify(meta.slice(0, 6)), "key"), wrap, unhex(meta[6], 48)));
  let key: CryptoKey;
  try { key = await importKey(raw); } finally { raw.fill(0); }
  const rows: View = [], frames: Frame[] = [];
  try {
    for (let i = 1; i <= count; i++) {
      const part = await next(CHUNK + 16);
      frames.push({ bytes: part.length, hash: await hash(part) });
      const bytes = new Uint8Array(await crypto.subtle.decrypt(params(i, header, "chunk"), key, part));
      guard();
      const lines = decode(bytes).split("\n"); bytes.fill(0);
      check(lines.pop() === "" && rows.length + lines.length <= 100000);
      for (const line of lines) { check(utf8(line).length <= MAX_BYTES + 256); rows.push(JSON.parse(line)); }
    }
    const tail = await next(MAX_BYTES + 16);
    check(offset === file.size);
    const manifest = parse(new Uint8Array(await crypto.subtle.decrypt(params(0, header, "manifest"), key, tail)));
    const cut = manifest.cut as Cut;
    check(cut.vault === kit.vaultId && cut.key === kit.keyId && uuid(cut.generation) && Number.isSafeInteger(cut.revision) &&
      Number.isFinite(Date.parse(cut.at)) && (!owner || owner === manifest.owner));
    const summary = await validate(rows, guard);
    check(JSON.stringify(manifest) === JSON.stringify({ cut, count: rows.length, frames, ...summary }));
    return { rows, cut, ...summary };
  } catch (error) { rows.length = 0; throw error; }
}

// A new, undiscoverable database owns its own random root, packet addresses and nonce ledger.
// The caller must verify the saved new kit before any write and explicitly approve activation.
export async function restoreBackup(target: Vault, saved: Kit, file: Blob, source: Kit, guard: () => void, owner?: string) {
  check((await target.db.meta.get("restore"))?.value === "incomplete" && target.vaultId !== source.vaultId);
  guard();
  await target.confirmRecovery(saved);
  const archive = await readBackup(file, source, guard, owner);
  const rows = archive.rows;
  try {
    const state = rows.find(r => r.id === SYNC_STATE)!.value as SyncState;
    rows.push({
      purpose: "control", id: RESTORE, revision: 1, value: {
        required: true, owner: archive.owner, source: state.device_id
      }
    });
    for (let offset = 0; offset < rows.length; offset += 64) {
      guard();
      const batch = rows.slice(offset, offset + 64);
      await target.transact([], async () => ({
        writes: batch.map(({ id, purpose, value }) => ({ id, purpose, expectedRevision: 0, value })), result: undefined
      }));
    }
    const expected = new Map(rows.map(r => [r.purpose + r.id, r.value]));
    await target.transact([...PURPOSES], async opened => {
      guard(); check(opened.length === expected.size);
      for (const r of opened) check(JSON.stringify(r.value) === JSON.stringify(expected.get(r.purpose + r.id)));
      return { writes: [], result: undefined };
    }, true);
    guard();
    await target.activateRestore();
  } finally { rows.length = 0; }
}
