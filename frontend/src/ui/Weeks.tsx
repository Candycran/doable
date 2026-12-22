import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { add, score } from "../domain/calculations";
import { Entity, OneOff } from "../domain/entities";
import { validate } from "../domain/validation";
import { access } from "./access";
import { Action, Copy, Frame, Heading, palette as c } from "./shared";
import { Do, Field, format, Info, Meter, percent, s } from "./DailyControls";
import { Choices, id, ListRow, Plan, Props } from "./PlanControls";
import { CycleDetails } from "./CycleDetails";
import { TargetFields } from "./Habits";

const full = (day: string) => format(day, { dateStyle: "long" });

function Execution({ result }: { result: Plan["timeline"][number]["score"]; }) {
  return <View style={[s.line, { gap: 8 }]}>
    <Copy small>Weekly execution</Copy>
    <Text style={[s.title, { color: c.deep, fontSize: result.total ? 48 : 30, lineHeight: 54 }]}>{percent(result.percent)}</Text>
    <Copy small>{result.completed} of {result.total}{result.total && result.provisional ? " · provisional" : ""}</Copy>
    <Meter percent={result.percent} />
  </View>;
}
function Revisions({ week }: { week: string; }) {
  const [events, set] = useState<{ reason: string; at: string; }[]>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    const session = access();
    let live = true;
    void session.revisions(session.snapshot().epoch, week).then(items => {
      if (live) set(items);
    }).catch(() => { if (live) fail(true); });
    return () => { live = false; };
  }, [week]);
  if (failed) return <Copy alert>Could not read revision history.</Copy>;
  return <View>{events?.map((e, i) => <Info key={i} label={e.at.slice(0, 10) || "Change"} value={e.reason} />)}</View>;
}

function Weekly({ plan, route, open, save, busy }: Props) {
  const n = route.week!, { week, now, actions, goals } = plan;
  const info = plan.timeline[n - 1]!;
  const late = !week && info.week_start < now;
  const [extras, set] = useState<OneOff[]>([]);
  const [item, edit] = useState<OneOff>();
  const [invalid, warn] = useState("");
  const [reason, explain] = useState("");
  const [breakdown, show] = useState(false);
  const [history, expand] = useState(false);
  const active = goals.filter(g => g.data.active);
  const start = week && now >= info.week_start ? add(now, 1) : info.week_start;
  const change = (patch: Partial<OneOff>) => edit(o => o && { ...o, ...patch });
  const title = "Week " + String(n).padStart(2, "0");
  const dates = format(info.week_start) + " to " + format(info.week_end);
  if (route.page === "week") return <>
    <Heading>{title}</Heading>
    <View>
      <Info label="Dates" value={dates} />
      <Info label="Commitments" value={actions.length + (week ? " planned actions" : " proposed actions")} />
    </View>
    <Execution result={info.score} />
    <Action label="Open weekly plan" onPress={() => open({ page: "weekly", week: n })} />
    <Action secondary label="View goals" onPress={() => open({ page: "goals" })} />
    <Action link label="Back to plan" onPress={() => open({ page: "plan" })} />
  </>;
  if (item) return <>
    <Heading>One-off action</Heading>
    <Field single label="Action title" value={item.title} change={v => change({ title: v })} />
    <Choices label="Goal" options={active.map(g => [g.id, g.data.title])} value={item.goal_id} change={v => change({ goal_id: v })} />
    <Field single label="Scheduled date" hint="YYYY-MM-DD" value={item.scheduled_date} change={v => change({ scheduled_date: v })} />
    <Copy small>{dates}{week ? " · future days only" : ""}</Copy>
    <TargetFields type={item.target_type} value={item.target} unit={item.unit ?? ""}
      change={(target_type, target, unit) => change({ target_type, target, unit })} />
    {invalid && <Copy alert>{invalid}</Copy>}
    <Action label="Apply to draft" onPress={() => {
      try {
        const action = validate<OneOff>("OneOff", item);
        if (action.scheduled_date < info.week_start || action.scheduled_date > info.week_end || (week && action.scheduled_date <= now))
          return warn("Choose an eligible date within this week.");
        set([...extras.filter(a => a.id !== action.id), action]); edit(undefined);
      } catch { warn("Check the title, date and positive target."); }
    }} />
    {extras.some(a => a.id === item.id) && <Action label="Remove from draft" secondary onPress={() => {
      set(extras.filter(a => a.id !== item.id)); edit(undefined);
    }} />}
    <Action label="Cancel" link onPress={() => edit(undefined)} />
  </>;
  const groups = new Map<string, typeof actions>();
  for (const action of actions) {
    const key = action.data.habit_id ?? action.id;
    const group = groups.get(key) ?? [];
    group.push(action); groups.set(key, group);
  }
  const total = actions.length + extras.length;
  const eligible = !week || info.week_end > now;
  const submit = () => {
    if (week) save({
      type: "week.revise", cycle_id: plan.cycle.id, command_id: id(), week: n,
      expected_revision: week.local_revision, payload: { one_offs: extras, reason }
    }, route);
    else save({
      type: "week.confirm", cycle_id: plan.cycle.id, command_id: id(), week: n,
      ...(late ? { late_reason: reason } : {}), payload: { one_offs: extras }
    }, route);
  };
  return <>
    {week ? <>
      <Heading>{title}</Heading>
      <Execution result={info.score} />
    </> : <>
      <View style={s.row}><Heading>Weekly Plan</Heading><Do pose="planner" event="planning" size={76} /></View>
      <Info label="Week" value={String(n).padStart(2, "0") + " · " + dates} />
    </>}
    {goals.map(g => {
      const rows = [...groups.values()].filter(items => items[0]!.data.goal_id === g.id);
      if (!rows.length) return null;
      return <View key={g.id}>
        <Copy small>{g.data.title}</Copy>
        {rows.map(items => {
          const first = items[0]!;
          const result = week && score(items.map(a => ({ id: a.id, target: a.data.target })), plan.logs);
          return <Info key={first.id} label={first.data.title} value={result ?
            result.completed + " / " + result.total : items.length + (items.length === 1 ? " occurrence" : " occurrences")} />;
        })}
      </View>;
    })}
    {!!actions.length && <Action link label={breakdown ? "Hide action dates" : "Show action dates"} onPress={() => show(!breakdown)} />}
    {breakdown && Array.from(groups, ([key, items]) => <Info key={key} label={items[0]!.data.title}
      value={items.map(({ data }) => data.scheduled_date ? format(data.scheduled_date) : "Flexible session " + data.slot).join(" · ")} />)}
    {week && <>
      <Action secondary label={history ? "Hide revisions" : "View revisions"} onPress={() => expand(!history)} />
      {history && <View>
        <Copy>{week.data.original_ids.length} original · {week.data.addition_ids.length} added</Copy>
        {actions.filter(a => week.data.addition_ids.includes(a.id)).map(a =>
          <Info key={a.id} label={a.data.title} value={a.data.scheduled_date!} />)}
        <Revisions week={week.id} />
      </View>}
    </>}
    {extras.map(a => <ListRow key={a.id} title={a.title} detail={a.scheduled_date} action="Edit" press={() => { warn(""); edit(a); }} />)}
    {!week && <Info label="Total" value={total + " commitments"} />}
    {extras.length > 0 && <Copy small>Draft additions are unsaved. Leaving this week or locking discards them.</Copy>}
    {eligible && !!active.length && <Action secondary disabled={busy} label={week ? "Add future action" : "Edit future actions"} onPress={() => {
      warn("");
      edit({
        id: id(), title: "", goal_id: active[0]!.id, target_type: "binary", target: "1", unit: "",
        scheduled_date: start && start <= info.week_end ? start : info.week_end
      });
    }} />}
    {late && <Copy>This week has already started. Explain why this plan is being confirmed late.</Copy>}
    {(late || (!!week && extras.length > 0)) && <Field label="Reason" value={reason} change={explain} disabled={busy} />}
    {!week && <Copy small>Confirmation locks these commitments. Revisions can only add future actions.</Copy>}
    {(!week || !!extras.length) && <Action label={week ? "Save revision" : "Confirm weekly plan"} disabled={busy || ((!!week || late) && !reason.trim())}
      onPress={submit} />}
    <Action link label="Back to plan" onPress={() => open({ page: "plan" })} />
  </>;
}

function Vision({ plan, open, save, error, busy }: Props) {
  const [vision, load] = useState<Entity<"vision"> | null>();
  const [values, set] = useState({ vision: "", annual_direction: "", reason: "" });
  const linked = plan.cycle.data.vision_id;
  useEffect(() => {
    if (!linked) return;
    const session = access();
    let live = true;
    void session.linkedVision(session.snapshot().epoch, linked).then(row => {
      if (!live) return;
      if (row) {
        const { vision, annual_direction, reason } = row.data;
        set({ vision, annual_direction, reason });
      }
      load(row);
    }).catch(() => { if (live) load(null); });
    return () => { live = false; };
  }, [linked]);
  return <Frame lock={access().lock} busy={busy} error={error} footer={<>
    {vision && <Action label="Save vision" disabled={busy || !values.vision.trim()} onPress={() => save({
      type: "vision.edit", command_id: id(), entity_id: vision.id, expected_revision: vision.local_revision, payload: values
    }, { page: "plan" })} />}
    <Action link label="Back to plan" disabled={busy} onPress={() => open({ page: "plan" })} />
  </>}>
    <Heading>Vision</Heading>
    {vision ? <>
      <Field label="Longer-term vision" value={values.vision} change={vision => set({ ...values, vision })} disabled={busy} />
      <Field label="Annual direction" value={values.annual_direction} change={annual_direction => set({ ...values, annual_direction })} disabled={busy} />
      <Field label="Why this matters" value={values.reason} change={reason => set({ ...values, reason })} disabled={busy} />
      <Copy small>The vision saved when you created this cycle stays unchanged.</Copy>
    </> : <Copy>{vision === null ? "Linked vision unavailable." : "Opening local vision…"}</Copy>}
  </Frame>;
}

export function Weeks(props: Props) {
  const { plan, route, open, save, busy, error } = props;
  const { cycle, elapsed, timeline, now } = plan;
  const c = cycle.data;
  const day = elapsed.day ?? elapsed.elapsed_days;
  if (route.page === "vision") return <Vision {...props} />;
  if (route.week) return <Weekly key={plan.week?.local_revision ?? 0} {...props} />;
  if (route.page === "cycle") return <CycleDetails draft={cycle} busy={busy} error={error} back={() => open({ page: "plan" })}
    submit={({ title, mission, identity, color }) => save({
      type: "cycle.edit", entity_id: cycle.id, command_id: id(), expected_revision: cycle.local_revision,
      payload: { title, mission, identity, color }
    }, { page: "plan" })} />;
  return <>
    <Text accessibilityRole="header" style={s.title}>12-week plan</Text>
    <Copy small>{full(c.start_date)} to {full(c.end_date)}</Copy>
    <View style={s.row}>
      <View style={{ flex: 1, gap: 6 }}><Heading>{c.title}</Heading><Copy small>{c.mission}</Copy></View>
      <Do pose={c.identity} size={88} />
    </View>
    <View style={s.row}><Text style={s.link}>Cycle progress</Text><Copy small>Day {day} of 84 · {percent(day * 100 / 84)}</Copy></View>
    <Meter percent={day * 100 / 84} />
    <Heading>Weekly progress</Heading>
    <View>{timeline.map(w => <ListRow key={w.number} title={"Week " + w.number}
      detail={w.week_end < now ? "Closed" : w.week_start > now ? "Upcoming" : "Current week"}
      action={w.confirmed ? percent(w.score.percent) + (w.score.provisional && w.score.total ? " · provisional" : "") : "Draft"}
      press={() => open({ page: "week", week: w.number })} />)}</View>
    <Action label="View goals" onPress={() => open({ page: "goals" })} />
    <Action secondary label="Habit library" onPress={() => open({ page: "habits" })} />
    {c.vision_id && <Action link label="Edit vision" onPress={() => open({ page: "vision" })} />}
    <Action link label="Edit cycle" onPress={() => open({ page: "cycle" })} />
  </>;
}
