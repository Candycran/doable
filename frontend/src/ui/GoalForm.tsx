import { useState } from "react";
import { View } from "react-native";
import { Entity, GoalInput } from "../domain/entities";
import { Action, Copy, Frame, Heading } from "./shared";
import { Do, Field, format, s } from "./DailyControls";
import { access } from "./access";

export function GoalForm({ cycle, busy, error, close, submit, existing, manage }: {
  existing?: Entity<"goal">; manage?: boolean;
  cycle: Entity<"cycle">; busy: boolean; error: string; close: () => void; submit: (goal: GoalInput, reason: string) => void;
}) {
  const [goal, set] = useState(() => ({
    id: existing?.id ?? crypto.randomUUID(), title: existing?.data.title ?? "", baseline: existing?.data.baseline ?? "", target: existing?.data.target ?? "",
    unit: existing?.data.unit ?? "", target_date: existing?.data.target_date ?? cycle.data.end_date, motivation: existing?.data.motivation ?? ""
  }));
  const [reason, explain] = useState("");
  const input = (key: keyof GoalInput, label: string, hint?: string) =>
    <Field single={key !== "motivation"} numeric={key === "baseline" || key === "target"} disabled={busy}
      label={label} hint={hint} value={goal[key]} change={v => set(g => ({ ...g, [key]: v }))} />;
  return <Frame lock={access().lock} busy={busy} error={error} footer={<>
    <Action label="Save goal" disabled={busy} onPress={() => submit(goal, reason)} />
    <Action link label="Cancel" onPress={close} disabled={busy} />
  </>}>
    {manage ? <View style={s.row}><Heading>{existing ? "Edit goal" : "Add goal"}</Heading><Do pose="planner" size={76} /></View> : <Heading>Add a goal</Heading>}
    {input("title", "Goal title")}
    {manage && input("motivation", "Why this matters", "Optional")}
    {input("baseline", "Starting value")}
    {manage ? <View style={s.row}>
      <View style={{ flex: 1 }}>{input("target", "Target value")}</View>
      <View style={{ flex: 1 }}>{input("unit", "Unit", "Optional")}</View>
    </View> : <>{input("target", "Target value")}{input("unit", "Unit", "Optional")}</>}
    {input("target_date", "Target date", "YYYY-MM-DD")}
    <Copy small>{format(cycle.data.start_date, { dateStyle: "long" })} to {format(cycle.data.end_date, { dateStyle: "long" })}</Copy>
    {manage ? <Copy small>Link lead actions after saving.</Copy> : input("motivation", "Motivation", "Optional")}
    {existing && <Field label="Reason" value={reason} change={explain} disabled={busy} />}
  </Frame>;
}
