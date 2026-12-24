import { Text, View } from "react-native";
import type { LocalQueries } from "../domain/queries";
import { Action, Copy, Heading, palette } from "./shared";
import { Info, Meter, percent, s, Tap } from "./DailyControls";
import { ListRow } from "./PlanControls";

export type Report = NonNullable<Awaited<ReturnType<LocalQueries["reflection"]>>["report"]>;
export type Week = Report["weeks"][number];
export type Page = "insights" | "patterns" | "reviews" | "form" | "score" | "history" |
  "archive" | "detail" | "end" | "retro" | "close" | "copy" | "export";
export type Open = (page: Page, week?: number, cycle?: string, period?: number) => void;
export const label = (n: number) => "Week " + String(n).padStart(2, "0");
export const ratio = (v: { completed: number; total: number; percent: number | null; }) =>
  v.total ? v.completed + " / " + v.total + " · " + percent(v.percent) : "No commitments";
export function Result({ value, title }: { value: Report["score"]; title: string; }) {
  return <View style={[s.line, { gap: 10 }]}>
    <Copy small>{title}{value.provisional ? " · provisional" : ""}</Copy>
    <Text style={[s.title, { color: palette.deep, fontSize: 42, lineHeight: 50 }]}>{percent(value.percent)}</Text>
    <Copy small>{value.completed} of {value.total} committed</Copy>
    <Meter percent={value.percent} />
  </View>;
}

export function Outcomes({ data, week }: { data: Report; week?: Week; }) {
  return <>{data.goals.map(g => {
    const values = data.outcomes.filter(o => o.data.goal_id === g.id && (!week ||
      (o.data.local_date >= week.week_start && o.data.local_date <= week.week_end)));
    const progress = data.outcomes.filter(o => o.data.goal_id === g.id && (!week || o.data.local_date <= week.week_end)).at(-1);
    const unit = " " + (g.data.unit ?? "");
    return <View key={g.id} style={s.line}>
      <Text style={s.label}>{g.data.title}</Text>
      <Copy small>{g.data.baseline} baseline · {progress?.data.value ?? g.data.baseline} / {g.data.target}{unit}</Copy>
      {values.length ? values.map(o => <Copy key={o.id} small>{o.data.local_date} · {o.data.value}{unit}</Copy>) :
        <Copy small>No observations in this period</Copy>}
    </View>;
  })}</>;
}

export function Insights({ data, open, patterns, period }: { data: Report; open: Open; patterns: boolean; period?: number; }) {
  const { weeks, habits, weekdays, energy_association: energy, elapsed } = data;
  const current = elapsed.week ?? (elapsed.elapsed_days ? 12 : 1);
  const selected = weeks[(period ?? current) - 1]!;
  const periodText = period ? label(period) + " · " + selected.week_start + " – " + selected.week_end : data.cycle.data.title;
  if (patterns) return <>
    <Heading>Activity patterns</Heading>
    <Copy small>{periodText}</Copy>
    {!habits.length && <Copy>No habits in this cycle.</Copy>}
    {habits.map(h => <View key={h.habit_id} style={s.line}>
      <Text style={s.label}>{h.title}</Text>
      <Copy small>{ratio(h)} · scheduled streak {h.current_scheduled_streak} · best {h.longest_scheduled_streak}</Copy>
      <Meter percent={h.percent} />
    </View>)}
    <View style={s.line}>
      <Text style={s.label}>Mood and energy</Text>
      <Copy small>{energy.paired_days} paired days · {energy.minimum} required</Copy>
      {!energy.energy_groups.length && <Copy small>Not enough paired observations</Copy>}
      {energy.energy_groups.map(g => <Copy small key={g.energy}>Energy {g.energy}/5 · {g.days} days · {percent(g.mean_daily_execution)} mean daily execution</Copy>)}
      <Copy small>Only morning energy with dated commitments is paired. Patterns are descriptive and do not establish causation.</Copy>
    </View>
    <Action secondary label="View weekly reviews" onPress={() => open("reviews")} />
    <Text style={s.sub}>By weekday</Text>
    <Copy small>Dated commitments only. Flexible sessions count towards weekly execution.</Copy>
    {weekdays.map(d => <Info key={d.weekday} label={["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][d.weekday - 1]!} value={ratio(d)} />)}
    <Text style={s.sub}>Outcome trend</Text>
    <Outcomes data={data} week={period ? selected : undefined} />
    <Action link label="Back to insights" onPress={() => open("insights")} />
  </>;
  const scores = period ? [selected] : weeks.filter(w => w.week_start <= data.now || w.total);
  const total = period ? selected : data.score;
  return <>
    <Text accessibilityRole="header" style={s.title}>Insights</Text>
    <View style={s.row}>
      {["Cycle", "Weekly"].map((text, i) => {
        const on = !!i === !!period;
        return <Tap wide key={text} label={text} selected={on} press={() => open("insights", undefined, undefined, i ? current : 0)}>
          <Text style={[s.field, {
            textAlign: "center", color: on ? palette.deep : palette.ink, borderColor: on ? palette.deep : palette.control,
            backgroundColor: on ? palette.surface : palette.canvas
          }]}>{text}</Text>
        </Tap>;
      })}
    </View>
    {!!period && <View style={s.row}>
      <Action link label="Previous" disabled={period === 1} onPress={() => open("insights", undefined, undefined, period - 1)} />
      <Copy>{label(period)}</Copy>
      <Action link label="Next" disabled={period === 12} onPress={() => open("insights", undefined, undefined, period + 1)} />
    </View>}
    <View style={s.panel}>
      <Copy small>{period ? periodText : "Cycle execution to date"}</Copy>
      <Text style={s.title}>{percent(total.percent)}</Text>
      <Copy small>{total.completed} of {total.total} committed · {total.provisional ? "provisional" : "closed"}</Copy>
      {!total.total ? <Copy>Confirm a weekly plan to see execution.</Copy> :
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {scores.map(w => <Tap wide key={w.week} label={label(w.week) + " " + ratio(w)} press={() => open("score", w.week)}>
            <View style={{ alignItems: "center", minWidth: 44 }}>
              <Copy small>{w.percent === null ? "–" : percent(w.percent)}</Copy>
              <View style={{ height: 80, justifyContent: "flex-end" }}>
                <View style={{ width: 32, height: (w.percent ?? 0) * 0.8, backgroundColor: w.week === current ? palette.deep : palette.green }} />
              </View>
              <Copy small>W{w.week}</Copy>
            </View>
          </Tap>)}
        </View>}
    </View>
    <View>
      <ListRow title="Weekly score" detail={ratio(selected)} action={percent(selected.percent)} press={() => open("score", selected.week)} />
      <Info label="Cycle progress" value={elapsed.day ? "Day " + elapsed.day + " of 84" : elapsed.elapsed_days + " of 84 days elapsed"} />
      <ListRow title="Activity patterns" detail="Completion by habit" action="View" press={() => open("patterns")} />
      <ListRow title="Weekly reviews" detail={data.journals.filter(j => j.data.kind === "review").length + " reviews saved"} action="View" press={() => open("reviews")} />
      <ListRow title="Cycle retrospective" detail={data.cycle.data.status === "active" ? "Finish this cycle to reflect" : "Review this cycle"} action="View"
        press={() => open(data.cycle.data.status === "active" ? "end" : "retro")} />
    </View>
    <Text style={s.sub}>Weekly results</Text>
    {scores.map(w => <ListRow key={w.week} title={label(w.week)} detail={ratio(w)} action="View" press={() => open("score", w.week)} />)}
  </>;
}
