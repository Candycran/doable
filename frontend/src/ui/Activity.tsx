import { useState } from "react";
import { Text, View } from "react-native";
import { access } from "./access";
import { Action, Copy, Frame, Heading } from "./shared";
import { EditorProps, Field, format, Info, Item, s, target, unit } from "./DailyControls";

export function Activity({ item, day, busy, error, close, save }: EditorProps & { item: Item; }) {
  const { data, log } = item;
  const binary = data.target_type === "binary";
  const [value, change] = useState(log?.value ?? "");
  const [note, annotate] = useState(log?.note ?? "");
  const [reason, explain] = useState("");
  const [skip, setSkip] = useState(log?.status === "skipped");
  const [invalid, warn] = useState("");
  const date = log?.local_date ?? day.today.day;
  const future = day.today.day > day.now;
  const reasonNeeded = !!log || skip || date < day.now;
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
    {!future && <Action label={log ? "Save correction" : "Save activity"} onPress={submit} disabled={busy} />}
    <Action link label="Back to Today" onPress={close} disabled={busy} />
  </>}>
    <Heading>{data.title}</Heading>
    <View>
      <Info label="Goal" value={day.goals.get(data.goal_id) ?? "Goal unavailable"} />
      <Info label="Target" value={target(item)} />
    </View>
    {future ? <Copy>Recording opens on {format(day.today.day)}.</Copy> : <>
      {(log || date < day.now) && <Copy small>{format(date)} · {item.state}</Copy>}
      {!skip && (binary ? <View style={s.row}>
        {["1", "0"].map(v => <View key={v} style={{ flex: 1 }}>
          <Action label={v === "1" ? "Completed" : "Not completed"} secondary={value !== v}
            onPress={() => change(v)} disabled={busy} />
        </View>)}
      </View> : <Field numeric label={"Actual " + data.target_type} value={value} change={change} disabled={busy} hint={unit(item)} />)}
      {log && item.state === "completed" && !skip && <Action link label="Undo completion" disabled={busy} onPress={() => change("0")} />}
      <Field label="Note" hint="Optional" value={note} change={annotate} disabled={busy} />
      <Copy small>{skip ? "Skipped activities stay in your commitments." : "Completion is calculated against the target."}</Copy>
      <Action link label={skip ? "Record a value" : "Skip this activity"} onPress={() => setSkip(!skip)} disabled={busy} />
      {reasonNeeded && <Field short label="Reason" value={reason} change={explain} disabled={busy} />}
    </>}
  </Frame>;
}
