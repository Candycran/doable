export type Identity = "explorer" | "builder" | "athlete" | "zen" | "scholar";
export type Color = "#E24A33" | "#4CAF50" | "#1E293B" | "#FFF975" | "#2E7D32";
export type CycleState = "draft" | "active" | "review" | "archived";
export type TargetType = "binary" | "count" | "duration" | "quantity";
export type VisionData = { vision: string; annual_direction: string; reason: string; archived_at: string | null; };
export type CycleInput = {
  id: string; title: string; mission: string; identity: Identity; color: Color;
  start_date: string; timezone: string; vision_id?: string | null;
};
export type CycleData = CycleInput & {
  end_date: string; status: CycleState; vision_snapshot: unknown;
  archived_at: string | null; end_reason: string | null;
};
export type GoalInput = { id: string; title: string; motivation?: string; baseline: string; target: string; unit?: string; target_date: string; };
export type GoalData = GoalInput & { cycle_id: string; active: boolean; };
export type ScheduleInput = {
  id: string; effective_week: number; kind: "daily" | "weekdays" | "quota";
  weekdays?: number[]; quota?: number; target_type: TargetType; target: string; unit?: string;
  enabled?: boolean; start_date?: string | null; end_date?: string | null;
};
export type ScheduleData = Required<ScheduleInput> & { habit_id: string; cycle_id: string; };
export type HabitInput = { id: string; goal_id: string; title: string; note?: string; schedule: ScheduleInput; };
export type HabitData = Omit<HabitInput, "schedule"> & { cycle_id: string; archived_at: string | null; };
export type OneOff = { id: string; goal_id: string; title: string; scheduled_date: string; target_type: TargetType; target: string; unit?: string; };
export type OccurrenceData = {
  cycle_id: string; week_id: string; habit_id: string | null; goal_id: string; schedule_id: string | null;
  key: string; title: string; scheduled_date: string | null; due_date: string; slot: number; target_type: TargetType;
  target: string; unit: string;
};
export type ActivityInput = { id: string; local_date: string; value: string; status?: "recorded" | "skipped" | "missed"; reason?: string; note?: string; };
export type ActivityData = Required<ActivityInput> & { cycle_id: string; habit_id: string | null; occurrence_id: string | null; };
export type OutcomeInput = { id: string; local_date: string; value: string; note?: string; reason?: string; };
export type JournalKind = "morning" | "evening" | "note" | "review" | "retrospective";
export type JournalData = {
  cycle_id: string; kind: JournalKind; key: string; local_date: string | null;
  week: number | null; data: Record<string, string | number | boolean | null>;
};
export type Types = {
  vision: VisionData; cycle: CycleData; goal: GoalData; habit: HabitData; schedule: ScheduleData;
  week: { cycle_id: string; number: number; original_ids: string[]; addition_ids: string[]; };
  occurrence: OccurrenceData; activity: ActivityData;
  outcome: Required<OutcomeInput> & { cycle_id: string; goal_id: string; }; journal: JournalData;
};
export type Kind = keyof Types;
export type Entity<K extends Kind = Kind> = {
  id: string; kind: K; data: Types[K]; local_revision: number;
  server_revision: number | null; last_operation: string | null; created_at: string; updated_at: string;
};
export type AnyEntity = { [K in Kind]: Entity<K> }[Kind];
export type CommandEnvelope = {
  command_id: string; type: string; entity_id?: string; cycle_id?: string;
  expected_revision?: number; week?: number; day?: string; kind?: JournalKind; payload: unknown; late_reason?: string;
};
type Existing = { entity_id: string; expected_revision: number; };
type InCycle = { cycle_id: string; };
type Explained = { reason: string; };
type CommandInputs = {
  "vision.create": { entity_id: string; payload: { vision: string; annual_direction?: string; reason?: string; }; };
  "vision.edit": Existing & { payload: Partial<Pick<VisionData, "vision" | "annual_direction" | "reason">>; };
  "vision.archive": Existing & { payload: Explained; };
  "cycle.create": { payload: CycleInput; };
  "cycle.edit": Existing & { payload: Pick<CycleInput, "title" | "mission" | "identity" | "color">; };
  "cycle.start": Existing & { payload: Record<string, never>; };
  "cycle.end": Existing & { payload: Explained; };
  "cycle.archive": Existing & { payload: Explained; };
  "cycle.copy": { entity_id: string; payload: CycleInput & { habit_ids: string[]; }; };
  "goal.create": InCycle & { payload: GoalInput; };
  "goal.edit": Existing & { payload: GoalInput & { active: boolean; reason: string; }; };
  "habit.create": InCycle & { payload: HabitInput; };
  "habit.edit": Existing & { payload: { title: string; note?: string; }; };
  "habit.archive": Existing & { payload: Explained; };
  "schedule.append": Existing & { payload: ScheduleInput; };
  "week.confirm": InCycle & { week: number; payload: { one_offs?: OneOff[]; }; };
  "week.revise": InCycle & { week: number; expected_revision: number; payload: { one_offs: OneOff[]; reason: string; }; };
  "activity.record": { entity_id: string; payload: ActivityInput; };
  "activity.correct": Existing & { payload: ActivityInput & Explained; };
  "activity.extra": { payload: ActivityInput & { habit_id: string; }; };
  "outcome.record": { entity_id: string; payload: OutcomeInput; };
  "outcome.correct": Existing & { payload: OutcomeInput & Explained; };
  "journal.save": InCycle & { entity_id: string; expected_revision: number; kind: JournalKind; payload: { data: JournalData["data"]; reason?: string; }; };
  "late.declare": { payload: { operation_id: string; reason: string; }; };
};
export type Command = { [K in keyof CommandInputs]: Omit<CommandEnvelope, "type" | "payload"> & { type: K; } & CommandInputs[K] }[keyof CommandInputs];
export type Audit = {
  entity_id: string; kind: Kind; before: AnyEntity | null; after: AnyEntity;
  command_id: string; operation_id: string; reason: string; client_recorded_at: string;
  server_received_at: null; late_offline_declaration: string | null;
};
