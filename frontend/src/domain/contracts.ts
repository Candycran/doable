import { hex, unhex, utf8 } from "../vault/format";
export class DomainError extends Error {
  constructor(public code: string) { super(code); this.name = "DomainError"; }
}
export function check(value: unknown, code: string): asserts value { if (!value) throw new DomainError(code); }
export const NAMESPACE = "103a989a-5338-4c7d-8499-09e1ecdd762f";
export async function uuid5(name: string, namespace = NAMESPACE) {
  const prefix = unhex(namespace.replace(/-/g, ""), 16), text = utf8(name);
  const input = new Uint8Array(prefix.length + text.length); input.set(prefix); input.set(text, prefix.length);
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-1", input)).slice(0, 16);
  bytes[6] = (bytes[6]! & 15) | 80; bytes[8] = (bytes[8]! & 63) | 128;
  const h = hex(bytes); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
/** Doable integer-only JCS subset: UTF-16 key ordering, unchanged valid Unicode, no floats,
 * no undefined or sparse arrays; null and absent keys are distinct. Not a general JCS library. */
export function canonical(value: unknown, depth = 0): string {
  check(depth < 48, "INVALID_JSON");
  if (value === null || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") { check(Number.isSafeInteger(value) && !Object.is(value, -0), "INVALID_JSON"); return String(value); }
  if (typeof value === "string") {
    check(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value), "INVALID_UNICODE");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    check(Object.keys(value).length === value.length, "INVALID_JSON");
    return `[${value.map(v => canonical(v, depth + 1)).join(",")}]`;
  }
  check(typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype, "INVALID_JSON");
  return `{${Object.keys(value).sort().map(k => `${canonical(k)}:${canonical((value as Record<string, unknown>)[k], depth + 1)}`).join(",")}}`;
}
export async function digest(value: unknown) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", utf8(canonical(value)))));
}
export type Intent = {
  protocol_version: 1; record_schema_version: 1; operation_id: string;
  origin_device_id: string | null; enrolment_state: "unbound" | "bound";
  entity_type: string; entity_ref: { id: string; } | { local_ref: string; };
  operation_type: string; base_revision: number | null; base_from_operation: string | null;
  depends_on: string[]; client_recorded_at: string; local_date: string | null; payload: unknown;
};
export type Pending = {
  intent: Intent; digest: string; state: "queued" | "blocked_dependency" | "awaiting_enrolment" | "awaiting_auth" | "in_flight" | "acknowledged" | "conflict" | "rejected" | "resolved_superseded" | "awaiting_declaration";
  blocked_by: string[]; receipt: SyncReceipt | null;
};
export type SyncReceipt = {
  operation_id: string; digest: string; status: "accepted" | "conflict" | "rejected" | "blocked" | "awaiting_declaration";
  result: {
    primary?: { id: string; local_id: string | null; kind: string; revision: number; } | null;
    group?: { epoch: string; seq: number; count: number; digest: string; } | null;
    blocked_by?: string[]; conflict_id?: string; code?: string; resolution?: string | null; server_received_at?: string;
  };
};
export const SYNC_CREDENTIALS = "dbb503b3-1845-4871-8c46-bdf2be6ff031";
export function validateReceipt(receipt: SyncReceipt) {
  const id = (value: unknown) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
  check(receipt && id(receipt.operation_id) && /^[0-9a-f]{64}$/.test(receipt.digest) && ["accepted", "conflict", "rejected", "blocked", "awaiting_declaration"].includes(receipt.status) && receipt.result && typeof receipt.result === "object", "INVALID_SYNC_RECEIPT");
  const { primary, group, blocked_by, conflict_id, server_received_at } = receipt.result;
  if (primary) check(id(primary.id) && (primary.local_id === null || id(primary.local_id)) && Number.isSafeInteger(primary.revision) && primary.revision > 0, "INVALID_RECEIPT_MAPPING");
  if (group) check(id(group.epoch) && Number.isSafeInteger(group.seq) && group.seq > 0 && group.seq < Number.MAX_SAFE_INTEGER && Number.isInteger(group.count) && group.count > 0 && group.count <= 5000 && /^[0-9a-f]{64}$/.test(group.digest), "INVALID_RECEIPT_GROUP");
  if (blocked_by) check(Array.isArray(blocked_by) && blocked_by.length <= 100 && blocked_by.every(id), "INVALID_RECEIPT_DEPENDENCIES");
  if (receipt.status === "conflict") check(id(conflict_id), "INVALID_CONFLICT_REFERENCE");
  if (["accepted", "conflict", "rejected"].includes(receipt.status)) check(typeof server_received_at === "string" && Number.isFinite(Date.parse(server_received_at)), "MISSING_SERVER_RECEIPT_TIME");
}
export function orderPending(pending: Pending[]) {
  const byId = new Map(pending.map(p => [p.intent.operation_id, p]));
  check(byId.size === pending.length, "DUPLICATE_ID");
  const indegree = new Map<string, number>(), children = new Map<string, string[]>(), done = new Map<string, Pending>();
  const ready: string[] = [], ordered: Pending[] = [];
  for (const p of pending) {
    const id = p.intent.operation_id, deps = [...new Set(p.intent.depends_on)].filter(d => byId.has(d));
    indegree.set(id, deps.length); if (!deps.length) ready.push(id);
    for (const d of deps) children.set(d, [...(children.get(d) ?? []), id]);
  }
  for (let i = 0; i < ready.length; i++) {
    const id = ready[i]!, p = byId.get(id)!;
    const missing = p.intent.depends_on.filter(d => !byId.has(d) || done.get(d)!.blocked_by.length > 0 || ["conflict", "rejected", "resolved_superseded", "awaiting_declaration"].includes(done.get(d)!.state));
    const terminal = ["acknowledged", "conflict", "rejected", "resolved_superseded"].includes(p.state);
    const result: Pending = terminal ? p : { ...p, state: missing.length ? "blocked_dependency" : p.state ?? "awaiting_enrolment", blocked_by: missing };
    ordered.push(result); done.set(id, result);
    for (const child of children.get(id) ?? []) { const left = indegree.get(child)! - 1; indegree.set(child, left); if (!left) ready.push(child); }
  }
  check(ordered.length === pending.length, "DEPENDENCY_CYCLE"); return ordered;
}
