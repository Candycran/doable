import { useState } from "react";
import { access, Preferences } from "./access";
import { Field } from "./DailyControls";
import { Action, Copy, Heading, Row } from "./shared";

export function PreferencesForm({ close }: { close: () => void; }) {
  const session = access();
  const { preferences, busy, epoch } = session.snapshot();
  const [value, set] = useState<Preferences>(() => preferences ?? {
    name: "Miracle", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    morning: "", evening: "", reduce: false, idle: 5
  });
  const text = (key: "name" | "timezone" | "morning" | "evening", label: string, hint: string) =>
    <Field single disabled={busy} label={label} hint={hint} value={value[key]} change={v => set({ ...value, [key]: v })} />;
  return <>
    <Heading>Preferences</Heading>
    <Copy small>Saved in this encrypted vault. Existing cycles keep their time zones. Optional times appear in your check-ins without sending reminders.</Copy>
    {text("name", "Display name", "Up to 40 characters")}
    {text("timezone", "Time zone for new cycles", "Area/City")}
    {text("morning", "Morning check-in time", "HH:mm")}
    {text("evening", "Evening check-in time", "HH:mm")}
    <Row label="Execution target" value="85%" />
    <Action secondary disabled={busy} label={value.reduce ? "Motion · Always reduced" : "Motion · Follow device"}
      onPress={() => set({ ...value, reduce: !value.reduce })} />
    <Action secondary disabled={busy} label={"Auto-lock · " + value.idle + (value.idle === 1 ? " minute" : " minutes")}
      onPress={() => set({ ...value, idle: value.idle === 5 ? 1 : value.idle === 1 ? 3 : 5 })} />
    <Copy small>Tap to change. Doable always locks when hidden.</Copy>
    <Action disabled={busy} label="Save preferences" onPress={() => void session.savePreferences(epoch, {
      ...value, name: value.name.trim(), timezone: value.timezone.trim()
    })} />
    <Action disabled={busy} link label="Back to Settings" onPress={close} />
  </>;
}
