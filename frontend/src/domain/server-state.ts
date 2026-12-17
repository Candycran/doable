/** Encrypted server generations and local overlays. No networking or plaintext persistence. */
import { Purpose } from "../vault/format";
import { check, Pending } from "./contracts";
import { AnyEntity, Kind } from "./entities";
import { date, decimal, identifier, validate } from "./validation";
import { boundaries } from "./calculations";

export const SYNC_STATE = "dbb503b3-2845-4871-8c46-bdf2be6ff031";
export type View = { id: string; purpose: Purpose; revision: number; value: unknown; }[];
export type ServerEvent = { schema_version: 1; kind: string; id: string; revision: number; event_kind: "upsert"; data: Record<string, unknown>; };
type PageRange = { id: string; first: string | null; last: string | null; daily: boolean; };
export type SyncState = {
  base_pages?: PageRange[] | null;
  owner_id: string; device_id: string; epoch: string; applied_cursor: string; applied_seq: number;
  base_stage: string; base_seq: number; protocol_version: 1;
};
export type StageRecord = { kind: "sync_stage"; stage_id: string; source: "bootstrap" | "group" | "ack"; epoch: string; seq: number; index: number; events?: ServerEvent[]; event?: ServerEvent; };
/** Bounded encrypted pages; accept earlier isolated B.3 single-event staging without deleting it. */
export function stageEvents(row: StageRecord): ServerEvent[] { return row.events ?? (row.event ? [row.event] : []); }
export type Activation = { pages?: PageRange[] | null; kind: "sync_activation"; stage_id: string; source: "group" | "ack"; epoch: string; seq: number; operation_id: string | null; };
const kinds: Kind[] = ["vision", "cycle", "goal", "habit", "schedule", "week", "occurrence", "activity", "outcome", "journal"];

export function validateEvent(event: ServerEvent) {
  check(event && Object.keys(event).sort().join(",") === "data,event_kind,id,kind,revision,schema_version", "INVALID_SERVER_EVENT");
  check(event && event.schema_version === 1 && event.event_kind === "upsert" && typeof event.id === "string" &&
    Number.isSafeInteger(event.revision) && event.revision > 0 && event.data && typeof event.data === "object" && !Array.isArray(event.data), "INVALID_SERVER_EVENT");
  check([...kinds, "history", "vision_history", "alias", "resolution_history"].includes(event.kind), "UNSUPPORTED_SERVER_ENTITY");
  if (!["vision_history", "alias"].includes(event.kind)) identifier(event.id);
  if (kinds.includes(event.kind as Kind)) check(event.data.id === event.id && event.data.revision === event.revision, "SERVER_IDENTITY_MISMATCH");
}

// Generated only at full validation and committed inside the encrypted activation.
export function pageRanges(view: View, stageId: string): PageRange[] | null {
  const ranges: PageRange[] = [];
  for (const packet of view) {
    if (packet.purpose !== "shadow") continue;
    const page = packet.value as StageRecord;
    if (page.stage_id !== stageId) continue;
    if (ranges.length >= 1024) return null; // Keep control packets below the vault bound.
    const events = stageEvents(page);
    const ids = events.filter(e => e.kind === "vision").map(e => e.id).sort();
    const daily = events.some(e => e.kind !== "vision" && kinds.includes(e.kind as Kind));
    ranges.push({ id: packet.id, first: ids[0] ?? null, last: ids.at(-1) ?? null, daily });
  }
  return ranges;
}

function generation(view: View) {
  const state = view.find(v => v.purpose === "control" && v.id === SYNC_STATE)?.value as SyncState | undefined;
  const activations = view.filter(v => v.purpose === "control" && (v.value as Activation)?.kind === "sync_activation").map(v => v.value as Activation);
  return {
    state, active: activations.filter(a => a.epoch === state?.epoch &&
      a.seq > state.base_seq && (a.source === "ack" || a.seq <= state.applied_seq))
  };
}

// Resolve aliases and the active generation under the very same writer as the read.
// Older or unusually fragmented generations retain the authenticated scan path.
export function selectPages(visionId?: string) {
  return (view: View) => {
    const { state, active } = generation(view);
    if (!state?.base_pages || active.some(a => !a.pages)) return undefined;
    const ids = new Set([visionId]);
    if (visionId) for (const packet of view) {
      if (packet.purpose !== "aliases") continue;
      const alias = packet.value as { local_id: string; canonical_id: string | null; };
      if (alias.local_id === visionId && alias.canonical_id) ids.add(alias.canonical_id);
    }
    const relevant = (p: PageRange) => visionId === undefined ? p.daily :
      [...ids].some(id => id && p.first && p.last && id >= p.first && id <= p.last);
    return [state.base_pages, ...active.map(a => a.pages!)].flatMap(pages => pages.filter(relevant).map(p => p.id));
  };
}

export function activeEvents(view: View): { event: ServerEvent; seq: number; }[] {
  const { state, active } = generation(view);
  const allowed = new Set(active.map(a => a.stage_id));
  if (state) allowed.add(state.base_stage);
  const values = view.filter(v => v.purpose === "shadow" && (v.value as StageRecord)?.kind === "sync_stage")
    .map(v => v.value as StageRecord).filter(v => allowed.has(v.stage_id) && v.epoch === state?.epoch &&
      (v.source !== "ack" || v.seq > state.base_seq)).flatMap(v => stageEvents(v).map(event => ({ event, seq: v.seq })));
  const unique = new Map<string, { event: ServerEvent; seq: number; }>();
  for (const item of values) { const key = `${item.event.kind}:${item.event.id}:${item.event.revision}`; if ((unique.get(key)?.seq ?? -1) <= item.seq) unique.set(key, item); }
  return [...unique.values()];
}

export function project(events: { event: ServerEvent; seq: number; }[], view: View = []): AnyEntity[] {
  const aliases = new Map<string, string>();
  for (const packet of view.filter(v => v.purpose === "aliases")) {
    const a = packet.value as { canonical_id: string | null; local_id: string; };
    if (a.canonical_id) aliases.set(a.canonical_id, a.local_id);
  }
  const localId = (value: unknown) => typeof value === "string" ? aliases.get(value) ?? value : value;
  const latest = new Map<string, { event: ServerEvent; seq: number; }>();
  for (const value of events) {
    validateEvent(value.event);
    if (!kinds.includes(value.event.kind as Kind)) continue;
    const key = `${value.event.kind}:${value.event.id}`, old = latest.get(key);
    if (!old || value.seq > old.seq || value.seq === old.seq && value.event.revision > old.event.revision) latest.set(key, value);
  }
  const result = [...latest.values()].map(({ event: e, seq }) => {
    const d = structuredClone(e.data);
    for (const key of ["id", "revision", "created_at", "updated_at", "confirmed_at", "membership_provenance"]) delete d[key];
    for (const key of ["vision_id", "cycle_id", "goal_id", "habit_id", "schedule_id", "week_id", "occurrence_id"]) if (key in d) d[key] = localId(d[key]);
    if (e.kind === "outcome") { d.reason = ""; const goal = latest.get(`goal:${e.data.goal_id}`); check(goal, "SERVER_RELATIONSHIP_MISSING"); d.cycle_id = goal.event.data.cycle_id; }
    if (e.kind === "schedule") { const habit = latest.get(`habit:${e.data.habit_id}`); check(habit, "SERVER_RELATIONSHIP_MISSING"); d.cycle_id = habit.event.data.cycle_id; }
    return {
      id: localId(e.id), kind: e.kind, data: d, local_revision: seq + 1, server_revision: e.revision,
      last_operation: null, created_at: e.data.created_at, updated_at: e.data.updated_at
    } as AnyEntity;
  });
  validateRelationships(result);
  return result;
}

export function validateRelationships(records: AnyEntity[]) {
  const map = new Map(records.map(r => [r.id, r]));
  check(map.size === records.length, "DUPLICATE_SERVER_ID");
  let active = 0;
  const journals = new Set<string>(), allocations = new Set<string>();
  const goalCounts = new Map<string, number>();
  for (const row of records) {
    identifier(row.id);
    const d = row.data as unknown as Record<string, unknown>;
    for (const [field, kind] of Object.entries({ cycle_id: "cycle", goal_id: "goal", habit_id: "habit", schedule_id: "schedule", week_id: "week", occurrence_id: "occurrence" })) {
      if (d[field] !== null && d[field] !== undefined) {
        const parent = map.get(String(d[field])); check(parent?.kind === kind, "SERVER_RELATIONSHIP_MISSING");
        if (d.cycle_id && parent && "cycle_id" in parent.data) check(parent.data.cycle_id === d.cycle_id, "SERVER_RELATIONSHIP_MISMATCH");
      }
    }
    for (const field of ["start_date", "end_date", "target_date", "local_date", "scheduled_date", "due_date"]) if (typeof d[field] === "string") date(d[field] as string);
    for (const field of ["baseline", "target", "value"]) if (d[field] !== undefined) decimal(d[field] as string);
    if (row.kind === "cycle") {
      validate("NewCycle", Object.fromEntries(["id", "title", "mission", "identity", "color", "start_date", "timezone", "vision_id"].map(k => [k, k === "id" ? row.id : d[k]])));
      check(["draft", "active", "review", "archived"].includes(String(d.status)), "INVALID_SERVER_STATE");
      if (d.status === "active") active++;
      check(boundaries(String(d.start_date)).end === d.end_date, "SERVER_CYCLE_LENGTH");
    }
    const fields = (names: string[]) => Object.fromEntries(names.map(k => [k, k === "id" ? row.id : d[k]]));
    if (row.kind === "vision") validate("VisionInput", fields(["vision", "annual_direction", "reason"]));
    if (row.kind === "goal") {
      validate("GoalInput", fields(["id", "title", "motivation", "baseline", "target", "unit", "target_date"]));
      check(typeof d.active === "boolean", "INVALID_SERVER_GOAL");
      if (d.active) goalCounts.set(String(d.cycle_id), (goalCounts.get(String(d.cycle_id)) ?? 0) + 1);
    }
    if (row.kind === "habit") validate("HabitEdit", fields(["title", "note"]));
    if (row.kind === "schedule") validate("ScheduleInput", fields(["id", "effective_week", "kind", "weekdays", "quota", "target_type", "target", "unit", "enabled", "start_date", "end_date"]));
    if (row.kind === "activity") validate("ActivityInput", fields(["id", "local_date", "value", "status", "reason", "note"]));
    if (row.kind === "outcome") validate("OutcomeInput", fields(["id", "local_date", "value", "reason", "note"]));
    if (row.kind === "journal") {
      check(!journals.has(String(d.key)), "SERVER_NATURAL_KEY_CONFLICT"); journals.add(String(d.key));
      const schema = { morning: "Morning", evening: "Evening", note: "DailyNote", review: "Review", retrospective: "Retrospective" } as const;
      check(typeof d.kind === "string" && Object.hasOwn(schema, d.kind), "INVALID_SERVER_JOURNAL");
      validate(schema[d.kind as keyof typeof schema], d.data);
      const key = ["morning", "evening", "note"].includes(String(d.kind)) ? `${d.kind}:${d.local_date}` : d.kind === "review" ? `review:${d.cycle_id}:${d.week}` : `retrospective:${d.cycle_id}`;
      check(d.key === key, "SERVER_NATURAL_KEY_MISMATCH");
    }
    if (row.kind === "activity" && d.occurrence_id) { check(!allocations.has(String(d.occurrence_id)), "SERVER_DUPLICATE_CREDIT"); allocations.add(String(d.occurrence_id)); }
    if (row.kind === "week") {
      check(Array.isArray(d.original_ids) && Array.isArray(d.addition_ids), "SERVER_WEEK_MEMBERSHIP_REQUIRED");
      const ids = [...d.original_ids, ...d.addition_ids]; check(new Set(ids).size === ids.length && ids.every(id => map.get(id)?.kind === "occurrence" && (map.get(id)!.data as { week_id: string; }).week_id === row.id), "SERVER_WEEK_MEMBERSHIP_INVALID");
    }
  }
  check(active <= 1, "SERVER_ACTIVE_CYCLE_LIMIT");
  check([...goalCounts.values()].every(n => n <= 5), "SERVER_GOAL_LIMIT");
}

export function domainRecords(view: View, visionOnly = false): AnyEntity[] {
  const events = activeEvents(view);
  const remote = new Map(project(visionOnly ? events.filter(e => e.event.kind === "vision") : events, view).map(row => [row.id, row]));
  const pending = new Map(view.filter(v => v.purpose === "outbox").map(v => [v.id, v.value as Pending]));
  for (const packet of view.filter(v => v.purpose === "records")) {
    const local = packet.value as AnyEntity, base = remote.get(local.id);
    const operation = local.last_operation ? pending.get(local.last_operation) : undefined;
    const accepted = operation?.receipt?.result.primary;
    // Explicit supersession removes an unaccepted definition from the active view only.
    // Its encrypted record, immutable intent, audit and dependent operations remain intact.
    if (!base && operation?.state === "resolved_superseded") continue;
    if (!base || operation && !["acknowledged", "resolved_superseded"].includes(operation.state) || accepted && base.server_revision! < accepted.revision) remote.set(local.id, local);
    else base.local_revision = Math.max(base.local_revision, local.local_revision + 1);
  }
  const records = [...remote.values()];
  const membership = new Map(records.filter(r => r.kind === "week").map(r => {
    const d = r.data as { original_ids: string[]; addition_ids: string[]; };
    return [r.id, new Set([...d.original_ids, ...d.addition_ids])] as const;
  }));
  // A pending local plan or a reviewed server plan defines its own immutable membership.
  // Never union competing snapshots just because their retained occurrence packets coexist.
  return records.filter(r => r.kind !== "occurrence" || membership.get((r.data as { week_id: string; }).week_id)?.has(r.id));
}

export const DOMAIN_PURPOSES: Purpose[] = ["records", "control", "outbox", "aliases", "shadow"];
