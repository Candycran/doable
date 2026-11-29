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
  origin_device_id: null; enrolment_state: "unbound";
  entity_type: string; entity_ref: { id: string; } | { local_ref: string; };
  operation_type: string; base_revision: number | null; base_from_operation: string | null;
  depends_on: string[]; client_recorded_at: string; local_date: string | null; payload: unknown;
};
export type Pending = {
  intent: Intent; digest: string; state: "queued" | "blocked_dependency" | "awaiting_enrolment";
  blocked_by: string[]; receipt: null;
};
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
    const missing = p.intent.depends_on.filter(d => !byId.has(d) || done.get(d)!.blocked_by.length > 0);
    const result: Pending = { ...p, state: missing.length ? "blocked_dependency" : "awaiting_enrolment", blocked_by: missing };
    ordered.push(result); done.set(id, result);
    for (const child of children.get(id) ?? []) { const left = indegree.get(child)! - 1; indegree.set(child, left); if (!left) ready.push(child); }
  }
  check(ordered.length === pending.length, "DEPENDENCY_CYCLE"); return ordered;
}
