import { boundaries, recurrence } from "./calculations";
import { check, uuid5 } from "./contracts";
import { AnyEntity, Entity, Kind, OccurrenceData, Types } from "./entities";
export class DomainState {
  readonly records = new Map<string, AnyEntity>();
  constructor(records: AnyEntity[]) { for (const r of records) this.records.set(r.id, r); }
  get<K extends Kind>(kind: K, id: string): Entity<K> {
    const row = this.records.get(id); check(row?.kind === kind, "NOT_FOUND"); return row as Entity<K>;
  }
  all<K extends Kind>(kind: K): Entity<K>[] { return [...this.records.values()].filter(r => r.kind === kind) as Entity<K>[]; }
  cycle(id: string, write = true) {
    const c = this.get("cycle", id); if (write) check(c.data.status !== "archived", "ARCHIVED"); return c;
  }
  clear() { this.records.clear(); }
}
export function within(c: Types["cycle"], day: string) { check(day >= c.start_date && day <= c.end_date, "DATE_OUTSIDE_CYCLE"); }
export async function proposals(state: DomainState, cycleId: string, number: number) {
  const cycle = state.cycle(cycleId, false).data, bounds = boundaries(cycle.start_date, number);
  const weekId = await uuid5(`${cycleId}:week:${number}`);
  const result: { id: string; data: OccurrenceData; }[] = [];
  for (const habit of state.all("habit").filter(h => h.data.cycle_id === cycleId && !h.data.archived_at).sort((a, b) => a.id.localeCompare(b.id))) {
    if (!state.get("goal", habit.data.goal_id).data.active) continue;
    const schedule = state.all("schedule").filter(s => s.data.habit_id === habit.id && s.data.effective_week <= number)
      .sort((a, b) => b.data.effective_week - a.data.effective_week)[0];
    if (!schedule) continue;
    for (const item of recurrence(cycle.start_date, number, [{ ...schedule.data, version: schedule.data.effective_week }])) {
      result.push({
        id: await uuid5(`${cycleId}:${item.key}`), data: {
          cycle_id: cycleId, week_id: weekId,
          habit_id: habit.id, goal_id: habit.data.goal_id, schedule_id: schedule.id, key: item.key,
          title: habit.data.title, scheduled_date: item.date, due_date: item.date ?? (schedule.data.end_date && schedule.data.end_date < bounds.week_end ? schedule.data.end_date : bounds.week_end),
          slot: item.slot, target_type: schedule.data.target_type, target: schedule.data.target, unit: schedule.data.unit
        }
      });
    }
  }
  return result;
}
