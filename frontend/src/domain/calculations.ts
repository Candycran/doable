/** Pure Phase 02 calculations. No storage, network, UI, or server runtime. */
export type Version = {
  habit_id: string;
  version: number;
  effective_week: number;
  enabled?: boolean;
  kind: "daily" | "weekdays" | "quota";
  weekdays: number[];
  quota: number;
  start_date?: string | null;
  end_date?: string | null;
};
export type Planned = { id: string; target: string; };
export type Log = {
  id: string;
  occurrence_id: string | null;
  revision: number;
  value: string;
  status: string;
};

// UTC is used only as a calendar arithmetic carrier, never as the cycle timezone.
function calendar(value: string): Date {
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error("Invalid calendar date");
  }
  return parsed;
}
export function add(value: string, days: number): string {
  const parsed = calendar(value);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}
export function boundaries(start: string, week = 1) {
  if (!Number.isInteger(week) || week < 1 || week > 12) throw new Error("Week must be 1..12");
  return {
    end: add(start, 83),
    week_start: add(start, (week - 1) * 7),
    week_end: add(start, week * 7 - 1),
  };
}
export function localDate(instant: string, timezone: string): string {
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(instant)) throw new Error("UTC offset required");
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(instant));
  const part = (key: string) => parts.find((item) => item.type === key)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function recurrence(start: string, week: number, versions: Version[]) {
  const bounds = boundaries(start, week);
  const version = versions.filter((v) => v.effective_week <= week)
    .sort((a, b) => b.effective_week - a.effective_week)[0];
  if (!version || version.enabled === false) return [];
  const firstDay = version.start_date && version.start_date > bounds.week_start
    ? version.start_date : bounds.week_start;
  const lastDay = version.end_date && version.end_date < bounds.week_end
    ? version.end_date : bounds.week_end;
  if (firstDay > lastDay) return [];
  const base = `${version.habit_id}:${version.version}:${week}`;
  if (version.kind === "quota") {
    return Array.from({ length: version.quota }, (_, i) => ({
      key: `${base}:slot:${i + 1}`, date: null, slot: i + 1,
    }));
  }
  const result: { key: string; date: string | null; slot: number; }[] = [];
  for (let offset = 0; offset < 7; offset++) {
    const day = add(bounds.week_start, offset);
    const weekday = calendar(day).getUTCDay() || 7;
    if (day >= firstDay && day <= lastDay &&
      (version.kind === "daily" || version.weekdays.includes(weekday))) {
      result.push({ key: `${base}:day:${day}`, date: day, slot: 0 });
    }
  }
  return result;
}
function decimal(value: string): bigint {
  if (!/^\d+(\.\d{1,6})?$/.test(value)) throw new Error("Nonnegative six-place decimal required");
  const [whole = "0", fraction = ""] = value.split(".");
  return BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, "0"));
}
export function completion(value: string, target: string, status = "recorded"): string {
  if (["skipped", "missed", "pending"].includes(status)) return status;
  return decimal(value) >= decimal(target) ? "completed" : "partial";
}
export function score(occurrences: Planned[], logs: Log[]) {
  const planned = new Map(occurrences.map((o) => [o.id, o]));
  const events = new Map<string, Log>();
  for (const log of logs) {
    const previous = events.get(log.id);
    if (!previous || log.revision > previous.revision) events.set(log.id, log);
  }
  const latest = new Map<string, Log>();
  for (const log of events.values()) {
    const key = log.occurrence_id;
    if (!key || !planned.has(key)) continue;
    const previous = latest.get(key);
    if (!previous || log.revision > previous.revision) latest.set(key, log);
  }
  let completed = 0;
  for (const [key, log] of latest) {
    if (completion(log.value, planned.get(key)!.target, log.status) === "completed") completed++;
  }
  const total = planned.size;
  return {
    completed, total, percent: total ? 100 * completed / total : null,
    state: total ? "scored" : "not_scored", target: 85
  };
}
export function elapsed(start: string, today: string) {
  const days = (calendar(today).getTime() - calendar(start).getTime()) / 86400000;
  return {
    elapsed_days: Math.min(84, Math.max(0, days)),
    day: days >= 0 && days < 84 ? days + 1 : null,
    week: days >= 0 && days < 84 ? Math.floor(days / 7) + 1 : null
  };
}

export type GoldenCase = { name: string; expected: unknown; } & (
  | { operation: "boundaries"; input: { start: string; week?: number; }; }
  | { operation: "local_date"; input: { instant: string; timezone: string; }; }
  | { operation: "recurrence"; input: { start: string; week: number; versions: Version[]; }; }
  | { operation: "completion"; input: { value: string; target: string; status?: string; }; }
  | { operation: "score"; input: { occurrences: Planned[]; logs: Log[]; }; }
  | { operation: "elapsed"; input: { start: string; today: string; }; }
);
export function evaluate(test: GoldenCase): unknown {
  switch (test.operation) {
    case "boundaries": return boundaries(test.input.start, test.input.week);
    case "local_date": return localDate(test.input.instant, test.input.timezone);
    case "recurrence": return recurrence(test.input.start, test.input.week, test.input.versions);
    case "completion": return completion(test.input.value, test.input.target, test.input.status);
    case "score": return score(test.input.occurrences, test.input.logs);
    case "elapsed": return elapsed(test.input.start, test.input.today);
  }
}
