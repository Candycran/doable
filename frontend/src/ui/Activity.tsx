import { useState } from "react";
import { Text, View } from "react-native";
import { completion } from "../domain/calculations";
import { access } from "./access";
import { Action, Copy, Frame, Heading, Tabs } from "./shared";
import { Day, Do, EditorProps, Field, format, Info, Item, s, target, unit } from "./DailyControls";

export function Activity({ item, day, busy, error, close, save, focused }: EditorProps & { item: Item; focused: boolean; }) {
  const { data, log } = item;
  const full = error.startsWith("Storage is full.");
  const [tips, show] = useState(false);
  const binary = data.target_type === "binary";
  const [value, change] = useState(log?.value ?? "");
  const [note, annotate] = useState(log?.note ?? "");
  const [reason, explain] = useState("");
  const [skip, setSkip] = useState(log?.status === "skipped");
  const [invalid, warn] = useState("");
  const date = log?.local_date ?? day.today.day;
  const future = day.today.day > day.now;
  const reasonNeeded = !!log || skip || date < day.now;
  let calculated = "Enter a value";
  if (skip) calculated = "Skipped";
  else if (value.trim()) {
    try { calculated = completion(value.trim(), data.target) === "completed" ? "Completed" : "Partial"; }
    catch { calculated = "Check the value"; }
  }
  const submit = () => {
    if (!skip && !value.trim()) return warn(binary ? "Choose whether you completed this habit." : "Enter an actual value.");
    if (reasonNeeded && !reason.trim()) return warn("Add a reason for this change.");
    warn("");
    const payload = {
      id: log?.id ?? crypto.randomUUID(), local_date: date, value: skip ? "0" : value.trim(),
      note, status: skip ? "skipped" as const : "recorded" as const, reason
    };
    const command_id = crypto.randomUUID();
    save(log ? { type: "activity.correct", command_id, entity_id: log.id, expected_revision: log.revision, payload }
      : { type: "activity.record", command_id, entity_id: item.id, payload });
  };
  return <Frame lock={access().lock} busy={busy} error={invalid || error} footer={<>
    {!future && <Action label={full ? "Retry" : log ? "Save correction" : "Save activity"} onPress={submit} disabled={busy} />}
    <Action link label="Back to Today" onPress={close} disabled={busy} />
  </>}>
    {full && <>
      <Heading>Save failed</Heading>
      <Copy>Your draft remains in this form. Previously saved records are available.</Copy>
      <Action secondary label="Manage storage" onPress={() => show(!tips)} />
      {tips && <Copy small>Free space on your device outside Doable, then retry. Clearing browser data could erase unsynced records. Leaving this form discards the draft.</Copy>}
    </>}
    <Heading>{focused ? "Record activity" : data.title}</Heading>
    {focused ? <Info label={data.title} value={"Planned target: " + target(item)} /> : <View>
      <Info label="Goal" value={day.goals.get(data.goal_id) ?? "Goal unavailable"} />
      <Info label="Target" value={target(item)} />
    </View>}
    {future ? <Copy>Recording opens on {format(day.today.day)}.</Copy> : <>
      {(log || date < day.now) && <Copy small>{format(date)} · {item.state}</Copy>}
      {!skip && (binary ? <View style={s.row}>
        {["1", "0"].map(v => <View key={v} style={{ flex: 1 }}>
          <Action label={v === "1" ? "Completed" : "Not completed"} secondary={value !== v}
            onPress={() => change(v)} disabled={busy} />
        </View>)}
      </View> : <Field numeric label={"Actual " + data.target_type} value={value} change={change} disabled={busy} hint={unit(item)} />)}
      {log && item.state === "completed" && !skip && <Action link label="Undo completion" disabled={busy} onPress={() => change("0")} />}
      {focused && <Info label="Calculated status" value={calculated} />}
      <Field label="Note" hint="Optional" value={note} change={annotate} disabled={busy} />
      <Copy small>{skip ? "Skipped activities stay in your commitments." : focused ? "Below-target values are recorded as Partial." : "Completion is calculated against the target."}</Copy>
      <Action link label={skip ? "Record a value" : "Skip this activity"} onPress={() => setSkip(!skip)} disabled={busy} />
      {reasonNeeded && <Field short label="Reason" value={reason} change={explain} disabled={busy} />}
    </>}
  </Frame>;
}

export function ActivitySaved({ day, item, correct, close, go, event }: {
  day: Day; item: Item; correct: () => void; close: () => void; go: (path: string) => void; event?: "habit" | "milestone";
}) {
  const session = access();
  const state = day.activitySync.get(item.log!.id);
  const status = state === "acknowledged" ? "Acknowledged" : !state ? "Check sync status" :
    ["conflict", "rejected", "blocked_dependency", "awaiting_declaration"].includes(state) ? "Needs review" : "Pending";
  const result = item.data.target_type === "binary" ? item.state : item.log!.value + " / " + target(item) + " · " + item.state;
  return <Frame lock={session.lock} status={<Copy small>Saved on device</Copy>}
    footer={<Action label="Return to Today" onPress={close} />}
    navigation={<Tabs current="Today" select={tab => tab === "Today" ? close() : go("/" + tab.toLowerCase())} />}>
    <Heading>Activity saved</Heading>
    <Do pose="encourage" size={186} event={event} />
    <View>
      <Info label={item.data.title} value={result} />
      <Info label="Local record" value="Saved on device" />
      <Info label="Sync" value={session.snapshot().reason ? "Sync paused" : status} />
    </View>
    <Action label="Undo / correct entry" secondary onPress={correct} />
  </Frame>;
}
