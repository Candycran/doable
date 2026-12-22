import { useState } from "react";
import { View } from "react-native";
import { access } from "./access";
import { Action, Copy, Frame, Heading } from "./shared";
import { Field, format, Info, Meter } from "./DailyControls";
import { GoalForm } from "./GoalForm";
import { id, ListRow, Props, Route } from "./PlanControls";

export function Goals({ plan, route, open, save, busy, error }: Props) {
  const { goals, cycle, now } = plan;
  const goal = goals.find(g => g.id === route.goal);
  const active = goals.filter(g => g.data.active);
  const [archived, filter] = useState(false);
  const previous = plan.outcomes.find(o => o.id === route.outcome && o.data.goal_id === goal?.id);
  const [value, enter] = useState(previous?.data.value ?? "");
  const [date, record] = useState(previous?.data.local_date ?? now);
  const [note, annotate] = useState(previous?.data.note ?? "");
  const [reason, explain] = useState("");
  const list: Route = { page: "goals" };
  const detail: Route = { page: "goal", goal: goal?.id };
  const form = { busy, error, lock: access().lock };
  if (route.page === "newGoal" || (route.page === "editGoal" && goal)) {
    return <GoalForm manage cycle={cycle} existing={goal} error={error} busy={busy} close={() => open(goal ? detail : list)}
      submit={(payload, why) => save(goal ? {
        type: "goal.edit", entity_id: goal.id, expected_revision: goal.local_revision, command_id: id(),
        payload: { ...payload, active: true, reason: why }
      } : { type: "goal.create", cycle_id: cycle.id, command_id: id(), payload }, list)} />;
  }
  if (!goal) return <>
    <Heading>{archived ? "Archived goals" : "Goals"}</Heading>
    <View style={{ gap: 8 }}>
      {goals.filter(g => g.data.active !== archived).map(g => {
        const p = plan.progress.find(v => v.goal_id === g.id)!;
        return <View key={g.id} style={{ gap: 8 }}>
          <ListRow title={g.data.title} detail={p.value + " / " + g.data.target + " " + (g.data.unit ?? "")}
            press={() => open({ page: "goal", goal: g.id })} />
          <Meter percent={Math.max(0, Math.min(100, p.progress_percent))} />
        </View>;
      })}
      <Copy small>{active.length} of 5 active goals</Copy>
    </View>
    <Action label="View linked habits" secondary onPress={() => open({ page: "habits" })} />
    {active.length < 5 && !archived && <Action label="Add goal" onPress={() => open({ page: "newGoal" })} />}
    {goals.length > active.length && <Action link label={archived ? "Active goals" : "Archived goals"} onPress={() => filter(!archived)} />}
    <Action link label="12-week plan" onPress={() => open({ page: "plan" })} />
  </>;
  const g = goal.data;
  const linked = plan.habits.filter(h => h.data.goal_id === goal.id);
  const lead = <Info label="Lead actions" value={linked.map(h => h.data.title + (h.data.archived_at ? " (archived)" : "")).join(" · ") || "None linked"} />;
  const values = <View>
    <Info label="Baseline" value={g.baseline + " " + (g.unit ?? "")} />
    <Info label="Target" value={g.target + " " + (g.unit ?? "")} />
  </View>;
  const cancel = <Action label="Cancel" link disabled={busy} onPress={() => open(detail)} />;
  const why = <Field label="Reason" value={reason} change={explain} disabled={busy} />;
  if (route.page === "archiveGoal") return <Frame {...form} footer={<>
    <Action label={g.active ? "Confirm archive" : "Restore goal"} disabled={busy || !reason.trim()} onPress={() => {
      const { title, motivation, baseline, target, unit, target_date } = g;
      save({
        type: "goal.edit", command_id: id(), entity_id: goal.id, expected_revision: goal.local_revision,
        payload: { id: goal.id, title, motivation, baseline, target, unit, target_date, active: !g.active, reason }
      }, list);
    }} />{cancel}
  </>}>
    <Heading>{g.title}</Heading>
    <Copy>Archiving excludes linked habits from new weekly plans. Confirmed commitments and history stay intact.</Copy>
    {lead}{why}
  </Frame>;
  if (route.page === "outcome") return <Frame {...form} footer={<>
    <Action label={previous ? "Save correction" : "Save outcome"} disabled={busy} onPress={() => {
      const payload = { id: previous?.id ?? id(), value: value.trim(), local_date: date, note, reason };
      save(previous ? { type: "outcome.correct", command_id: id(), entity_id: previous.id, expected_revision: previous.local_revision, payload } :
        { type: "outcome.record", command_id: id(), entity_id: goal.id, payload }, detail);
    }} />{cancel}
  </>}>
    <Heading>{g.title}</Heading>{values}
    <Field numeric label="Current outcome" value={value} change={enter} disabled={busy} />
    <Field single label="Recorded date" hint="YYYY-MM-DD" value={date} change={record} disabled={busy} />
    <Field label="Note" hint="Optional" value={note} change={annotate} disabled={busy} />
    {(previous || date < now) && why}
    {lead}
  </Frame>;
  return <>
    <Heading>{g.title}</Heading>
    {!!g.motivation && <Copy>{g.motivation}</Copy>}
    {values}
    <Info label="Target date" value={format(g.target_date, { dateStyle: "long" })} />
    {lead}
    {g.active && <>
      <Action label="Update outcome" onPress={() => open({ page: "outcome", goal: goal.id })} />
      <Action secondary label="Link a new habit" onPress={() => open({ page: "newHabit", goal: goal.id })} />
      <Action secondary label="Edit goal" onPress={() => open({ page: "editGoal", goal: goal.id })} />
    </>}
    <Heading>Outcome history</Heading>
    <Copy small>Outcomes do not change your execution score.</Copy>
    {plan.outcomes.filter(o => o.data.goal_id === goal.id).map(o => <ListRow key={o.id} title={o.data.value + " " + (g.unit ?? "")}
      detail={o.data.local_date + " " + o.data.note} action="Correct" press={() => open({ page: "outcome", goal: goal.id, outcome: o.id })} />)}
    <Action secondary label={g.active ? "Archive goal" : "Restore goal"} disabled={!g.active && active.length >= 5}
      onPress={() => open({ page: "archiveGoal", goal: goal.id })} />
    <Action link label="Back to goals" onPress={() => open(list)} />
  </>;
}
