import { Vault, Write } from "../vault/vault";
import { jsonBytes } from "../vault/format";
import { boundaries, localDate } from "./calculations";
import { canonical, check, digest, Intent, Pending, SYNC_CREDENTIALS, uuid5 } from "./contracts";
import {
  ActivityData, ActivityInput, AnyEntity, Audit, Command, CycleData, CycleInput, Entity, GoalInput,
  CommandEnvelope, HabitInput, JournalData, Kind, OneOff, OutcomeInput, ScheduleInput, Types, VisionData
} from "./entities";
import { date, decimal, identifier, reason, SchemaName, validate } from "./validation";
import { DomainState, proposals, within } from "./planning";
import { DOMAIN_PURPOSES, domainRecords, selectPages } from "./server-state";

const HEAD = "dbb503b2-1845-4871-8c46-bdf2be6ff031";
export type CommandResult = { entity_id: string; operation_id: string | null; local_revision: number; manifest?: unknown; };
type Receipt = { request_digest: string; result: CommandResult; };
type Change = { before: AnyEntity | null; after: AnyEntity; };

export class LocalDomain {
  constructor(readonly vault: Vault, private readonly clock: () => string = () => new Date().toISOString()) { }
  async execute(command: Command, reviewedProposal?: string): Promise<CommandResult> {
    // Capture caller input once; subsequent UI mutation cannot change queued intent under the UUID.
    const cmd: CommandEnvelope = structuredClone(command); identifier(cmd.command_id);
    check(Object.keys(cmd).every(k => ["command_id", "type", "entity_id", "cycle_id", "expected_revision", "week", "day", "kind", "payload", "late_reason"].includes(k)), "INVALID_INPUT");
    for (const id of [cmd.entity_id, cmd.cycle_id]) if (id !== undefined) identifier(id);
    if (cmd.expected_revision !== undefined) check(Number.isSafeInteger(cmd.expected_revision) && cmd.expected_revision >= 0, "INVALID_INPUT");
    if (cmd.week !== undefined) check(Number.isInteger(cmd.week) && cmd.week >= 1 && cmd.week <= 12, "INVALID_INPUT");
    if (cmd.day !== undefined) date(cmd.day);
    const visionOnly = !!cmd.entity_id && (cmd.type === "vision.edit" || cmd.type === "vision.archive");
    return this.vault.transact(DOMAIN_PURPOSES, async view => {
      // Capture the vault epoch before the first asynchronous step, including canonical hashing.
      const requestDigest = await digest(cmd);
      const receipt = view.find(v => v.purpose === "control" && v.id === cmd.command_id)?.value as Receipt | undefined;
      if (receipt) { check(receipt.request_digest === requestDigest, "ID_REUSE"); return { writes: [], result: receipt.result }; }
      const state = new DomainState(domainRecords(view, visionOnly));
      let clearSensitive = () => state.clear();
      const detach = this.vault.onLock(() => clearSensitive());
      try {
        const at = this.clock(); check(/^\d{4}-\d{2}-\d{2}T.*Z$/.test(at) && Number.isFinite(Date.parse(at)), "INVALID_TIME");
        const changes = new Map<string, Change>();
        let why = "Created", late: string | null = cmd.late_reason ? reason(cmd.late_reason) : null;
        let payload: unknown = cmd.payload, primary: AnyEntity | undefined, extraManifest: unknown;
        clearSensitive = () => { state.clear(); changes.clear(); payload = null; primary = undefined; extraManifest = undefined; cmd.payload = null; };
        const model: Record<string, SchemaName> = {
          "vision.create": "VisionInput", "vision.edit": "VisionPatch", "vision.archive": "ReasonInput",
          "cycle.create": "NewCycle", "cycle.edit": "CycleEdit", "cycle.end": "ReasonInput", "cycle.archive": "ReasonInput", "cycle.copy": "CopyCycle",
          "goal.create": "GoalInput", "goal.edit": "GoalEdit", "habit.create": "HabitInput", "habit.edit": "HabitEdit", "habit.archive": "ReasonInput",
          "schedule.append": "ScheduleInput", "week.confirm": "Confirm", "week.revise": "WeekRevision",
          "activity.record": "ActivityInput", "activity.correct": "ActivityInput", "activity.extra": "ExtraActivity", "outcome.record": "OutcomeInput", "outcome.correct": "OutcomeInput"
        };
        if (model[cmd.type]) payload = validate(model[cmd.type]!, payload);
        if (cmd.type === "cycle.start") check(payload && typeof payload === "object" && Object.keys(payload).length === 0, "INVALID_INPUT");
        const head = view.find(v => v.purpose === "control" && v.id === HEAD);
        const dependencies = new Set<string>();
        // Existing B.2 intents retain their conservative head. New intents name actual dependencies.
        const remember = <K extends Kind>(row: Entity<K>) => { if (row.last_operation) dependencies.add(row.last_operation); return row; };
        const get = <K extends Kind>(kind: K, id = cmd.entity_id!) => remember(state.get(kind, id));
        const cycle = (id = cmd.cycle_id!) => remember(state.cycle(id));
        const today = (c: CycleData) => localDate(at, c.timezone);
        const match = (row: AnyEntity) => check(row.local_revision === cmd.expected_revision, "REVISION_CONFLICT");
        const put = <K extends Kind>(kind: K, id: string, data: Types[K], create = true): Entity<K> => {
          identifier(id); const before = state.records.get(id) ?? null;
          check(create ? !before : before?.kind === kind, create ? "DUPLICATE_ID" : "NOT_FOUND");
          const after = {
            id, kind, data: structuredClone(data), local_revision: (before?.local_revision ?? 0) + 1,
            server_revision: before?.server_revision ?? null, last_operation: cmd.command_id, created_at: before?.created_at ?? at, updated_at: at
          } as Entity<K>;
          changes.set(id, { before, after: after as AnyEntity }); state.records.set(id, after as AnyEntity); return after;
        };
        const dated = (c: CycleData, day: string, explanation: string) => {
          date(day); within(c, day); check(day <= today(c), "FUTURE_ACTIVITY");
          if (day < today(c)) check(!!explanation || !!late, "REASON_REQUIRED");
        };
        const newCycle = (input: CycleInput) => {
          const p = validate<CycleInput>("NewCycle", input);
          let snapshot: unknown = {};
          if (p.vision_id) { const vision = get("vision", p.vision_id); check(!vision.data.archived_at, "ARCHIVED"); snapshot = vision; }
          return put("cycle", p.id, { ...p, end_date: boundaries(p.start_date).end, status: "draft", vision_snapshot: snapshot, archived_at: null, end_reason: null });
        };
        const goalCreate = (c: Entity<"cycle">, input: GoalInput) => {
          const p = validate<GoalInput>("GoalInput", input); within(c.data, p.target_date);
          check(state.all("goal").filter(g => g.data.cycle_id === c.id && g.data.active).length < 5, "GOAL_LIMIT");
          return put("goal", p.id, { ...p, cycle_id: c.id, active: true });
        };
        const scheduleCreate = (c: Entity<"cycle">, habit: Entity<"habit">, input: ScheduleInput) => {
          const p = validate<Required<ScheduleInput>>("ScheduleInput", input);
          check(!habit.data.archived_at, "ARCHIVED"); check(c.data.status !== "review", "INVALID_STATE");
          for (const day of [p.start_date, p.end_date]) if (day) within(c.data, day);
          const first = boundaries(c.data.start_date, p.effective_week).week_start;
          if (c.data.status !== "draft" && first <= today(c.data)) check(!!late, "PROSPECTIVE_REQUIRED");
          check(!state.all("week").some(w => w.data.cycle_id === c.id && w.data.number >= p.effective_week), "CONFIRMED_IMMUTABLE");
          check(!state.all("schedule").some(s => s.data.habit_id === habit.id && s.data.effective_week >= p.effective_week), "SCHEDULE_ORDER");
          return put("schedule", p.id, { ...p, habit_id: habit.id, cycle_id: c.id });
        };
        const habitCreate = (c: Entity<"cycle">, input: HabitInput) => {
          const p = validate<HabitInput>("HabitInput", input); const g = get("goal", p.goal_id);
          check(g.data.cycle_id === c.id && g.data.active, "INVALID_RELATIONSHIP");
          check(state.all("habit").filter(h => h.data.cycle_id === c.id).length < 100, "HABIT_LIMIT");
          const { schedule, ...definition } = p;
          const habit = put("habit", p.id, { ...definition, cycle_id: c.id, archived_at: null });
          scheduleCreate(c, habit, schedule); return habit;
        };
        const oneOff = (c: Entity<"cycle">, weekId: string, n: number, input: OneOff) => {
          const p = validate<Required<OneOff>>("OneOff", input); const goal = get("goal", p.goal_id);
          check(goal.data.cycle_id === c.id && goal.data.active, "INVALID_RELATIONSHIP");
          const b = boundaries(c.data.start_date, n); check(p.scheduled_date >= b.week_start && p.scheduled_date <= b.week_end, "DATE_OUTSIDE_WEEK");
          return put("occurrence", p.id, {
            ...p, cycle_id: c.id, week_id: weekId, habit_id: null, schedule_id: null,
            key: `one-off:${p.id}`, due_date: p.scheduled_date, slot: 0
          });
        };
        switch (cmd.type) {
          case "vision.create": {
            const p = validate<Omit<VisionData, "archived_at">>("VisionInput", payload);
            primary = put("vision", cmd.entity_id!, { ...p, archived_at: null }); break;
          }
          case "vision.edit": case "vision.archive": {
            const row = get("vision"); check(!row.data.archived_at, "ARCHIVED"); match(row);
            const p = cmd.type === "vision.edit" ? validate<Partial<VisionData>>("VisionPatch", payload) : { archived_at: at };
            why = cmd.type === "vision.archive" ? (payload as { reason: string; }).reason : p.reason || "Vision edited";
            primary = put("vision", row.id, { ...row.data, ...p }, false); break;
          }
          case "cycle.create": primary = newCycle(payload as CycleInput); break;
          case "cycle.edit": case "cycle.start": case "cycle.end": case "cycle.archive": {
            const row = remember(state.cycle(cmd.entity_id!)); match(row); let data = { ...row.data };
            if (cmd.type === "cycle.edit") data = { ...data, ...validate("CycleEdit", payload) };
            if (cmd.type === "cycle.start") {
              check(data.status === "draft" && today(data) <= data.end_date, "INVALID_STATE");
              check(state.all("goal").some(g => g.data.cycle_id === row.id && g.data.active), "GOAL_REQUIRED");
              for (const definition of state.records.values()) if (["goal", "habit", "schedule"].includes(definition.kind) && "cycle_id" in definition.data && definition.data.cycle_id === row.id) remember(definition);
              check(!state.all("cycle").some(c => c.data.status === "active"), "ACTIVE_CYCLE_LIMIT"); data.status = "active";
            }
            if (cmd.type === "cycle.end") {
              why = validate<{ reason: string; }>("ReasonInput", payload).reason;
              check(data.status === "active", "INVALID_STATE"); data.status = "review"; data.end_reason = why;
            }
            if (cmd.type === "cycle.archive") {
              for (const child of state.records.values()) if ("cycle_id" in child.data && child.data.cycle_id === row.id) remember(child);
              why = validate<{ reason: string; }>("ReasonInput", payload).reason;
              check(data.status === "draft" || data.status === "review", "INVALID_STATE"); data.status = "archived"; data.archived_at = at;
            }
            primary = put("cycle", row.id, data, false); break;
          }
          case "goal.create": primary = goalCreate(cycle(), payload as GoalInput); break;
          case "goal.edit": {
            const row = get("goal"); const c = cycle(row.data.cycle_id); match(row);
            const p = validate<GoalInput & { active: boolean; reason: string; }>("GoalEdit", payload);
            check(p.id === row.id, "IDENTITY_IMMUTABLE"); within(c.data, p.target_date);
            if (p.active && !row.data.active) check(state.all("goal").filter(g => g.data.cycle_id === c.id && g.data.active).length < 5, "GOAL_LIMIT");
            why = p.reason; const { reason: _reason, ...definition } = p;
            primary = put("goal", row.id, { ...row.data, ...definition }, false); break;
          }
          case "habit.create": primary = habitCreate(cycle(), payload as HabitInput); break;
          case "habit.edit": case "habit.archive": case "schedule.append": {
            const row = get("habit"), c = cycle(row.data.cycle_id); match(row);
            check(!row.data.archived_at, "ARCHIVED");
            if (cmd.type === "habit.edit") primary = put("habit", row.id, { ...row.data, ...validate("HabitEdit", payload) }, false);
            else if (cmd.type === "habit.archive") {
              check(!row.data.archived_at, "ARCHIVED"); why = validate<{ reason: string; }>("ReasonInput", payload).reason;
              primary = put("habit", row.id, { ...row.data, archived_at: at }, false);
            }
            else { scheduleCreate(c, row, payload as ScheduleInput); primary = put("habit", row.id, row.data, false); }
            break;
          }
          case "week.confirm": case "week.revise": {
            const c = cycle(), n = cmd.week!; const b = boundaries(c.data.start_date, n); const id = await uuid5(`${c.id}:week:${n}`);
            const p = validate<{ one_offs: OneOff[]; reason?: string; }>(cmd.type === "week.confirm" ? "Confirm" : "WeekRevision", payload);
            const existing = state.records.get(id) as Entity<"week"> | undefined;
            // A second tab may have changed the proposal after this owner reviewed it.
            if (reviewedProposal !== undefined) check(!existing, "REVISION_CONFLICT");
            if (cmd.type === "week.confirm" && existing) {
              const known = state.all("occurrence").filter(o => o.data.week_id === id && o.data.habit_id === null);
              check(known.length === p.one_offs.length && p.one_offs.every(x => known.some(o => o.id === x.id &&
                ["goal_id", "title", "scheduled_date", "target_type", "target", "unit"].every(k => canonical((o.data as unknown as Record<string, unknown>)[k]) === canonical((x as unknown as Record<string, unknown>)[k] ?? "")))), "CONFIRMED_IMMUTABLE");
              return { writes: [], result: { entity_id: existing.id, operation_id: existing.last_operation, local_revision: existing.local_revision } };
            }
            if (cmd.type === "week.confirm") {
              check(["draft", "active"].includes(c.data.status), "INVALID_STATE");
              if (b.week_start < today(c.data)) check(!!late, "LATE_DECLARATION_REQUIRED");
              const proposed = await proposals(state, c.id, n);
              if (reviewedProposal !== undefined) check(await digest(proposed) === reviewedProposal, "REVISION_CONFLICT");
              for (const item of state.records.values()) if (["goal", "habit", "schedule"].includes(item.kind) && "cycle_id" in item.data && item.data.cycle_id === c.id) remember(item);
              for (const item of proposed) put("occurrence", item.id, item.data);
              primary = put("week", id, { cycle_id: c.id, number: n, original_ids: [...proposed.map(o => o.id), ...p.one_offs.map(o => o.id)], addition_ids: [] });
              const normalised = proposed.map(item => ({ ...item, data: { ...item.data, target: item.data.target.includes(".") ? item.data.target.replace(/0+$/, "").replace(/\.$/, "") : item.data.target } }));
              payload = { ...p, number: n, cycle_id: c.id, proposal_digest: await digest(normalised), proposal_encoding: "decimal-canonical-v1" };
            } else {
              check(existing, "PLAN_REQUIRED"); remember(existing); match(existing); why = p.reason!;
              check(p.one_offs.length > 0, "INVALID_INPUT");
              check(p.one_offs.every(o => o.scheduled_date > today(c.data)), "PROSPECTIVE_REQUIRED");
              primary = put("week", id, { ...existing.data, addition_ids: [...existing.data.addition_ids, ...p.one_offs.map(o => o.id)] }, false);
            }
            for (const item of p.one_offs) oneOff(c, id, n, item);
            check(state.all("occurrence").filter(o => o.data.week_id === id).length <= 2200, "OCCURRENCE_LIMIT"); break;
          }
          case "activity.record": case "activity.correct": case "activity.extra": {
            const p = validate<Required<ActivityInput> & { habit_id?: string; }>(cmd.type === "activity.extra" ? "ExtraActivity" : "ActivityInput", payload);
            const prior = cmd.type === "activity.correct" ? get("activity") : undefined;
            if (prior) { match(prior); check(p.id === prior.id, "IDENTITY_IMMUTABLE"); check(!!p.reason, "REASON_REQUIRED"); }
            const occurrence = prior?.data.occurrence_id ? get("occurrence", prior.data.occurrence_id)
              : !prior && cmd.type === "activity.record" ? get("occurrence") : undefined;
            const habit = !occurrence ? get("habit", prior?.data.habit_id ?? p.habit_id!) : undefined;
            const c = cycle(occurrence?.data.cycle_id ?? habit!.data.cycle_id);
            if (cmd.cycle_id) check(cmd.cycle_id === c.id, "INVALID_RELATIONSHIP");
            const { habit_id: _hid, ...actual } = p;
            const data: ActivityData = { ...actual, cycle_id: c.id, occurrence_id: occurrence?.id ?? null, habit_id: occurrence?.data.habit_id ?? habit?.id ?? null };
            if (!prior && state.records.has(p.id)) {
              const previous = state.get("activity", p.id); check(canonical(previous.data) === canonical(data), "ID_REUSE");
              return { writes: [], result: { entity_id: p.id, operation_id: previous.last_operation, local_revision: previous.local_revision } };
            }
            dated(c.data, p.local_date, p.reason);
            if (occurrence) {
              const o = occurrence.data;
              if (o.scheduled_date) check(p.local_date === o.scheduled_date, "DATE_OUTSIDE_OCCURRENCE");
              if (o.slot) {
                const week = get("week", o.week_id), schedule = get("schedule", o.schedule_id!); const b = boundaries(c.data.start_date, week.data.number);
                check(p.local_date >= b.week_start && p.local_date <= b.week_end, "DATE_OUTSIDE_WEEK");
                check((!schedule.data.start_date || p.local_date >= schedule.data.start_date) && (!schedule.data.end_date || p.local_date <= schedule.data.end_date), "DATE_OUTSIDE_SCHEDULE");
              }
              if (p.status === "missed") check(o.due_date < today(c.data), "NOT_OVERDUE");
              if (o.target_type === "binary") check([0n, 1000000n].includes(decimal(p.value)), "INVALID_INPUT");
              if (o.target_type === "count") check(decimal(p.value) % 1000000n === 0n, "INVALID_INPUT");
              check(!state.all("activity").some(a => a.id !== p.id && a.data.occurrence_id === occurrence.id), "DUPLICATE_ALLOCATION");
            }
            why = p.reason || late || "Activity recorded"; primary = put("activity", p.id, data, !prior); break;
          }
          case "outcome.record": case "outcome.correct": {
            const p = validate<Required<OutcomeInput>>("OutcomeInput", payload);
            const previous = cmd.type === "outcome.correct" ? get("outcome") : undefined;
            const goal = get("goal", previous?.data.goal_id ?? cmd.entity_id), c = cycle(goal.data.cycle_id);
            if (previous) { match(previous); check(p.id === previous.id, "IDENTITY_IMMUTABLE"); check(!!p.reason, "REASON_REQUIRED"); }
            dated(c.data, p.local_date, p.reason); why = p.reason || late || "Outcome recorded";
            const data = { ...p, goal_id: goal.id, cycle_id: c.id };
            if (!previous && state.records.has(p.id)) {
              const old = state.get("outcome", p.id); check(canonical(old.data) === canonical(data), "ID_REUSE");
              return { writes: [], result: { entity_id: old.id, operation_id: old.last_operation, local_revision: old.local_revision } };
            }
            primary = put("outcome", p.id, data, !previous); break;
          }
          case "journal.save": {
            const c = cycle(), kind = cmd.kind!; check(["morning", "evening", "note", "review", "retrospective"].includes(kind), "INVALID_INPUT");
            const p = payload as { data: unknown; reason?: string; }; check(p && Object.keys(p).every(k => ["data", "reason"].includes(k)), "INVALID_INPUT");
            why = p.reason ? reason(p.reason) : late || "Journal saved";
            const schema = { morning: "Morning", evening: "Evening", note: "DailyNote", review: "Review", retrospective: "Retrospective" }[kind] as SchemaName;
            const data = validate<JournalData["data"]>(schema, p.data); let key: string;
            check(kind === "review" ? cmd.day === undefined : cmd.week === undefined, "INVALID_INPUT");
            if (kind === "retrospective") check(cmd.day === undefined, "INVALID_INPUT");
            payload = { data, reason: p.reason ? reason(p.reason) : "" };
            if (["morning", "evening", "note"].includes(kind)) { dated(c.data, cmd.day!, p.reason ?? ""); key = `${kind}:${cmd.day}`; }
            else if (kind === "review") { const b = boundaries(c.data.start_date, cmd.week!); check(today(c.data) >= b.week_start, "WEEK_NOT_STARTED"); key = `review:${c.id}:${cmd.week}`; }
            else { check(c.data.status === "review", "INVALID_STATE"); key = `retrospective:${c.id}`; }
            const old = state.all("journal").find(j => j.data.key === key);
            if (old) { remember(old); check(old.data.cycle_id === c.id, "NATURAL_KEY_CONFLICT"); match(old); check(!!p.reason, "REASON_REQUIRED"); }
            else check(cmd.expected_revision === 0, "REVISION_CONFLICT");
            primary = put("journal", old?.id ?? cmd.entity_id!, { cycle_id: c.id, key, kind, local_date: cmd.day ?? null, week: cmd.week ?? null, data }, !old); break;
          }
          case "cycle.copy": {
            const source = remember(state.cycle(cmd.entity_id!, false)); check(source.data.status === "archived", "INVALID_STATE");
            const p = validate<CycleInput & { habit_ids: string[]; }>("CopyCycle", payload);
            check(new Set(p.habit_ids).size === p.habit_ids.length, "DUPLICATE_ID");
            const { habit_ids, ...definition } = p; const destination = newCycle(definition);
            const goalMap = new Map<string, string>(), manifest: { source: string; goal: string; habit: string; schedule: string; }[] = [];
            for (const id of habit_ids) {
              const h = get("habit", id); check(h.data.cycle_id === source.id, "INVALID_RELATIONSHIP");
              let goalId = goalMap.get(h.data.goal_id);
              if (!goalId) {
                const g = get("goal", h.data.goal_id); goalId = crypto.randomUUID();
                goalCreate(destination, { id: goalId, title: g.data.title, motivation: g.data.motivation!, baseline: g.data.baseline, target: g.data.target, unit: g.data.unit!, target_date: destination.data.end_date });
                goalMap.set(g.id, goalId);
              }
              const schedule = state.all("schedule").filter(s => s.data.habit_id === id).sort((a, b) => b.data.effective_week - a.data.effective_week)[0]!;
              remember(schedule);
              const habitId = crypto.randomUUID(), scheduleId = crypto.randomUUID();
              const { habit_id: _h, cycle_id: _c, ...fields } = schedule.data;
              habitCreate(destination, { id: habitId, goal_id: goalId, title: h.data.title, note: h.data.note!, schedule: { ...fields, id: scheduleId, effective_week: 1, start_date: null, end_date: null } });
              manifest.push({ source: id, goal: goalId, habit: habitId, schedule: scheduleId });
            }
            extraManifest = manifest; payload = { ...definition, source_cycle_id: source.id, manifest }; primary = destination; break;
          }
          case "late.declare": {
            const p = payload as { operation_id: string; reason: string; };
            check(p && Object.keys(p).length === 2, "INVALID_INPUT"); identifier(p.operation_id); why = reason(p.reason);
            const old = view.find(v => v.purpose === "outbox" && v.id === p.operation_id)?.value as Pending | undefined;
            check(old?.intent, "NOT_FOUND"); dependencies.add(p.operation_id);
            // Supplemental evidence does not rewrite or pretend to supersede an unknown server acceptance.
            payload = { supplements_operation_id: p.operation_id, reason: why, original_intent_digest: old.digest, reconciliation_required: true };
            primary = state.records.get("id" in old.intent.entity_ref ? old.intent.entity_ref.id : old.intent.entity_ref.local_ref);
            check(primary, "NOT_FOUND"); late = why; break;
          }
          default: check(false, "UNKNOWN_COMMAND");
        }
        check(primary, "INVALID_COMMAND");
        const writes: Write[] = [];
        const previous = changes.get(primary.id)?.before ?? (cmd.type === "late.declare" ? primary : null);
        if (previous?.last_operation) dependencies.add(previous.last_operation);
        dependencies.delete(cmd.command_id);
        const bounded = [...dependencies];
        const calendarCycle = primary.kind === "cycle" ? primary : "cycle_id" in primary.data ? state.get("cycle", primary.data.cycle_id) : null;
        const recordedDay = cmd.day ?? ((payload as Record<string, unknown>)?.local_date as string | undefined) ??
          (calendarCycle ? today(calendarCycle.data) : null);
        const wrapIntent = async (opId: string, type: string, data: unknown, depends: string[], base = previous): Promise<Pending> => {
          const binding = view.find(v => v.purpose === "control" && v.id === SYNC_CREDENTIALS)?.value as { device_id: string; } | undefined;
          const intent: Intent = {
            protocol_version: 1, record_schema_version: 1, operation_id: opId, origin_device_id: binding?.device_id ?? null,
            enrolment_state: binding ? "bound" : "unbound", entity_type: primary!.kind,
            entity_ref: ["vision", "journal"].includes(primary!.kind) && (changes.get(primary!.id)?.before === null || view.some(v => v.purpose === "aliases" && (v.value as { local_id: string; }).local_id === primary!.id)) ? { local_ref: primary!.id } : { id: primary!.id },
            operation_type: type, base_revision: base?.last_operation ? null : base?.server_revision ?? 0, base_from_operation: base?.last_operation ?? null,
            depends_on: [...depends], client_recorded_at: at, local_date: recordedDay,
            payload: {
              command: data, context: {
                entity_id: cmd.entity_id ?? null, cycle_id: cmd.cycle_id ?? null,
                week: cmd.week ?? null, day: cmd.day ?? null, kind: cmd.kind ?? null
              }, late_offline_declaration: late, client_time_trusted: false
            }
          };
          check(jsonBytes(intent).length <= 12 * 1024, "INTENT_TOO_LARGE");
          return { intent, digest: await digest(intent), state: binding ? "queued" : "awaiting_enrolment", blocked_by: [], receipt: null };
        };
        // Join intents preserve every dependency without truncating long manifests or plan graphs.
        // The primary predecessor remains a direct edge for the immutable base selector.
        const predecessor = previous?.last_operation;
        let other = bounded.filter(id => id !== predecessor);
        if (bounded.length > 19) {
          let ordinal = 0;
          while (other.length + (predecessor ? 1 : 0) > 19) {
            const joins: string[] = [];
            for (let offset = 0; offset < other.length; offset += 20) {
              const id = await uuid5(`${cmd.command_id}:dependencies:${ordinal++}`), deps = other.slice(offset, offset + 20);
              const pending = await wrapIntent(id, "dependency.join", { dependencies: deps }, deps, null);
              writes.push({ purpose: "outbox", id, expectedRevision: 0, value: pending }); joins.push(id);
            }
            other = joins;
          }
          bounded.splice(0, bounded.length, ...(predecessor ? [predecessor] : []), ...other);
        }
        if (extraManifest) {
          // Bounded immutable copy-manifest staging intents; final copy consumes the entire digest.
          const manifest = extraManifest as unknown[], parts: string[] = [];
          for (let offset = 0; offset < manifest.length; offset += 30) {
            const id = await uuid5(`${cmd.command_id}:manifest:${offset / 30}`); parts.push(id);
            const pending = await wrapIntent(id, "cycle.copy.manifest", { copy_id: cmd.command_id, index: offset / 30, entries: manifest.slice(offset, offset + 30) }, offset ? [parts[parts.length - 2]!] : bounded, null);
            writes.push({ purpose: "outbox", id, expectedRevision: 0, value: pending });
          }
          const { manifest: _manifest, ...rest } = payload as Record<string, unknown>;
          payload = { ...rest, manifest_digest: await digest(manifest), manifest_parts: parts };
          bounded.splice(0, bounded.length, ...parts.slice(-1), ...bounded.slice(0, 19));
        }
        const pending = await wrapIntent(cmd.command_id, cmd.type, payload, bounded);
        writes.push({ purpose: "outbox", id: cmd.command_id, expectedRevision: 0, value: pending });
        for (const change of changes.values()) {
          const row = change.after;
          // Packet addresses are independent random UUIDs, never predictable canonical occurrence IDs.
          const address = view.find(v => v.purpose === "records" && (v.value as AnyEntity).id === row.id)?.id ?? crypto.randomUUID();
          const stored = view.find(v => v.purpose === "records" && v.id === address);
          writes.push({ purpose: "records", id: address, expectedRevision: stored?.revision ?? 0, value: row });
          const audit: Audit = {
            entity_id: row.id, kind: row.kind, before: change.before, after: row, command_id: cmd.command_id,
            operation_id: cmd.command_id, reason: why, client_recorded_at: at, server_received_at: null, late_offline_declaration: late
          };
          writes.push({ purpose: "history", id: crypto.randomUUID(), expectedRevision: 0, value: audit });
          if (!change.before && ["vision", "journal"].includes(row.kind)) writes.push({
            purpose: "aliases", id: crypto.randomUUID(), expectedRevision: 0,
            value: {
              local_id: row.id, canonical_id: null, server_revision: null, creation_operation_id: cmd.command_id,
              natural_key: row.kind === "journal" ? row.data.key : null
            }
          });
        }
        if (cmd.type === "late.declare") writes.push({
          purpose: "history", id: crypto.randomUUID(), expectedRevision: 0,
          value: { entity_id: primary.id, operation_id: cmd.command_id, reason: why, supplement: payload, client_recorded_at: at, server_received_at: null }
        });
        const result: CommandResult = {
          entity_id: primary.id, operation_id: cmd.command_id, local_revision: primary.local_revision,
          ...(extraManifest ? { manifest: extraManifest } : {})
        };
        writes.push({ purpose: "control", id: cmd.command_id, expectedRevision: 0, value: { request_digest: requestDigest, result } });
        writes.push({ purpose: "control", id: HEAD, expectedRevision: head?.revision ?? 0, value: { operation_id: cmd.command_id } });
        return { writes, result };
      } finally { clearSensitive(); detach(); }
    }, false, visionOnly ? { shadow: selectPages(cmd.entity_id) } : {});
  }
}
