import { ReactNode, useState } from "react";
import { Text, View } from "react-native";
import { completion } from "../domain/calculations";
import { Entity, ScheduleInput, TargetType } from "../domain/entities";
import { access } from "./access";
import { Action, Copy, Frame, Heading } from "./shared";
import { Field, format, Info, s, Tap } from "./DailyControls";
import { Choices, id, ListRow, Plan, Props, Route } from "./PlanControls";

const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function frequencyText(schedule: ScheduleInput) {
  return schedule.kind === "daily" ? "Daily" : schedule.kind === "quota" ? schedule.quota + " per week" :
    schedule.weekdays!.map(n => days[n - 1]).join(" / ");
}
function targetText(schedule: ScheduleInput) {
  return schedule.target_type === "binary" ? "Complete once" : schedule.target + " " + (schedule.unit || schedule.target_type);
}
function describe(schedule: ScheduleInput) {
  return (schedule.enabled === false ? "Paused · " : "") + frequencyText(schedule) + " · " + targetText(schedule);
}
function future(plan: Plan, last = 0) {
  const locked = Math.max(last, ...plan.timeline.filter(w => w.confirmed).map(w => w.number));
  return plan.timeline.filter(w => w.number > locked && (plan.cycle.data.status === "draft" || w.week_start > plan.now));
}
function displayed(plan: Plan, schedules: Entity<"schedule">[]) {
  const current = plan.elapsed.week ?? (plan.now < plan.cycle.data.start_date ? 1 : 12);
  const version = schedules.find(v => v.data.effective_week <= current) ?? schedules[schedules.length - 1];
  if (!version) return "No schedule";
  const data = version.data;
  return describe(data) + (data.effective_week > current ? " · from week " + data.effective_week : "");
}
export function TargetFields({ type, value, unit, change }: {
  type: TargetType; value: string; unit: string; change: (type: TargetType, value: string, unit: string) => void;
}) {
  return <>
    <Choices label="Type" value={type} options={[["binary", "Yes or no"], ["count", "Count"], ["duration", "Duration"], ["quantity", "Quantity"]]}
      change={v => change(v as TargetType, v === "binary" ? "1" : "", v === "duration" ? "minutes" : "")} />
    {type !== "binary" && <>
      <Field numeric label="Target" value={value} change={v => change(type, v, unit)} />
      <Field single label="Unit" value={unit} change={v => change(type, value, v)} />
    </>}
  </>;
}

function HabitForm({ plan, route, open, save, busy, error, habit, latest }: Props & {
  habit?: Entity<"habit">; latest?: Entity<"schedule">;
}) {
  const h = habit?.data, prior = latest?.data;
  const goals = plan.goals.filter(g => g.data.active);
  const [goal, link] = useState(route.goal ?? goals[0]?.id ?? "");
  const [title, name] = useState(h?.title ?? "");
  const [note, annotate] = useState(h?.note ?? "");
  const [reason, explain] = useState("");
  const choices = future(plan, prior?.effective_week);
  const [schedule, set] = useState<ScheduleInput>(() => ({
    id: id(), effective_week: choices[0]?.number ?? 0, kind: prior?.kind ?? "daily",
    weekdays: prior?.weekdays ?? [], quota: prior?.quota ?? 1, target: prior?.target ?? "1", unit: prior?.unit ?? "",
    target_type: prior?.target_type ?? "binary", enabled: prior?.enabled ?? true,
    start_date: prior?.start_date ?? null, end_date: prior?.end_date ?? null
  }));
  const [expanded, expand] = useState("");
  const option = (label: string, summary: string, children: ReactNode) => <View style={{ gap: 6 }}>
    <Text style={[s.label, { fontSize: 13 }]}>{label}</Text>
    <Tap disabled={busy} label={label} selected={expanded === label} press={() => expand(expanded === label ? "" : label)}>
      <Text style={s.field}>{summary}</Text>
    </Tap>
    {expanded === label && children}
  </View>;
  const update = (patch: Partial<ScheduleInput>) => set(p => ({ ...p, ...patch }));
  const detail: Route = { page: "habit", habit: habit?.id };
  const list: Route = { page: "habits" };
  const archive = route.page === "archiveHabit";
  const fields = route.page === "rename" || !habit;
  const submit = () => {
    if (!habit) {
      const key = id();
      save({
        type: "habit.create", command_id: id(), cycle_id: plan.cycle.id, payload: {
          id: key, title, note, goal_id: goal, schedule
        }
      }, list);
      return;
    }
    const base = { entity_id: habit.id, expected_revision: habit.local_revision, command_id: id() };
    if (archive) save({ ...base, type: "habit.archive", payload: { reason } }, list);
    else if (fields) save({ ...base, type: "habit.edit", payload: { title, note } }, detail);
    else save({ ...base, type: "schedule.append", payload: schedule }, detail);
  };
  const canSave = archive ? reason.trim() : fields && habit ? title.trim() : choices.length && (habit || (goal && title.trim()));
  return <Frame lock={access().lock} busy={busy} error={error} footer={<>
    <Action disabled={busy || !canSave} label={archive ? "Confirm archive" : fields ? "Save habit" : "Save schedule"} onPress={submit} />
    <Action link disabled={busy} label="Cancel" onPress={() => open(habit ? detail : list)} />
  </>}>
    <Heading>{archive ? "Archive habit" : !habit ? "Add habit" : fields ? "Edit habit" : "Edit future schedule"}</Heading>
    {fields && <Field single label="Name" value={title} change={name} disabled={busy} />}
    {!habit && (goals.length ? option("Linked goal", goals.find(g => g.id === goal)?.data.title ?? "Choose goal", <Choices label="Linked goal" options={goals.map(g => [g.id, g.data.title])} value={goal} change={v => { link(v); expand(""); }} />) :
      <Copy>Add an active goal first.</Copy>)}
    {archive ? <>
      <Copy>{h?.title} will be read-only. Prior logs and confirmed commitments will remain.</Copy>
      <Field label="Reason" value={reason} change={explain} disabled={busy} />
    </> : route.page !== "rename" && (choices.length ? <>
      {option("Type and target", schedule.target_type === "binary" ? "Complete once" :
        schedule.target_type[0]!.toUpperCase() + schedule.target_type.slice(1) + " · " + targetText(schedule),
        <TargetFields type={schedule.target_type} value={schedule.target} unit={schedule.unit ?? ""}
          change={(target_type, target, unit) => update({ target_type, target, unit })} />)}
      {option("Schedule", frequencyText(schedule) || "Choose days", <>
        <Choices label="Schedule" options={[["daily", "Daily"], ["weekdays", "Weekdays"], ["quota", "Weekly quota"]]} value={schedule.kind}
          change={kind => update({ kind: kind as ScheduleInput["kind"], weekdays: [] })} />
        {schedule.kind === "weekdays" && <Choices label="Days" options={days.map((day, i) => [String(i + 1), day])}
          value={schedule.weekdays!.map(String)} change={key => {
            const selected = schedule.weekdays!, n = Number(key);
            update({ weekdays: selected.includes(n) ? selected.filter(v => v !== n) : [...selected, n].sort((a, b) => a - b) });
          }} />}
        {schedule.kind === "quota" && <Field numeric label="Sessions per week" value={String(schedule.quota || "")} change={v => {
          if (/^\d{0,2}$/.test(v)) update({ quota: Number(v) });
        }} />}
      </>)}
      {option("Effective start", format(choices.find(w => w.number === schedule.effective_week)!.week_start, { dateStyle: "long" }), <>
        <Choices label="Effective start" value={String(schedule.effective_week)}
          options={choices.map(w => [String(w.number), "W" + w.number + " · " + format(w.week_start, { day: "numeric", month: "short" })])}
          change={v => update({ effective_week: Number(v) })} />
        {prior && !prior.enabled && <Copy small>This version stays paused. Use Resume habit to restart.</Copy>}
        <Field single label="Start date (optional)" hint="YYYY-MM-DD" value={schedule.start_date ?? ""} change={v => update({ start_date: v || null })} />
        <Field single label="End date (optional)" hint="YYYY-MM-DD" value={schedule.end_date ?? ""} change={v => update({ end_date: v || null })} />
      </>)}
    </> : <Copy>No eligible future week remains. Confirmed weeks cannot be rescheduled.</Copy>)}
    {fields && <Field label="Note" hint="Optional" value={note} change={annotate} disabled={busy} />}
  </Frame>;
}

export function Habits(props: Props) {
  const { plan, route, open, save, busy } = props;
  const [search, find] = useState("");
  const [archived, toggle] = useState(false);
  const [limit, more] = useState(14);
  const habit = plan.habits.find(h => h.id === route.habit);
  const versions = plan.schedules.filter(s => s.data.habit_id === habit?.id);
  const latest = versions[0];
  if (route.page === "newHabit" || (habit && !habit.data.archived_at && route.page !== "habit"))
    return <HabitForm {...props} habit={habit} latest={latest} />;
  if (!habit || !latest) return <>
    <Heading>{archived ? "Archived habits" : "Habits"}</Heading>
    <Field single label="Search" hint="Find a habit" value={search} change={find} />
    <View>{plan.habits.filter(h => !!h.data.archived_at === archived && h.data.title.toLowerCase().includes(search.toLowerCase())).map(h => {
      const schedule = plan.schedules.filter(v => v.data.habit_id === h.id);
      return <ListRow title={h.data.title} key={h.id} detail={displayed(plan, schedule)} action="Open" press={() => open({ page: "habit", habit: h.id })} />;
    })}</View>
    <Action secondary label={archived ? "Active habits" : "Archived habits"} onPress={() => toggle(!archived)} />
    {plan.cycle.data.status === "active" && <Action link label="Goals" onPress={() => open({ page: "goals" })} />}
  </>;
  const { data } = habit;
  const next = future(plan, latest.data.effective_week)[0];
  const logs = new Map(plan.logs.map(log => [log.occurrence_id, log]));
  const history = plan.occurrences.filter(o => o.data.habit_id === habit.id).sort((a, b) => b.data.due_date.localeCompare(a.data.due_date));
  const pause = () => {
    if (!next) return;
    const { habit_id, cycle_id, ...schedule } = latest.data;
    save({
      type: "schedule.append", command_id: id(), entity_id: habit.id, expected_revision: habit.local_revision,
      payload: { ...schedule, id: id(), enabled: !schedule.enabled, effective_week: next.number }
    }, route);
  };
  return <>
    <Heading>{data.title}</Heading>
    <View>
      <Info label="Goal" value={plan.goals.find(g => g.id === data.goal_id)?.data.title ?? "Unavailable"} />
      <Info label="Target" value={displayed(plan, versions)} />
      {!!data.note && <Info label="Note" value={data.note} />}
    </View>
    <Heading>History</Heading>
    {!history.length && <Copy small>No confirmed actions yet.</Copy>}
    <View>{history.slice(0, limit).map(o => {
      const log = logs.get(o.id);
      const status = log ? completion(log.value, o.data.target, log.status) : o.data.due_date < plan.now ? "missed" : "pending";
      return <View key={o.id} style={[s.line, s.row]}>
        <View style={{ flex: 1 }}>
          <Text style={s.label}>{o.data.slot ? "Session " + o.data.slot + " · " : ""}{format(log?.local_date ?? o.data.due_date)}</Text>
          <Copy small>{log?.value ?? "No entry"} / {o.data.target} {o.data.unit}</Copy>
        </View><Text style={s.link}>{status}</Text>
      </View>;
    })}</View>
    {limit < history.length && <Action link label="Show more" onPress={() => more(n => n + 14)} />}
    <Info label="Schedule" value={versions.map(v => "From week " + v.data.effective_week + " · " + describe(v.data) +
      (v.data.start_date || v.data.end_date ? " · " + (v.data.start_date ?? plan.cycle.data.start_date) + " to " +
        (v.data.end_date ?? plan.cycle.data.end_date) : "")).join("\n")} />
    {data.archived_at ? <Copy>Archived · read-only</Copy> : <>
      {next && <>
        <Action label="Edit future schedule" disabled={busy} onPress={() => open({ ...route, page: "schedule" })} />
        <Action secondary label={(latest.data.enabled ? "Pause habit" : "Resume habit") + " from week " + next.number} disabled={busy} onPress={pause} />
      </>}
      <Action secondary label="Edit habit" onPress={() => open({ ...route, page: "rename" })} />
      <Action link label="Archive habit" onPress={() => open({ ...route, page: "archiveHabit" })} />
    </>}
    <Action link label="Back to habits" onPress={() => open({ page: "habits" })} />
  </>;
}
