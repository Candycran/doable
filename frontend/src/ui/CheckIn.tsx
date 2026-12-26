import { useState } from "react";
import { Text, View } from "react-native";
import { access } from "./access";
import { Action, Copy, Frame, Heading, palette as c } from "./shared";
import { Day, Do, EditorProps, Field, format, Info, percent, s, Tap } from "./DailyControls";
import type { Journal } from "./DailyViews";
import type { JournalData } from "../domain/entities";

const moods = ["Low", "Tired", "Okay", "Good", "Great"];
const rest = ["Poor", "Fair", "Good"];

export function CheckIn({ day, kind, busy, error, close, save }: EditorProps & { kind: Journal; }) {
  const { today, now } = day;
  const prior = today.journals.find(j => j.data.kind === kind);
  const [data, set] = useState<JournalData["data"]>(prior?.data.data ?? {});
  const [reason, explain] = useState("");
  const [step, jump] = useState(1);
  const [more, expand] = useState(false);
  const morning = kind === "morning";
  const planned = access().snapshot().preferences?.[morning ? "morning" : "evening"];
  const next = morning && step < 3;
  const change = (key: string, value: string | number | null) => set(d => ({ ...d, [key]: value }));
  const field = (key: string, label: string, hint = "Optional") =>
    <Field label={label} disabled={busy} value={String(data[key] ?? "")} hint={hint} short={kind === "evening"}
      change={v => change(key, v)} />;
  const rating = (key: string, label: string, options?: string[]) => <View style={{ gap: 6 }}>
    {key !== "mood" || !morning ? <Text style={[s.label, { fontSize: 13 }]}>{label}</Text> : null}
    <View style={{ gap: options ? 8 : 4, flexDirection: options ? "column" : "row" }}>
      {(options ?? ["1", "2", "3", "4", "5"]).map((text, i) => {
        const value = key === "sleep_quality" ? 1 + i * 2 : 1 + i;
        const selected = value === data[key];
        return <Tap key={text} wide={!options} label={label + " " + text} selected={selected} disabled={busy}
          press={() => change(key, selected ? null : value)}>
          <View style={{
            borderWidth: 1, borderRadius: 4, minHeight: options ? 47 : 44, alignItems: "center",
            flexDirection: "row", justifyContent: options ? "flex-start" : "center", gap: 12, paddingHorizontal: options ? 14 : 0,
            borderColor: selected ? c.deep : options ? c.line : c.control, backgroundColor: selected ? c.surface : c.canvas
          }}>
            {options && <View style={{ width: 18, height: 18, borderRadius: 9, borderColor: selected ? c.deep : c.control, borderWidth: selected ? 5 : 1 }} />}
            <Text style={[s.label, { fontWeight: selected ? "700" : "400", color: selected && !options ? c.deep : c.ink }]}>{text}</Text>
          </View>
        </Tap>;
      })}
    </View>
    {key === "sleep_quality" && (data[key] === 2 || data[key] === 4) && <Copy small>Saved rating {data[key]} of 5</Copy>}
    {key === "energy" && <View style={s.row}><Copy small>Very low</Copy><Copy small>High</Copy></View>}
  </View>;
  const label = morning ? "Save check-in" : kind === "note" ? "Save note" : "Save reflection";
  const submit = () => save({
    type: "journal.save", command_id: crypto.randomUUID(), cycle_id: day.cycle.id, entity_id: prior?.id ?? crypto.randomUUID(),
    expected_revision: prior?.local_revision ?? 0, day: today.day, kind, payload: { data, reason: reason.trim() }
  });
  const empty = !Object.values(data).some(v => typeof v === "string" ? v.trim() : v);
  return <Frame key={step} lock={access().lock} busy={busy} error={error} footer={<>
    <Action label={next ? "Continue" : label} disabled={busy || (!next && empty)} onPress={next ? () => jump(step + 1) : submit} />
    <Action link label={step > 1 ? "Back" : "Cancel"} disabled={busy} onPress={step > 1 ? () => jump(step - 1) : close} />
  </>}>
    {planned && <Copy small>Preferred check-in time · {planned}</Copy>}
    {today.day !== now && <Copy small>{format(today.day, { dateStyle: "long" })}</Copy>}
    {morning ? <>
      <View style={s.row}><Copy small>Morning check-in</Copy><Copy small>{step} of 3</Copy></View>
      <View style={s.row}>{[1, 2, 3].map(i =>
        <View key={i} style={{ flex: 1, height: 4, borderRadius: 1, backgroundColor: step >= i ? c.deep : c.line }} />)}</View>
      {step === 1 ? <>
        <Do pose="calm" size={116} />
        <Text style={[s.title, { fontSize: 29, lineHeight: 33, textAlign: "center" }]}>How are you{"\n"}feeling today?</Text>
        {rating("mood", "Mood", moods)}
      </> : <>
        <View style={s.row}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={s.title}>{step === 2 ? "How is your energy?" : "What matters today?"}</Text>
            <Copy>{step === 2 ? "Take a moment to consider how rested you feel." : "Choose one intention and note anything that might get in your way."}</Copy>
          </View>
          <Do pose={step === 2 ? "sit" : "planner"} size={step === 2 ? 88 : 76} />
        </View>
        {step === 2 ? <>
          {rating("sleep_quality", "Sleep quality", rest)}
          {rating("energy", "Energy level")}
        </> : <>
          {field("intention", "Main intention", "Choose one intention")}
          {field("obstacle", "Possible obstacle (optional)", "Write a note")}
          {more || data.note ? field("note", "Morning note") : <Action link label="Add a note" onPress={() => expand(true)} />}
        </>}
      </>}
    </> : kind === "note" ? field("note", "Daily note", "Write a note") : <>
      <View style={s.row}>
        <View style={{ flex: 1, gap: 6 }}>
          <Heading>How was your day?</Heading>
          <Copy small>{today.score.completed} of {today.score.total} planned activities complete</Copy>
        </View>
        <Do pose="reflect" size={76} />
      </View>
      {field("went_well", "What went well?")}
      {field("blockers", "What got in the way?")}
      {rating("productivity", "Productivity")}
      {field("change_tomorrow", "What will change tomorrow?")}
      <Action link label={more ? "Hide extra details" : "Mood, energy and reflection"} onPress={() => expand(!more)} />
      {more && <>{rating("mood", "Mood", moods)}{rating("energy", "Energy level")}{field("reflection", "Reflection")}</>}
    </>}
    {!next && (prior || today.day < now) && <Field label="Reason" hint="Why are you making this change?" value={reason} change={explain} disabled={busy} short />}
  </Frame>;
}

export function Saved({ day, kind, openToday, finish }: { day: Day; kind: "morning" | "evening"; openToday: () => void; finish: () => void; }) {
  const morning = kind === "morning";
  const intention = day.today.journals.find(j => j.data.kind === kind)?.data.data.intention;
  const { total, completed } = day.today.score;
  return <Frame lock={access().lock} footer={morning ? <Action label="Open Today" onPress={openToday} /> : <>
    <Action label="Finish" onPress={finish} /><Action secondary label="Return to Today" onPress={openToday} />
  </>}>
    <Text style={[s.sub, { textAlign: "center", fontSize: 24 }]}>{morning ? "Check-in saved" : "Your day is recorded."}</Text>
    <Do pose={morning ? "celebrate" : "reflect"} size={208} event={morning ? "morning" : undefined} />
    {morning ? <>
      <Copy center success>Saved on this device.</Copy>
      <View>
        {!!intention && <Info label="Your intention" value={String(intention)} />}
        <Info label={day.today.day === day.now ? "Today’s commitments" : format(day.today.day)} value={total + " planned activities"} />
        <Info label="Weekly execution" value={percent(day.weekly.percent) + " · based on logs"} />
      </View>
    </> : <View>
      <Info label="Evening reflection" value="Saved on device" />
      <Info label="Activities" value={completed + " of " + total + " complete"} />
      <Copy small center>Unlogged activities remain editable.</Copy>
    </View>}
  </Frame>;
}
