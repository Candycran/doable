import { Text, View } from "react-native";
import type { LocalQueries } from "../domain/queries";
import type { access } from "./access";
import { Copy, palette as c } from "./shared";
import { Tap, s } from "./DailyControls";

export type Plan = NonNullable<Awaited<ReturnType<LocalQueries["planning"]>>>;
export type Page = "plan" | "week" | "weekly" | "habits" | "habit" | "newHabit" | "schedule" | "rename" | "archiveHabit" |
  "goals" | "goal" | "newGoal" | "editGoal" | "archiveGoal" | "outcome" | "cycle" | "vision";
export type Route = { page: Page; habit?: string; goal?: string; week?: number; outcome?: string; };
export type Save = Parameters<ReturnType<typeof access>["saveLocal"]>[1];
export type Props = {
  plan: Plan; route: Route; open: (r: Route) => void; busy: boolean; error: string;
  save: (command: Save, next: Route) => void;
};
export const id = () => crypto.randomUUID();

export function ListRow({ title, detail, action, press }: { title: string; detail?: string; action?: string; press: () => void; }) {
  return <Tap label={title} press={press}>
    <View style={[s.row, s.line]}>
      <View style={{ flex: 1 }}><Text style={s.label}>{title}</Text>{!!detail && <Copy small>{detail}</Copy>}</View>
      {!!action && <Text style={[s.link, { maxWidth: "45%", textAlign: "right" }]}>{action}</Text>}
    </View>
  </Tap>;
}
export function Choices({ label, options, value, change }: {
  label: string; options: [string, string][]; value: string | string[]; change: (key: string) => void;
}) {
  return <View style={{ gap: 5 }}>
    <Text style={s.label}>{label}</Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
      {options.map(([key, text]) => {
        const selected = typeof value === "string" ? key === value : value.includes(key);
        return <View key={key} style={{ maxWidth: "100%" }}>
          <Tap label={label + " " + text} selected={selected} press={() => change(key)}>
            <View style={{
              borderWidth: 1, minHeight: 44, minWidth: 44, borderRadius: 4, justifyContent: "center",
              paddingHorizontal: 9, backgroundColor: selected ? c.deep : c.canvas, borderColor: selected ? c.deep : c.control
            }}>
              <Text style={[s.link, { textAlign: "center", color: selected ? c.canvas : c.ink }]}>{text}</Text>
            </View>
          </Tap>
        </View>;
      })}
    </View>
  </View>;
}
