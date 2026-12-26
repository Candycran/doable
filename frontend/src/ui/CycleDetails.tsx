import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { boundaries, localDate } from "../domain/calculations";
import { Color, CycleInput, Entity, Identity } from "../domain/entities";
import { validate } from "../domain/validation";
import { Action, Copy, Frame, Heading, palette as c } from "./shared";
import { Do, Field, format, Info, s, Tap } from "./DailyControls";
import { access } from "./access";

const identities: [Identity, string, string][] = [
  ["explorer", "Explorer", "New challenges and projects"],
  ["builder", "Builder", "Practice and creation"],
  ["athlete", "Athlete", "Physical wellbeing"],
  ["zen", "Zen", "Recovery and balance"],
  ["scholar", "Scholar", "Learning and planning"]
];
const markers: [Color, string][] = [[c.red, "Red"], [c.green, "Green"], [c.yellow, "Yellow"], [c.slate, "Slate"]];

export function CycleDetails({ draft, busy, error, back, submit }: {
  draft?: Entity<"cycle">; busy: boolean; error: string; back: () => void; submit: (input: CycleInput) => void;
}) {
  const previous = draft?.data;
  const [id] = useState(() => draft?.id ?? crypto.randomUUID());
  const [title, name] = useState(previous?.title ?? "");
  const [mission, describe] = useState(previous?.mission ?? "");
  const [timezone, zone] = useState(previous?.timezone ?? access().snapshot().preferences?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [start, date] = useState(() => previous?.start_date ?? localDate(new Date().toISOString(), timezone));
  const [color, mark] = useState<Color>(previous?.color ?? c.green);
  const [identity, choose] = useState<Identity | undefined>(previous?.identity);
  const [picking, pick] = useState(false);
  const [invalid, warn] = useState("");
  useEffect(() => { warn(""); }, [title, mission, start, timezone]);
  let end = "";
  try { if (start >= "1900-01-01" && start <= "2099-01-01") end = boundaries(start).end; } catch { /* Incomplete calendar input. */ }
  const values = { id, title: title.trim(), mission: mission.trim(), color, start_date: start, timezone: timezone.trim() };
  const next = () => {
    if (!values.title) return warn("Enter a cycle title.");
    if (!end) return warn("Use a real start date in YYYY-MM-DD format.");
    try {
      validate("NewCycle", { ...values, identity: identity ?? "explorer" });
      if (end < localDate(new Date().toISOString(), values.timezone)) return warn("Choose a cycle that has not already ended.");
    } catch { return warn("Check the title, mission, start date and time zone."); }
    warn(""); pick(true);
  };
  return <Frame key={String(picking)} lock={access().lock} busy={busy} error={invalid || (picking ? error : "")}
    footer={<>
      <Action label={picking ? "Continue" : "Choose identity"} disabled={busy || (picking && !identity)}
        onPress={picking ? () => identity && submit({ ...values, identity }) : next} />
      <Action link label="Back" disabled={busy} onPress={picking ? () => pick(false) : back} />
    </>}>
    {picking ? <>
      <Heading>Choose your cycle identity</Heading>
      <Copy small>One companion for this cycle.</Copy>
      <View>{identities.map(([key, label, detail]) => {
        const selected = key === identity;
        return <Tap key={key} selected={selected} label={label} disabled={busy} press={() => choose(key)}>
          <View style={[s.row, s.line, { gap: 12, paddingRight: 4, backgroundColor: selected ? c.surface : c.canvas }]}>
            <Do pose={key} size={58} />
            <View style={{ flex: 1 }}><Text style={s.label}>{label}</Text><Copy small>{detail}</Copy></View>
            <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: selected ? 5 : 1, borderColor: selected ? c.deep : c.control }} />
          </View>
        </Tap>;
      })}</View>
    </> : <>
      <Heading>{draft ? draft.data.status === "draft" ? "Edit cycle draft" : "Edit cycle" : "Create a cycle"}</Heading>
      <Field single label="Cycle title" value={title} change={name} />
      <Field label="Mission" value={mission} change={describe} hint="Optional" />
      {draft ? <Info label="Start date" value={format(start, { dateStyle: "long" }) + " · " + timezone} /> : <>
        <Field single label="Start date" value={start} change={date} hint="YYYY-MM-DD" />
        <Field single label="Time zone" value={timezone} change={zone} hint="Area/City" />
      </>}
      <Info label="End date" value={end ? format(end, { dateStyle: "long" }) + " · 84 days" : "Enter the start date first."} />
      <View style={{ gap: 4 }}>
        <Text style={s.label}>Colour marker</Text>
        <View style={{ flexDirection: "row", gap: 12 }}>
          {markers.map(([value, label]) => <Tap key={value} label={label} selected={value === color} press={() => mark(value)}>
            <View style={{
              width: 40, height: 40, borderWidth: 1, borderColor: c.control, backgroundColor: value,
              outlineStyle: "solid", outlineColor: c.ink, outlineWidth: color === value ? 2 : 0, outlineOffset: 3
            }} />
          </Tap>)}
        </View>
      </View>
      {!draft && <Copy small>Dates and time zone are fixed when you save the draft.</Copy>}
    </>}
  </Frame>;
}
