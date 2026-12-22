import type { JournalData } from "../domain/entities";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { access } from "./access";
import { Action, Copy, Heading } from "./shared";
import { Do, Field, Info, s } from "./DailyControls";
import { Choices, id, ListRow, Save } from "./PlanControls";
import { label, Open, Outcomes, Page, ratio, Report, Result, Week } from "./Insights";

export type Props = {
  data: Report; page: Page; week: Week; open: Open; busy: boolean;
  save: (command: Save, next: Page) => void; go: (path: string) => void;
};
export function Trail({ names }: { names: Map<string, string>; }) {
  const [events, set] = useState<Awaited<ReturnType<ReturnType<typeof access>["auditTrail"]>> | null>();
  const ids = Array.from(names.keys()).join(",");
  useEffect(() => {
    let live = true;
    const session = access();
    void session.auditTrail(session.snapshot().epoch, ids.split(",")).then(r => {
      if (live) set(r);
    }).catch(() => { if (live) set(null); });
    return () => { live = false; };
  }, [ids]);
  if (!events) return <Copy alert={events === null}>{events === null ? "Could not load revisions." : "Reading revisions…"}</Copy>;
  return <>{!events.length && <Copy>No changes recorded.</Copy>}
    {events.map((e, i) => <View key={i} style={s.line}>
      <Text style={s.label}>{names.get(e.id)}</Text>
      <Copy small>{e.at.replace("T", " ")} · {e.reason}</Copy>
      {!!e.value && <Copy small>Recorded value · {e.value}</Copy>}
      {!!e.text && <Copy small>{e.text}</Copy>}
    </View>)}</>;
}

export function Reviews({ data, page, week, open, save, busy, go }: Props) {
  const { cycle, journals, weeks } = data;
  const archived = cycle.data.status === "archived";
  const existing = (n: number) => journals.find(j => j.data.kind === "review" && j.data.week === n);
  const prior = existing(week.week);
  const [values, edit] = useState<JournalData["data"]>(prior?.data.data ?? {});
  const [reason, explain] = useState("");
  const [changes, show] = useState(false);
  const available = weeks.filter(w => w.week_start <= data.now).reverse();
  const latest = available[0];
  if (page === "reviews") return <>
    <Heading>Reviews</Heading>
    {!latest && <Copy>Reviews open at the start of each week.</Copy>}
    <View>{available.map(w => <ListRow key={w.week} title={label(w.week)}
      detail={(existing(w.week) ? "Saved" : archived ? "No review" : "Review due") + " · " + ratio(w)}
      action="Open" press={() => open("score", w.week)} />)}
      <ListRow title="Cycle retrospective" detail={cycle.data.status === "active" ? "Available after cycle ends" : "View reflection"}
        press={() => open(cycle.data.status === "active" ? "end" : "retro")} />
    </View>
    {latest && !archived && <Action label="Open weekly review" onPress={() => open("form", latest.week)} />}
    {cycle.data.status === "active" && <Action secondary label="Plan next week" onPress={() => go("/plan")} />}
    <Action link label={archived ? "Back to cycle" : "Back to insights"} onPress={() => open(archived ? "detail" : "insights")} />
  </>;
  if (page === "history") {
    const names = new Map<string, string>();
    if (week.plan) names.set(week.plan.id, "Weekly plan");
    if (prior) names.set(prior.id, "Reflection");
    const actions = data.actions.filter(a => a.data.week_id === week.plan?.id);
    for (const log of data.logs) {
      const item = actions.find(a => a.id === log.occurrence_id);
      if (item) names.set(log.id, item.data.title + " · " + log.local_date);
    }
    for (const o of data.outcomes) if (o.data.local_date >= week.week_start && o.data.local_date <= week.week_end)
      names.set(o.id, "Outcome · " + data.goals.find(g => g.id === o.data.goal_id)?.data.title);
    return <>
      <Heading>Plan revisions</Heading>
      <Info label="Original snapshot" value={(week.plan?.data.original_ids.length ?? 0) + " committed occurrences"} />
      {actions.map(a => <Info key={a.id} label={a.data.title}
        value={(week.plan?.data.original_ids.includes(a.id) ? "Original" : "Added") + " · " +
          (a.data.scheduled_date ?? "Flexible") + " · " + a.data.target + " " + (a.data.unit || a.data.target_type)} />)}
      <Text style={s.sub}>Correction history</Text>
      <Trail names={names} />
      <Info label="Updated score" value={ratio(week) + " · recalculated from current logs"} />
      <Action secondary label="Back to scorecard" onPress={() => open("score", week.week)} />
    </>;
  }
  if (page === "score") {
    const met = week.percent !== null && week.percent >= week.target;
    return <>
      <Heading>{label(week.week)} scorecard</Heading>
      <View style={s.row}>
        <View style={{ flex: 1 }}><Result title={week.provisional ? "Execution" : "Execution · week closed"} value={week} /></View>
        {met && <Do pose="celebrate" size={82} />}
      </View>
      <Copy success={met}>{met ? "Target achieved" : "Execution target · 85%"}</Copy>
      <View>{data.habits.filter(h => h.total).map(h => <Info key={h.habit_id} label={h.title} value={ratio(h)} />)}
        {data.actions.filter(a => a.data.week_id === week.plan?.id && !a.data.habit_id).map(a =>
          <Info key={a.id} label={a.data.title} value={"One-off · " + a.data.due_date} />)}
      </View>
      <Action secondary label="View revision history" onPress={() => open("history", week.week)} />
      {week.week_start <= data.now && (!archived || prior) &&
        <Action label="Open review" onPress={() => open("form", week.week)} />}
      <Action link label="Back to reviews" onPress={() => open("reviews")} />
    </>;
  }
  const fields = [["wins", "Wins", "What worked?"], ["blockers", "Blockers", "What got in the way?"],
  ["next_adjustments", "Next week", "What will change?"], ["lessons", "Lessons", "What did you learn?"]] as const;
  return <>
    <View style={s.row}><View style={{ flex: 1 }}><Heading>{label(week.week)} review</Heading></View><Do pose="reflect" size={76} /></View>
    <Result value={week} title="Weekly execution" />
    {fields.map(([key, title, hint]) => archived ? <Info key={key} label={title} value={String(values[key] || "—")} /> :
      <Field short key={key} label={title} hint={hint} disabled={busy} value={String(values[key] ?? "")}
        change={text => edit({ ...values, [key]: text })} />)}
    {archived ? <Info label="Confidence" value={String(values.confidence ?? "—")} /> :
      <Choices label="Confidence" value={String(values.confidence ?? "")} options={["1", "2", "3", "4", "5"].map(n => [n, n])}
        change={n => edit({ ...values, confidence: Number(n) })} />}
    <Text style={s.sub}>Outcome changes</Text>
    <Outcomes data={data} week={week} />
    {prior && <>
      <Action link label="Review history" onPress={() => show(!changes)} />
      {changes && <Trail names={new Map([[prior.id, "Reflection"]])} />}
      {!archived && <Field short label="Reason for change" disabled={busy} value={reason} change={explain} />}
    </>}
    {!archived && <Action label="Save review" disabled={busy || (!!prior && !reason.trim()) ||
      !fields.some(([k]) => String(values[k] ?? "").trim())} onPress={() => save({
        type: "journal.save", kind: "review", week: week.week, entity_id: prior?.id ?? id(), command_id: id(),
        expected_revision: prior?.local_revision ?? 0, cycle_id: cycle.id, payload: { data: values, reason: reason.trim() }
      }, "reviews")} />}
    <Action link label="Back to reviews" disabled={busy} onPress={() => open("reviews")} />
  </>;
}
