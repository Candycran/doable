import schemas from "../../../shared/contracts/domain-inputs.json";
import timezones from "../../../shared/contracts/timezones.json";
import { boundaries, localDate } from "./calculations";
import { canonical, check } from "./contracts";
export type SchemaName = keyof typeof schemas;
type Schema = {
  $ref?: string; $defs?: Record<string, Schema>; anyOf?: Schema[]; type?: string; format?: string;
  properties?: Record<string, Schema>; required?: string[]; default?: unknown; enum?: unknown[];
  minLength?: number; maxLength?: number; minimum?: number; maximum?: number; maxItems?: number; items?: Schema;
};
export const trim = (s: string) => s.replace(/^[\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/gu, "");
export function decimal(value: unknown): bigint {
  check(typeof value === "string" && /^-?(0|[1-9]\d{0,11})(\.\d{1,6})?$/.test(value), "INVALID_INPUT");
  const negative = value.startsWith("-"); const [whole, part = ""] = value.replace(/^-/, "").split(".");
  return (negative ? -1n : 1n) * (BigInt(whole!) * 1000000n + BigInt(part.padEnd(6, "0")));
}
export function date(value: unknown): asserts value is string {
  check(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value), "INVALID_INPUT");
  try { boundaries(value); } catch { check(false, "INVALID_INPUT"); }
}
export function identifier(value: unknown): asserts value is string {
  check(typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value), "INVALID_INPUT");
}
function parse(value: unknown, rule: Schema, root: Schema): unknown {
  if (rule.$ref) return parse(value, root.$defs![rule.$ref.split("/").at(-1)!]!, root);
  if (rule.anyOf) {
    for (const choice of rule.anyOf) { try { return parse(value, choice, root); } catch { /* Try nullable alternative. */ } }
    check(false, "INVALID_INPUT");
  }
  if (rule.type === "null") { check(value === null, "INVALID_INPUT"); return null; }
  if (rule.type === "object") {
    check(!!value && typeof value === "object" && !Array.isArray(value), "INVALID_INPUT");
    const input = value as Record<string, unknown>, output: Record<string, unknown> = {};
    check(Object.keys(input).every(k => Object.hasOwn(rule.properties!, k)), "INVALID_INPUT");
    for (const key of rule.required ?? []) check(Object.hasOwn(input, key), "INVALID_INPUT");
    for (const [key, field] of Object.entries(rule.properties ?? {})) {
      if (Object.hasOwn(input, key)) output[key] = parse(input[key], field, root);
      else if (Object.hasOwn(field, "default")) output[key] = structuredClone(field.default);
      else if (field.type === "array") output[key] = [];
    }
    return output;
  }
  if (rule.type === "array") {
    check(Array.isArray(value) && value.length <= (rule.maxItems ?? 5000), "INVALID_INPUT");
    return value.map(v => parse(v, rule.items!, root));
  }
  if (rule.type === "string") {
    check(typeof value === "string", "INVALID_INPUT");
    if (rule.format === "date" || rule.format === "uuid" || rule.enum) check(value === trim(value), "INVALID_INPUT");
    value = trim(value);
    const s = value as string; canonical(s);
    const length = /[\uD800-\uDBFF]/.test(s) ? Array.from(s).length : s.length;
    check(length >= (rule.minLength ?? 0) && length <= (rule.maxLength ?? 10000), "INVALID_INPUT");
    if (rule.format === "decimal" && decimal(s) === 0n && s.startsWith("-")) value = s.slice(1);
    if (rule.format === "date") date(s);
    if (rule.format === "uuid") identifier(s);
  } else if (rule.type === "integer") check(typeof value === "number" && Number.isSafeInteger(value)
    && value >= (rule.minimum ?? -Number.MAX_SAFE_INTEGER) && value <= (rule.maximum ?? Number.MAX_SAFE_INTEGER), "INVALID_INPUT");
  else if (rule.type === "boolean") check(typeof value === "boolean", "INVALID_INPUT");
  else check(false, "INVALID_INPUT");
  if (rule.enum) check(rule.enum.includes(value), "INVALID_INPUT");
  return value;
}
function target(v: Record<string, unknown>) {
  if (!("target_type" in v)) return;
  const amount = decimal(v.target); check(amount > 0n, "INVALID_INPUT");
  if (v.target_type === "binary") check(amount === 1000000n, "INVALID_INPUT");
  if (v.target_type === "count") check(amount % 1000000n === 0n, "INVALID_INPUT");
}
export function validate<T = Record<string, unknown>>(name: SchemaName, value: unknown): T {
  // Shared request metadata comes from Pydantic; semantic validators below mirror model validators.
  const v = parse(value, schemas[name] as Schema, schemas[name] as Schema) as Record<string, unknown>;
  if (name === "VisionPatch") for (const k of Object.keys(v)) if (!Object.hasOwn(value as object, k)) delete v[k];
  if (["NewCycle", "CopyCycle"].includes(name)) {
    check((v.start_date as string) >= "1900-01-01" && (v.start_date as string) <= "2099-01-01", "INVALID_INPUT");
    check(timezones.includes(v.timezone as string), "INVALID_INPUT");
    try { localDate("2028-01-01T00:00:00Z", v.timezone as string); } catch { check(false, "INVALID_INPUT"); }
  }
  if (["GoalInput", "GoalEdit"].includes(name)) check(decimal(v.baseline) !== decimal(v.target), "INVALID_INPUT");
  if (name === "HabitInput") v.schedule = validate("ScheduleInput", v.schedule);
  if (name === "ScheduleInput") {
    const days = v.weekdays as number[]; check(v.kind === "weekdays" ? days.length > 0 && new Set(days).size === days.length : days.length === 0, "INVALID_INPUT");
    check(!v.start_date || !v.end_date || v.start_date <= v.end_date, "INVALID_INPUT");
  }
  if (["ActivityInput", "ExtraActivity"].includes(name)) {
    const amount = decimal(v.value); check(amount >= 0n && (v.status === "recorded" || amount === 0n), "INVALID_INPUT");
    check(v.status !== "skipped" || !!v.reason, "INVALID_INPUT");
  }
  if (["Confirm", "WeekRevision"].includes(name)) v.one_offs = (v.one_offs as unknown[]).map(x => validate("OneOff", x));
  if (name === "VisionPatch") check(Object.keys(v).length > 0 && Object.values(v).every(x => x !== null), "INVALID_INPUT");
  target(v); return v as T;
}
export function reason(value: unknown) { return validate<{ reason: string; }>("ReasonInput", { reason: value }).reason; }
