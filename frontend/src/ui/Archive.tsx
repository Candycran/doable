import type { JournalData } from "../domain/entities";
import { useState } from "react";
import { Text, View } from "react-native";
import { Action, Copy, Heading } from "./shared";
import { Do, Field, Info, s } from "./DailyControls";
import { Choices, id, ListRow } from "./PlanControls";
import { label, Outcomes, ratio, Report, Result } from "./Insights";
import { Props, Trail } from "./Reviews";

export function download(data: Report) {
  const rows = [
    ["Cycle", data.cycle.data.title, data.cycle.data.start_date, data.cycle.data.end_date],
    ["Week", "Completed", "Committed", "Execution (%)"],
    ...data.weeks.map(w => [w.week, w.completed, w.total, w.percent ?? ""]),
    ["Goal", "Baseline", "Target", "Unit", "Latest"],
    ...data.goals.map(g => [g.data.title, g.data.baseline, g.data.target, g.data.unit ?? "",
    data.progress.find(o => o.goal_id === g.id)?.value ?? g.data.baseline]),
    ["Action", "Due", "Target", "Unit", "Recorded", "Status"],
    ...data.actions.map(a => {
      const log = data.logs.find(l => l.occurrence_id === a.id);
      return [a.data.title, a.data.due_date, a.data.target, a.data.unit || a.data.target_type, log?.value ?? "", log?.status ?? ""];
    })
  ];
  const csv = rows.map(row => row.map(cell => {
    const text = String(cell).replace(/[\r\n\t]/g, " ");
    return '"' + (/^\s*[=+@\-＝＋＠－]/u.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = "doable-cycle.csv";
    link.click();
  } finally { URL.revokeObjectURL(url); }
}

export function Archive({ data, page, open, busy, save, go }: Props) {
  const { cycle, journals } = data;
  const c = cycle.data;
  const archived = c.status === "archived";
  const prior = journals.find(j => j.data.kind === "retrospective");
  const [values, edit] = useState<JournalData["data"]>(prior?.data.data ?? { reset_week: false });
  const [reason, explain] = useState("");
  const [title, rename] = useState("");
  const [start, date] = useState(data.now);
  const [selected, select] = useState<string[]>([]);
  const [confirm, check] = useState(false);
  const [error, warn] = useState(false);
  if (page === "detail") return <>
    <Heading>{c.title}</Heading>
    <Do pose={c.identity} size={200} />
    <Copy small>{c.start_date} – {c.end_date} · {archived ? "Archived" : "In review"}</Copy>
    <Result value={data.score} title="Cycle execution" />
    <Info label="Goals" value={data.goals.length + " goals · " + data.progress.filter(g => g.progress_percent >= 100).length + " achieved"} />
    <ListRow title="Reviews" detail={journals.filter(j => j.data.kind === "review").length + " weekly reflections"}
      action="Open" press={() => open("reviews")} />
    <Action label="Cycle retrospective" secondary onPress={() => open("retro")} />
    {archived && <>
      <Action label="Export cycle" onPress={() => open("export")} />
      <Action secondary label="Copy to new cycle" onPress={() => open("copy")} />
    </>}
    <Outcomes data={data} />
    {data.weeks.map(w => <ListRow key={w.week} title={label(w.week)} detail={ratio(w)} press={() => open("score", w.week)} />)}
    <Action link label="Back to archive" onPress={() => open("archive")} />
  </>;
  if (page === "export") return <>
    <Heading>Export cycle</Heading>
    <Copy>This CSV contains private goals, weekly scores and planned activity values in plain text. Anyone with the file can read it. Store it securely. It cannot restore your vault.</Copy>
    {error && <Copy alert>Unable to download. Check browser permissions.</Copy>}
    <Action label="Download unencrypted CSV" onPress={() => { try { download(data); } catch { warn(true); } }} />
    <Action link label="Cancel" onPress={() => open("detail")} />
  </>;
  if (page === "copy") return <>
    <Heading>Copy to new cycle</Heading>
    <Copy>Copy selected habits with their latest schedules and linked goals. Dates reset. Logs, outcomes, reviews and commitments stay here.</Copy>
    <Field label="New cycle title" single value={title} change={rename} disabled={busy} />
    <Field label="Start date" single hint="YYYY-MM-DD" value={start} change={date} disabled={busy} />
    <Copy small>{c.timezone} · 84 days</Copy>
    {!!data.habits.length && <Choices label="Habits" options={data.habits.map(h => [h.habit_id, h.title])} value={selected}
      change={key => select(selected.includes(key) ? selected.filter(k => k !== key) : [...selected, key])} />}
    <Action label="Create draft" disabled={busy || !title.trim() || start < data.now} onPress={() => save({
      type: "cycle.copy", command_id: id(), entity_id: cycle.id,
      payload: {
        id: id(), identity: c.identity, mission: c.mission, color: c.color, start_date: start,
        timezone: c.timezone, title: title.trim(), habit_ids: selected
      }
    }, "archive")} />
    <Action link label="Cancel" disabled={busy} onPress={() => open("detail")} />
  </>;
  if (page === "end") return <>
    <Heading>End this cycle?</Heading>
    <Copy>{c.title} · {c.start_date} – {c.end_date}</Copy>
    <Copy>{data.now <= c.end_date ? "This ends the cycle early. " : ""}It will leave Home and Today and move to review. This cannot be undone. Your records stay on this device.</Copy>
    <Field label="Reason for ending" value={reason} change={explain} disabled={busy} />
    <Action disabled={busy || !reason.trim()} label="End cycle and review" onPress={() => save({
      type: "cycle.end", entity_id: cycle.id, command_id: id(), expected_revision: cycle.local_revision, payload: { reason }
    }, "retro")} />
    <Action link label="Keep cycle active" disabled={busy} onPress={() => open("reviews")} />
  </>;
  if (page === "close") return <>
    <View style={s.row}><Heading>What comes next?</Heading><Do pose="calm" size={72} /></View>
    <Info label="Carry forward" value={String(prior?.data.data.next_cycle || prior?.data.data.unfinished_work || "—")} />
    <Info label="Optional reset week" value={prior?.data.data.reset_week ? "Yes" : "No"} />
    <Copy small>Reset week is outside execution scoring. Archiving preserves all current records and makes this cycle read-only.</Copy>
    <Action secondary disabled={busy} label="Edit saved reflection" onPress={() => open("retro")} />
    {confirm ? <>
      <Field label="Archive reason" value={reason} change={explain} disabled={busy} />
      <Action label="Confirm archive" disabled={busy || !reason.trim()} onPress={() => save({
        type: "cycle.archive", command_id: id(), entity_id: cycle.id, expected_revision: cycle.local_revision, payload: { reason }
      }, "detail")} />
    </> : <Action label="Archive cycle" disabled={busy || !prior} onPress={() => check(true)} />}
    <Action link disabled={busy} label="Finish later" onPress={() => go("/more")} />
  </>;
  const fields = [["wins", "What made the difference?"], ["lessons", "Lessons"], ["unfinished_work", "Unfinished work"],
  ["next_cycle", "Carry forward"]] as const;
  return <>
    <View style={s.row}><View style={{ flex: 1 }}><Heading>Cycle retrospective</Heading></View><Do pose="reflect" size={72} /></View>
    <Result value={data.score} title="Cycle execution" />
    <Outcomes data={data} />
    {data.habits.filter(h => h.total).sort((a, b) => b.percent! - a.percent!).map(h =>
      <Info key={h.habit_id} label={h.title} value={ratio(h)} />)}
    <Action secondary label="Weekly scores and reviews" onPress={() => open("reviews")} />
    {fields.map(([key, text]) => archived ? <Info key={key} label={text} value={String(values[key] || "—")} /> :
      <Field key={key} label={text} value={String(values[key] ?? "")} change={v => edit({ ...values, [key]: v })} disabled={busy} />)}
    {archived ? <Info label="Reset week" value={values.reset_week ? "Yes" : "No"} /> :
      <Choices label="Optional reset week" value={values.reset_week ? "yes" : "no"} options={[["yes", "Yes"], ["no", "No"]]}
        change={v => edit({ ...values, reset_week: v === "yes" })} />}
    <Copy small>Reset week is outside execution scoring.</Copy>
    {prior && <Trail names={new Map([[prior.id, "Reflection history"]])} />}
    {prior && !archived && <Field label="Reason for change" value={reason} change={explain} disabled={busy} />}
    {!archived && <Action label="Save retrospective" disabled={busy || (!!prior && !reason.trim()) ||
      !fields.some(([k]) => String(values[k] ?? "").trim())} onPress={() => save({
        type: "journal.save", kind: "retrospective", command_id: id(), entity_id: prior?.id ?? id(),
        expected_revision: prior?.local_revision ?? 0, cycle_id: cycle.id, payload: { data: values, reason }
      }, "close")} />}
    {prior && !archived && <Action secondary label="Continue with saved reflection" disabled={busy} onPress={() => open("close")} />}
    <Action link label={archived ? "Back to cycle" : "Finish later"} disabled={busy} onPress={() => open(archived ? "detail" : "archive")} />
  </>;
}
