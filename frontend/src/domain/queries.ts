import { Vault } from "../vault/vault";
import { add, boundaries, completion, elapsed, localDate, score } from "./calculations";
import { AnyEntity, Entity } from "./entities";
import { DomainState, proposals } from "./planning";
import { digest, orderPending, Pending } from "./contracts";
import { date, decimal } from "./validation";
import { DOMAIN_PURPOSES, domainRecords, activeEvents, selectPages, View } from "./server-state";

export class LocalQueries {
  constructor(private vault: Vault, private clock: () => string = () => new Date().toISOString()) { }
  private async snapshot<T>(query: (s: DomainState, rows: View) => T | Promise<T>, daily = false) {
    return this.vault.transact(DOMAIN_PURPOSES, async rows => {
      const s = new DomainState(domainRecords(rows)); const detach = this.vault.onLock(() => s.clear());
      try { return { writes: [], result: await query(s, rows) }; } finally { s.clear(); detach(); }
    }, true, daily ? { shadow: selectPages() } : {});
  }
  async records(kind?: AnyEntity["kind"], cycleId?: string) {
    return this.snapshot(s => [...s.records.values()].filter(r => (!kind || r.kind === kind) &&
      (!cycleId || r.id === cycleId || "cycle_id" in r.data && r.data.cycle_id === cycleId)));
  }
  async archives() { return this.snapshot(s => s.all("cycle").filter(c => c.data.status === "archived")); }
  async week(cycleId: string, number: number) {
    return this.snapshot(async s => {
      const c = s.cycle(cycleId, false); boundaries(c.data.start_date, number);
      const plan = s.all("week").find(w => w.data.cycle_id === cycleId && w.data.number === number) ?? null;
      return {
        plan, occurrences: plan ? s.all("occurrence").filter(o => o.data.week_id === plan.id) : await proposals(s, cycleId, number),
        score: this.totals(s, c, number)
      };
    });
  }
  private logs(s: DomainState, cycleId: string) {
    return s.all("activity").filter(a => a.data.cycle_id === cycleId).map(a => ({ ...a.data, id: a.id, revision: a.local_revision }));
  }
  private totals(s: DomainState, c: Entity<"cycle">, week?: number, day?: string) {
    const plans = new Set(s.all("week").filter(w => w.data.cycle_id === c.id && (!week || w.data.number === week)).map(w => w.id));
    const rows = s.all("occurrence").filter(o => plans.has(o.data.week_id) && (!day || o.data.scheduled_date === day));
    return {
      ...score(rows.map(o => ({ id: o.id, target: o.data.target })), this.logs(s, c.id)),
      provisional: localDate(this.clock(), c.data.timezone) <= (week ? boundaries(c.data.start_date, week).week_end : c.data.end_date) && c.data.status !== "archived"
    };
  }
  async scores(cycleId: string, week?: number) {
    return this.snapshot(s => { const c = s.cycle(cycleId, false); if (week !== undefined) boundaries(c.data.start_date, week); return this.totals(s, c, week); });
  }
  async today(cycleId: string, day?: string) {
    return this.snapshot(s => this.daily(s, cycleId, day), true);
  }
  async dashboard(cycleId: string, day?: string) {
    return this.snapshot(s => {
      const cycle = s.cycle(cycleId, false);
      return { cycle, today: this.daily(s, cycleId, day), score: this.totals(s, cycle) };
    }, true);
  }
  private syncStatus(rows: View) {
    const pending = rows.filter(row => row.purpose === "outbox").map(row => row.value as Pending)
      .filter(p => !["acknowledged", "resolved_superseded"].includes(p.state));
    return { count: pending.length, attention: pending.some(p => ["conflict", "rejected", "blocked_dependency", "awaiting_declaration"].includes(p.state)) };
  }
  private outcomeProgress(s: DomainState, cycleId: string) {
    return s.all("goal").filter(g => g.data.cycle_id === cycleId).map(g => {
      const latest = s.all("outcome").filter(o => o.data.goal_id === g.id).sort((a, b) =>
        b.data.local_date.localeCompare(a.data.local_date) || b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))[0];
      const value = latest?.data.value ?? g.data.baseline;
      // BigInt subtraction preserves tiny changes at large baselines; convert only the final ratio.
      return { goal_id: g.id, value, progress_percent: 100 * Number(decimal(value) - decimal(g.data.baseline)) / Number(decimal(g.data.target) - decimal(g.data.baseline)) };
    });
  }
  async linkedVision(id: string) {
    return this.vault.transact(DOMAIN_PURPOSES, async rows => {
      const entity = domainRecords(rows, true).find(r => r.kind === "vision" && r.id === id);
      return { writes: [], result: entity?.kind === "vision" && !entity.data.archived_at ? entity : null };
    }, true, { shadow: selectPages(id) });
  }
  async planning(draftId?: string, number?: number) {
    return this.snapshot(async (s, rows) => {
      const cycle = s.all("cycle").find(c => draftId ? c.id === draftId && c.data.status === "draft" : c.data.status === "active");
      if (!cycle) return null;
      const { start_date, timezone } = cycle.data;
      const now = localDate(this.clock(), timezone);
      const weeks = s.all("week").filter(w => w.data.cycle_id === cycle.id);
      const timeline = Array.from({ length: 12 }, (_, i) => ({
        number: i + 1, ...boundaries(start_date, i + 1), confirmed: weeks.some(w => w.data.number === i + 1),
        score: this.totals(s, cycle, i + 1)
      }));
      const occurrences = s.all("occurrence").filter(o => o.data.cycle_id === cycle.id);
      const logs = this.logs(s, cycle.id);
      const week = weeks.find(w => w.data.number === number);
      const actions = number ? week ? occurrences.filter(o => o.data.week_id === week.id) : await proposals(s, cycle.id, number) : [];
      return {
        reviewedProposal: number && !week ? await digest(actions) : undefined,
        cycle, now, timeline, elapsed: elapsed(start_date, now), week, actions, occurrences, logs, sync: this.syncStatus(rows),
        goals: s.all("goal").filter(g => g.data.cycle_id === cycle.id),
        habits: s.all("habit").filter(h => h.data.cycle_id === cycle.id),
        schedules: s.all("schedule").filter(h => h.data.cycle_id === cycle.id).sort((a, b) => b.data.effective_week - a.data.effective_week),
        outcomes: s.all("outcome").filter(o => o.data.cycle_id === cycle.id).sort((a, b) => b.data.local_date.localeCompare(a.data.local_date)),
        progress: this.outcomeProgress(s, cycle.id)
      };
    }, true);
  }
  async setup(includeVision: boolean) {
    return this.snapshot(s => {
      const cycles = s.all("cycle");
      const drafts = cycles.filter(c => c.data.status === "draft" && c.data.end_date >= localDate(this.clock(), c.data.timezone));
      const goals = s.all("goal").filter(g => g.data.active && drafts.some(c => c.id === g.data.cycle_id));
      const visions = includeVision ? s.all("vision").filter(v => !v.data.archived_at) : [];
      return { active: cycles.some(c => c.data.status === "active"), drafts, goals, visions };
    }, !includeVision);
  }
  /** One authenticated read for the active cycle and its daily execution context. */
  async execution(day?: string) {
    return this.snapshot((s, rows) => {
      const sync = this.syncStatus(rows);
      const cycle = s.all("cycle").find(c => c.data.status === "active");
      if (!cycle) return { sync, data: null, draft: s.all("cycle").some(c => c.data.status === "draft" && c.data.end_date >= localDate(this.clock(), c.data.timezone)) };
      const { start_date, end_date, timezone } = cycle.data;
      const now = localDate(this.clock(), timezone);
      const selected = day && day >= start_date && day <= end_date ? day : now;
      const position = elapsed(start_date, selected);
      if (!position.week || !position.day) return { sync, data: null, outside: { title: cycle.data.title, start_date, end_date, now, timezone } };
      const week = position.week;
      const start = boundaries(start_date, week).week_start;
      const today = this.daily(s, cycle.id, selected);
      for (const items of [today.dated, today.flexible])
        items.sort((a, b) => a.data.title.localeCompare(b.data.title) || a.data.slot - b.data.slot || a.id.localeCompare(b.id));
      const weekly = this.totals(s, cycle, week);
      const goals = new Map(s.all("goal").filter(g => g.data.cycle_id === cycle.id).map(g => [g.id, g.data.title]));
      const operations = new Map(rows.filter(r => r.purpose === "outbox").map(r => [r.id, (r.value as Pending).state]));
      const activitySync = new Map<string, string>();
      for (const { log } of [...today.dated, ...today.flexible]) {
        if (!log) continue;
        const record = s.get("activity", log.id);
        const state = operations.get(record.last_operation ?? "");
        if (state) activitySync.set(log.id, state);
        else if (record.server_revision !== null) activitySync.set(log.id, "acknowledged");
      }
      const returning = selected === now && this.afterMiss(s, cycle.id, now);
      return {
        sync, data: {
          cycle, now, today, weekly, goals, returning, activitySync, week, dayNumber: position.day,
          dates: Array.from({ length: 7 }, (_, i) => add(start, i))
        }
      };
    }, true);
  }
  private afterMiss(s: DomainState, cycleId: string, now: string) {
    const logs = new Map(this.logs(s, cycleId).map(log => [log.occurrence_id, log]));
    const latest = new Map<string, string>(), completed = new Map<string, string>();
    for (const occurrence of s.all("occurrence")) {
      const { habit_id, scheduled_date, cycle_id, target } = occurrence.data;
      if (cycle_id !== cycleId || !habit_id || !scheduled_date || scheduled_date >= now) continue;
      if ((latest.get(habit_id) ?? "") < scheduled_date) latest.set(habit_id, scheduled_date);
      const log = logs.get(occurrence.id);
      if (log && completion(log.value, target, log.status) === "completed" && (completed.get(habit_id) ?? "") < scheduled_date)
        completed.set(habit_id, scheduled_date);
    }
    return [...completed].some(([habit, day]) => latest.get(habit)! > day);
  }
  private daily(s: DomainState, cycleId: string, day?: string) {
    const c = s.cycle(cycleId, false); const today = localDate(this.clock(), c.data.timezone); const selected = day ?? today; date(selected);
    const n = elapsed(c.data.start_date, selected).week; const plans = new Set(s.all("week").filter(w => w.data.cycle_id === cycleId && w.data.number === n).map(w => w.id));
    const logs = this.logs(s, cycleId), byOccurrence = new Map(logs.filter(a => a.occurrence_id).map(a => [a.occurrence_id!, a]));
    const present = (o: Entity<"occurrence">) => {
      const log = byOccurrence.get(o.id); return {
        ...o, log: log ?? null,
        state: log ? completion(log.value, o.data.target, log.status) : o.data.due_date < today ? "missed" : "pending"
      };
    };
    return {
      day: selected, dated: s.all("occurrence").filter(o => o.data.cycle_id === cycleId && o.data.scheduled_date === selected).map(present),
      flexible: s.all("occurrence").filter(o => plans.has(o.data.week_id) && o.data.slot > 0).map(present),
      unplanned: logs.filter(l => !l.occurrence_id && l.local_date === selected),
      journals: s.all("journal").filter(j => j.data.cycle_id === cycleId && j.data.local_date === selected), score: this.totals(s, c, undefined, selected)
    };
  }
  async insights(cycleId: string) {
    return this.snapshot(s => this.patterns(s, cycleId));
  }
  async reflection(cycleId?: string, period?: number) {
    return this.snapshot((s, rows) => {
      const cycles = s.all("cycle").filter(c => c.data.status !== "draft")
        .sort((a, b) => b.data.start_date.localeCompare(a.data.start_date));
      const cycle = cycleId ? cycles.find(c => c.id === cycleId) :
        cycles.find(c => c.data.status === "active") ?? cycles.find(c => c.data.status === "review");
      const sync = this.syncStatus(rows);
      if (!cycle) return { cycles, sync, report: null };
      const id = cycle.id;
      const now = localDate(this.clock(), cycle.data.timezone);
      const plans = s.all("week").filter(w => w.data.cycle_id === id);
      const insights = this.patterns(s, id, period);
      const weeks = insights.weeks.map(w => ({
        ...w, ...boundaries(cycle.data.start_date, w.week),
        plan: plans.find(p => p.data.number === w.week)
      }));
      const journals = s.all("journal").filter(j => j.data.cycle_id === id &&
        (j.data.kind === "review" || j.data.kind === "retrospective"));
      const goals = s.all("goal").filter(g => g.data.cycle_id === id);
      const outcomes = s.all("outcome").filter(o => o.data.cycle_id === id)
        .sort((a, b) => a.data.local_date.localeCompare(b.data.local_date) || a.created_at.localeCompare(b.created_at));
      const habits = insights.habits.map(h => ({ ...h, title: s.get("habit", h.habit_id).data.title }));
      const actions = s.all("occurrence").filter(o => o.data.cycle_id === id);
      const logs = this.logs(s, id);
      return {
        cycles, sync, report: {
          ...insights, progress: insights.outcomes, weeks, habits, cycle, now, goals, outcomes, journals, actions, logs, score: this.totals(s, cycle)
        }
      };
    }, true);
  }
  private patterns(s: DomainState, cycleId: string, period?: number) {
    const periodId = period && s.all("week").find(w => w.data.cycle_id === cycleId && w.data.number === period)?.id;
    const c = s.cycle(cycleId, false), today = localDate(this.clock(), c.data.timezone);
    const occurrences = s.all("occurrence").filter(o => o.data.cycle_id === cycleId && (!period || o.data.week_id === periodId)), logs = this.logs(s, cycleId);
    const byOccurrence = new Map(logs.filter(l => l.occurrence_id).map(l => [l.occurrence_id!, l]));
    const rate = (selected: Entity<"occurrence">[]) => score(selected.map(o => ({ id: o.id, target: o.data.target })), logs);
    const habits = s.all("habit").filter(h => h.data.cycle_id === cycleId).map(h => {
      const selected = occurrences.filter(o => o.data.habit_id === h.id).sort((a, b) =>
        a.data.due_date < b.data.due_date ? -1 : a.data.due_date > b.data.due_date ? 1 : a.data.key < b.data.key ? -1 : 1);
      let current = 0, longest = 0;
      for (const o of selected) {
        const l = byOccurrence.get(o.id);
        if (l && completion(l.value, o.data.target, l.status) === "completed") { current++; longest = Math.max(longest, current); }
        else if (o.data.due_date < today) current = 0;
      }
      return { habit_id: h.id, ...rate(selected), current_scheduled_streak: current, longest_scheduled_streak: longest };
    });
    const outcomes = this.outcomeProgress(s, cycleId);
    const weekdays = Array.from({ length: 7 }, (_, i) => ({
      weekday: i + 1,
      ...rate(occurrences.filter(o => o.data.scheduled_date && (new Date(`${o.data.scheduled_date}T00:00:00Z`).getUTCDay() || 7) === i + 1))
    }));
    const pairs: { energy: number; percent: number; }[] = [];
    for (const j of s.all("journal").filter(j => j.data.cycle_id === cycleId && j.data.kind === "morning")) {
      const daily = this.totals(s, c, period, j.data.local_date!);
      if (daily.total && typeof j.data.data.energy === "number") pairs.push({ energy: j.data.data.energy, percent: daily.percent! });
    }
    const energy_groups = pairs.length < 7 ? [] : [1, 2, 3, 4, 5].flatMap(energy => {
      const group = pairs.filter(p => p.energy === energy);
      return group.length ? [{ energy, days: group.length, mean_daily_execution: group.reduce((n, p) => n + p.percent, 0) / group.length }] : [];
    });
    return {
      habits, outcomes, weekdays, elapsed: elapsed(c.data.start_date, today), energy_association: { paired_days: pairs.length, minimum: 7, energy_groups },
      weeks: Array.from({ length: 12 }, (_, i) => ({ week: i + 1, ...this.totals(s, c, i + 1) }))
    };
  }
  async history(entityId?: string) {
    return this.vault.transact([...DOMAIN_PURPOSES, "history"], async rows => ({
      writes: [], result: [...rows.filter(r => r.purpose === "history").map(r => r.value as Record<string, unknown>), ...activeEvents(rows).filter(e => ["history", "vision_history", "sync_evidence", "resolution_history"].includes(e.event.kind)).map(e => e.event.data)]
        .filter(v => !entityId || v.entity_id === entityId)
    }), true);
  }
  async pending() { return this.vault.transact(["outbox"], async rows => ({ writes: [], result: orderPending(rows.map(r => r.value as Pending)) }), true); }
  async aliases() { return this.vault.transact(["aliases"], async rows => ({ writes: [], result: rows.map(r => r.value) }), true); }
}
