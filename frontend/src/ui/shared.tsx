import { ReactNode, useEffect, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { access } from "./access";
import { icons } from "./icons";

export const palette = {
  canvas: "#F7F7F2", surface: "#EEF1EB", ink: "#152033", slate: "#1E293B", black: "#111111",
  red: "#E24A33", green: "#4CAF50", deep: "#2E7D32", yellow: "#FFF975", error: "#C53B28",
  line: "#CDD4C9", muted: "#475569", control: "#64748B"
} as const;
const c = palette;
const compactHeight = 735;
export const layout = {
  gap: 8, page: 22, caption: 280, hero: 300, radius: 4,
  // Reserve the primary action and field at compact keyboard heights.
  sit: (height: number) => height < 510 ? 64 : Math.min(230, height - 445),
  walk: (height: number) => Math.min(258, Math.max(112, height - (height < compactHeight ? 425 : 508)))
};
export const type = { heading: "Fredoka", body: "Plus Jakarta Sans" };
const styles = StyleSheet.create({
  frame: { alignSelf: "center", width: "100%", maxWidth: 520, backgroundColor: c.canvas },
  brand: { color: c.red, fontFamily: type.heading, fontSize: 28, fontWeight: "600", lineHeight: 32 },
  heading: { color: c.black, fontFamily: type.heading, fontWeight: "500", fontSize: 24, lineHeight: 30 },
  copy: { color: c.ink, fontFamily: type.body, fontSize: 15, lineHeight: 23 },
  small: { color: c.muted, fontSize: 12, lineHeight: 19 },
  control: { fontFamily: type.body, color: c.ink, fontWeight: "600", fontSize: 14, lineHeight: 21 },
  action: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, borderRadius: layout.radius, borderWidth: 1, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 },
  outline: { outlineColor: c.ink, outlineWidth: 2, outlineOffset: 2, outlineStyle: "solid" },
  line: { paddingVertical: 12, borderBottomColor: c.line, borderBottomWidth: 1, gap: 4 },
  field: { flexDirection: "row", alignItems: "center", borderColor: c.control, borderWidth: 1, borderRadius: layout.radius, minHeight: 48 },
  tab: { minHeight: 60, flex: 1, paddingVertical: 6, alignItems: "center", justifyContent: "center", gap: 4, borderTopWidth: 2 }
});

type SymbolName = keyof typeof icons;
export function Icon({ name, color }: { name: SymbolName; color: string; }) {
  const svg = icons[name].replace("currentColor", color);
  return <Image accessible={false} style={{ width: 22, height: 22 }} source={{ uri: "data:image/svg+xml," + encodeURIComponent(svg) }} />;
}
export function Copy({ children, small, center, alert, success }: {
  children: ReactNode; small?: boolean; center?: boolean; alert?: boolean; success?: boolean;
}) {
  return <Text accessibilityRole={alert ? "alert" : undefined} aria-live={alert ? "assertive" : success ? "polite" : undefined}
    style={[styles.copy, small && styles.small, center && { textAlign: "center" }, alert && { color: c.error }, success && { color: c.deep, fontWeight: "600" }]}>
    {children}
  </Text>;
}
export function Heading({ children, hero }: { children: ReactNode; hero?: boolean; }) {
  return <Text accessibilityRole="header" style={[styles.heading, hero && { fontSize: 34, lineHeight: 39, fontWeight: "600", textAlign: "center", maxWidth: layout.hero, alignSelf: "center" }]}>{children}</Text>;
}
export function HomeIntro({ date, mascot }: { date?: string; mascot?: ReactNode; }) {
  return <>
    <Text accessibilityRole="header" style={[styles.heading, { fontWeight: "600", fontSize: 32, lineHeight: 36, maxWidth: date ? 310 : undefined }]}>Good morning, {access().snapshot().preferences?.name ?? "Miracle"}.</Text>
    {date && <Copy small>{date}</Copy>}
    {mascot ?? <Image accessible={false} source={require("../../assets/mascots/sit.webp")} style={{ width: "100%", height: 144 }} resizeMode="contain" />}
  </>;
}
export function Card({ children }: { children: ReactNode; }) {
  return <View style={{ backgroundColor: c.surface, padding: 16, borderRadius: 6, gap: 8 }}>{children}</View>;
}
export function MenuItem({ label, detail, onPress }: { label: string; detail: string; onPress: () => void; }) {
  const [focus, set] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    onFocus={() => set(true)} onBlur={() => set(false)}
    style={[styles.line, { flexDirection: "row", alignItems: "center", gap: 10 }, focus && styles.outline]}>
    <View style={{ flex: 1, gap: 4 }}><Text style={styles.control}>{label}</Text><Copy small>{detail}</Copy></View>
    <Copy small success>Open</Copy>
  </Pressable>;
}
export function Row({ label, value, state }: { label: string; value: string; state?: "Ready" | "Pending"; }) {
  return <View style={[styles.line, { flexDirection: "row", alignItems: "center", gap: layout.gap }]}>
    <View style={{ flex: 1, gap: 4 }}><Text style={[styles.control, { fontSize: 15 }]}>{label}</Text><Copy small>{value}</Copy></View>
    {state && <Copy small success={state === "Ready"}>{state}</Copy>}
  </View>;
}
export function PendingCount({ count }: { count: number; }) {
  return <View style={styles.line}>
    <Copy small>Pending changes</Copy>
    <Text style={{ color: c.deep, fontFamily: type.heading, fontSize: 48, lineHeight: 56, fontWeight: "600" }}>{count}</Text>
    <Copy small>Changes saved on this phone awaiting sync</Copy>
  </View>;
}
export function Action({ label, onPress, secondary, link, icon, disabled }: {
  label: string; onPress: () => void; secondary?: boolean; link?: boolean; icon?: SymbolName; disabled?: boolean;
}) {
  const [focus, set] = useState(false);
  const color = disabled ? c.muted : link ? c.deep : secondary ? c.ink : "#FFFFFF";
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} accessibilityState={{ disabled: !!disabled }}
    onFocus={() => set(true)} onBlur={() => set(false)} onPress={onPress}
    style={({ pressed }) => [styles.action, {
      borderColor: link ? "transparent" : secondary || disabled ? c.control : c.deep,
      backgroundColor: disabled ? c.surface : pressed ? c.ink : link || secondary ? "transparent" : c.deep
    }, focus && styles.outline]}>
    {({ pressed }) => <>
      {icon && <Icon name={icon} color={pressed ? "#FFFFFF" : color} />}
      <Text style={[styles.control, { color: pressed ? "#FFFFFF" : color, textAlign: "center", flexShrink: 1 }]}>{label}</Text>
    </>}
  </Pressable>;
}
export function revealField(target: HTMLElement) {
  requestAnimationFrame(() => {
    if (!target.isConnected) return;
    const bounds = target.getBoundingClientRect();
    const viewport = target.closest('[data-testid="content"]')?.getBoundingClientRect();
    if (!viewport || bounds.top < viewport.top + 4 || bounds.bottom > viewport.bottom - 4)
      target.scrollIntoView({ block: "center" });
  });
}
export function Secret({ label, value, set, submit, disabled, placeholder }: {
  label: string; value: string; set: (v: string) => void; submit?: () => void; disabled: boolean; placeholder?: string;
}) {
  const [visible, reveal] = useState(false);
  const [focus, highlight] = useState(false);
  const toggle = (visible ? "Hide " : "Show ") + label.toLowerCase();
  return <View style={{ gap: 8 }}>
    <Text style={styles.control}>{label}</Text>
    <View style={[styles.field, focus && styles.outline]}>
      <TextInput accessibilityLabel={label} placeholder={placeholder} placeholderTextColor={c.muted} value={value}
        secureTextEntry={!visible} onChangeText={set} editable={!disabled} autoCapitalize="none" autoComplete="off"
        spellCheck={false} autoCorrect={false} onSubmitEditing={submit} onFocus={event => {
          highlight(true);
          const target = event.currentTarget as unknown as HTMLElement;
          revealField(target);
        }} onBlur={() => highlight(false)} style={[styles.copy, { flex: 1, minWidth: 0, minHeight: 46, padding: 10, fontSize: 16 }]} />
      <Pressable accessibilityRole="button" accessibilityLabel={toggle} disabled={disabled} onPress={() => reveal(!visible)}
        style={{ width: 46, minHeight: 46, alignItems: "center", justifyContent: "center" }}>
        <Icon name={visible ? "eye-off" : "eye"} color={c.ink} />
      </Pressable>
    </View>
  </View>;
}

export const tabs = ["Home", "Today", "Plan", "Insights", "More"] as const;
export type Tab = typeof tabs[number];
export function Tabs({ current, select }: { current: Tab; select: (tab: Tab) => void; }) {
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (!(event.target instanceof HTMLElement) || event.target.getAttribute("role") !== "tab") return;
      const move = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      if (!move) return;
      const index = tabs.findIndex(t => t === (event.target as HTMLElement).getAttribute("aria-label"));
      if (index < 0) return;
      event.preventDefault();
      const next = tabs[(index + move + tabs.length) % tabs.length]!;
      select(next);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[role="tab"][aria-label="' + next + '"]')?.focus());
    };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, [select]);
  return <View accessibilityRole="tablist" style={{ borderTopWidth: 1, borderColor: c.line, flexDirection: "row" }}>
    {tabs.map(tab => {
      const active = current === tab;
      const color = active ? c.deep : c.muted;
      return <Pressable key={tab} accessibilityRole="tab" accessibilityLabel={tab} aria-selected={active}
        onPress={() => select(tab)} style={[styles.tab, { borderTopColor: active ? c.deep : "transparent" }]}>
        <Icon name={tab.toLowerCase() as SymbolName} color={color} />
        <Text style={{ color, fontFamily: type.body, fontWeight: active ? "700" : "500", fontSize: 12 }}>{tab}</Text>
      </Pressable>;
    })}
  </View>;
}

export function Frame({ children, status, signin, footer, navigation, lock, busy, error, notice }: {
  children: ReactNode; status?: ReactNode; signin?: boolean; footer?: ReactNode; navigation?: ReactNode; lock?: () => void;
  busy?: boolean; error?: string; notice?: string;
}) {
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const [viewport, resize] = useState(height);
  useEffect(() => {
    const visual = window.visualViewport;
    const fit = () => {
      resize(visual && visual.scale === 1 ? visual.height : window.innerHeight);
      const field = document.activeElement;
      if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) revealField(field);
    };
    fit();
    visual?.addEventListener("resize", fit);
    return () => visual?.removeEventListener("resize", fit);
  }, [height]);
  const short = viewport < 510;
  const compact = viewport < compactHeight;
  const inline = viewport < 330 || (short && !footer);
  const actions = <View style={{ gap: 8 }}>
    {busy && <Text aria-live="polite" style={styles.control}>Working…</Text>}
    {!!error && <Copy alert>{error}</Copy>}
    {!!notice && <Copy success>{notice}</Copy>}
    {footer}
  </View>;
  return <View style={[styles.frame, {
    height: Math.min(height, viewport), paddingTop: insets.top, paddingBottom: insets.bottom,
    paddingLeft: insets.left, paddingRight: insets.right
  }]}>
    <View style={{
      flexDirection: "row", alignItems: "center", justifyContent: signin ? "center" : "space-between", paddingHorizontal: status && width < 360 ? 14 : 20, gap: status ? 10 : 0,
      paddingTop: signin && !compact ? 40 : 6, paddingBottom: 9
    }}>
      <Text style={[styles.brand, signin && { fontSize: compact ? 42 : 52, lineHeight: compact ? 48 : 58 }]}>Doable</Text>
      {status}
      {lock && <Action link icon="lock" label="Lock" onPress={lock} />}
    </View>
    <ScrollView testID="content" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: layout.page, paddingTop: compact ? 8 : signin ? 52 : 16, paddingBottom: 16, gap: compact ? 10 : 14 }}>
      {children}
      {inline && actions}
    </ScrollView>
    {!inline && !!(footer || busy || error || notice) && <View style={{ paddingHorizontal: layout.page, paddingTop: 8, paddingBottom: signin && !compact ? 26 : 12 }}>{actions}</View>}
    {navigation}
  </View>;
}
