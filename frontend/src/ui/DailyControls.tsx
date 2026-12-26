import { ReactNode, useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Copy, palette as c, revealField, type } from "./shared";
import type { LocalQueries } from "../domain/queries";
import { access } from "./access";

export type Reading = Awaited<ReturnType<LocalQueries["execution"]>>;
export type Day = NonNullable<Reading["data"]>;
export type Item = Day["today"]["dated"][number];
export type DailyCommand = Extract<Parameters<ReturnType<typeof access>["saveLocal"]>[1], { type: "activity.record" | "activity.correct" | "journal.save"; }>;
export type EditorProps = {
  day: Day; busy: boolean; error: string; close: () => void; save: (command: DailyCommand) => void;
};
export const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  line: { borderBottomWidth: 1, borderBottomColor: c.line, paddingVertical: 12, gap: 4 },
  panel: { borderColor: c.line, borderWidth: 1, borderRadius: 6, padding: 16, gap: 10 },
  title: { color: c.black, fontFamily: type.heading, fontSize: 32, lineHeight: 36, fontWeight: "600" },
  sub: { color: c.black, fontFamily: type.heading, fontSize: 22, lineHeight: 27, fontWeight: "500" },
  label: { color: c.black, fontSize: 15, lineHeight: 22, fontFamily: type.body, fontWeight: "600" },
  link: { color: c.deep, fontSize: 13, lineHeight: 20, fontFamily: type.body, fontWeight: "600" },
  field: { fontFamily: type.body, color: c.ink, fontSize: 15, lineHeight: 22, padding: 12, minHeight: 48, borderRadius: 4, borderWidth: 1, borderColor: c.control },
  focus: { outlineColor: c.ink, outlineWidth: 2, outlineOffset: 1, outlineStyle: "solid" }
});

export function Tap({ label, selected, disabled, press, children, wide }: {
  label: string; selected?: boolean; disabled?: boolean; press: () => void; children: ReactNode; wide?: boolean;
}) {
  const [focused, set] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} aria-pressed={selected} disabled={disabled}
    onFocus={() => set(true)} onBlur={() => set(false)} onPress={press}
    style={({ pressed }) => [{ minWidth: 44, minHeight: 44, justifyContent: "center", flex: wide ? 1 : undefined },
    pressed && { backgroundColor: c.surface }, focused && s.focus]}>{children}</Pressable>;
}
export function Field({ label, value, change, numeric, disabled, hint, short, single }: {
  label: string; value: string; change: (text: string) => void; numeric?: boolean; disabled?: boolean; hint?: string; short?: boolean; single?: boolean;
}) {
  const [focus, set] = useState(false);
  return <View style={{ gap: 6 }}>
    <Text style={[s.label, { fontSize: 13 }]}>{label}</Text>
    <TextInput accessibilityLabel={label} editable={!disabled} value={value} onChangeText={change}
      placeholder={hint} placeholderTextColor={c.muted} multiline={!numeric && !single} inputMode={numeric ? "decimal" : "text"}
      autoComplete="off" autoCorrect={false} spellCheck={false} autoCapitalize="none"
      onFocus={() => { set(true); revealField(document.activeElement as HTMLElement); }} onBlur={() => set(false)}
      style={[s.field, !numeric && !single && { minHeight: short ? 64 : 80, textAlignVertical: "top" }, focus && s.focus]} />
  </View>;
}
export function Info({ label, value }: { label: string; value: string; }) {
  return <View style={s.line}><Text style={s.label}>{label}</Text><Copy small>{value}</Copy></View>;
}
export function Meter({ percent }: { percent: number | null; }) {
  return <View accessible={false} style={{ height: 7, backgroundColor: "#D9E1D5", borderRadius: 2 }}>
    <View style={{ backgroundColor: c.green, height: 7, borderRadius: 2, width: `${percent ?? 0}%` }} />
  </View>;
}
const poses = {
  wave: require("../../assets/mascots/wave.webp"),
  explorer: require("../../assets/mascots/explorer.webp"), builder: require("../../assets/mascots/builder.webp"),
  athlete: require("../../assets/mascots/athlete.webp"), zen: require("../../assets/mascots/zen.webp"),
  scholar: require("../../assets/mascots/scholar.webp"),
  sit: require("../../assets/mascots/sit.webp"), encourage: require("../../assets/mascots/encourage.webp"),
  reflect: require("../../assets/mascots/reflect.webp"), calm: require("../../assets/mascots/calm.webp"),
  planner: require("../../assets/mascots/planner.webp"), celebrate: require("../../assets/mascots/celebrate.webp")
};
const events = {
  welcome: [require("../../assets/mascots/welcome.gif"), 1080],
  planning: [require("../../assets/mascots/planning.gif"), 1140],
  idle: [require("../../assets/mascots/idle.gif"), 1320],
  morning: [require("../../assets/mascots/check-in.gif"), 1080],
  habit: [require("../../assets/mascots/habit-success.gif"), 1020],
  recovery: [require("../../assets/mascots/recovery.gif"), 1320],
  milestone: [require("../../assets/mascots/milestone.gif"), 1080]
} as const;
export function Do({ pose, size, event }: { pose: keyof typeof poses; size: number; event?: keyof typeof events; }) {
  const [playing, play] = useState<keyof typeof events>();
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    play(undefined);
    if (!event || access().snapshot().preferences?.reduce || motion.matches || document.hidden) return;
    play(event);
    const stop = () => play(undefined);
    const timer = setTimeout(stop, events[event][1]);
    motion.addEventListener("change", stop);
    document.addEventListener("visibilitychange", stop);
    return () => {
      clearTimeout(timer);
      motion.removeEventListener("change", stop);
      document.removeEventListener("visibilitychange", stop);
    };
  }, [event]);
  const active = event && playing === event;
  return <Image accessible={false} testID={active ? "motion-" + event : "pose-" + pose}
    onError={active ? () => play(undefined) : undefined} source={active ? events[event][0] : poses[pose]}
    resizeMode="contain" style={{ width: size, height: size, maxWidth: "100%", alignSelf: "center" }} />;
}
export function format(day: string, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" }) {
  return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(new Date(day + "T00:00:00Z"));
}
export const percent = (value: number | null) => value === null ? "Not scored" : Math.round(value) + "%";
export const unit = (item: Item) => item.data.unit || (item.data.target_type === "duration" ? "minutes" : "");
export const target = (item: Item) => item.data.target_type === "binary" ? "Complete once" :
  [item.data.target, unit(item)].filter(Boolean).join(" ");
