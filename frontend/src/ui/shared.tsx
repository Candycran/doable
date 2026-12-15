import { ReactNode, useEffect, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { icons } from "./icons";

export const palette = {
  canvas: "#F7F7F2", surface: "#EEF1EB", ink: "#152033", slate: "#1E293B", black: "#111111",
  red: "#E24A33", green: "#4CAF50", deep: "#2E7D32", yellow: "#FFF975", error: "#C53B28",
  line: "#CDD4C9", muted: "#475569", control: "#64748B"
};
const c = palette;
export const type = { heading: "Fredoka", body: "Plus Jakarta Sans" };
const styles = StyleSheet.create({
  frame: { alignSelf: "center", width: "100%", maxWidth: 520, backgroundColor: c.canvas },
  brand: { color: c.red, fontFamily: type.heading, fontSize: 34, fontWeight: "600", lineHeight: 39 },
  heading: { color: c.black, fontFamily: type.heading, fontWeight: "600", fontSize: 27, lineHeight: 32 },
  copy: { color: c.ink, fontFamily: type.body, fontSize: 16, lineHeight: 24 },
  small: { color: c.muted, fontSize: 13, lineHeight: 20 },
  control: { fontFamily: type.body, color: c.ink, fontWeight: "600", fontSize: 14, lineHeight: 21 },
  action: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 4, borderWidth: 1, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 },
  outline: { outlineColor: c.ink, outlineWidth: 2, outlineOffset: 2, outlineStyle: "solid" },
  line: { paddingVertical: 14, borderBottomColor: c.line, borderBottomWidth: 1, gap: 4 },
  field: { flexDirection: "row", alignItems: "center", borderColor: c.control, borderWidth: 1, borderRadius: 4, minHeight: 48 },
  tab: { minHeight: 60, flex: 1, paddingVertical: 6, alignItems: "center", justifyContent: "center", gap: 4, borderTopWidth: 3 }
});

type SymbolName = keyof typeof icons;
function Icon({ name, color }: { name: SymbolName; color: string; }) {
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
  return <Text accessibilityRole="header" style={[styles.heading, hero && { fontSize: 36, lineHeight: 42, textAlign: "center" }]}>{children}</Text>;
}
export function Card({ children }: { children: ReactNode; }) {
  return <View style={{ backgroundColor: c.surface, padding: 16, borderRadius: 6, gap: 8 }}>{children}</View>;
}
export function Row({ label, value }: { label: string; value: string; }) {
  return <View style={styles.line}><Text style={styles.control}>{label}</Text><Copy small>{value}</Copy></View>;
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
          requestAnimationFrame(() => target.scrollIntoView?.({ block: "nearest" }));
        }} onBlur={() => highlight(false)} style={[styles.copy, { flex: 1, minWidth: 0, padding: 10 }]} />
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

export function Frame({ children, signin, footer, navigation, lock, busy, error, notice }: {
  children: ReactNode; signin?: boolean; footer?: ReactNode; navigation?: ReactNode; lock?: () => void;
  busy?: boolean; error?: string; notice?: string;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [viewport, resize] = useState(height);
  useEffect(() => {
    const visual = window.visualViewport;
    const fit = () => {
      resize(visual && visual.scale === 1 ? visual.height : window.innerHeight);
      const field = document.activeElement;
      if (field instanceof HTMLInputElement) requestAnimationFrame(() => field.scrollIntoView({ block: "nearest" }));
    };
    fit();
    visual?.addEventListener("resize", fit);
    return () => visual?.removeEventListener("resize", fit);
  }, [height]);
  const short = viewport < 510;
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
      flexDirection: "row", alignItems: "center", justifyContent: signin ? "center" : "space-between", paddingHorizontal: 20,
      paddingTop: signin && !short ? 28 : 8, paddingBottom: 12
    }}>
      <Text style={[styles.brand, signin && { fontSize: 55, lineHeight: 62 }]}>Doable</Text>
      {lock && <Action link icon="lock" label="Lock" onPress={lock} />}
    </View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: signin ? 44 : 12, paddingBottom: 20, gap: 16 }}>
      {children}
      {short && actions}
    </ScrollView>
    {!short && !!(footer || busy || error || notice) && <View style={{ paddingHorizontal: 20, paddingVertical: 12 }}>{actions}</View>}
    {navigation}
  </View>;
}
