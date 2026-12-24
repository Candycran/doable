import { useState } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { add } from "../domain/calculations";
import { Action, Copy, Heading, HomeIntro, Icon, palette as c, type } from "./shared";
import { Day, Do, format, Item, Meter, percent, s, Tap, target } from "./DailyControls";

export type Journal = "morning" | "evening" | "note";
export type Editor = Journal | Item | "return";
type Props = { day: Day; edit: (editor: Editor) => void; };
export function Home({ day, edit, openToday }: Props & { openToday: () => void; }) {
  const { cycle, weekly, today, dayNumber, week } = day;
  const morning = today.journals.some(j => j.data.kind === "morning");
  const evening = today.journals.some(j => j.data.kind === "evening");
  const progress = 100 * dayNumber / 84;
  return <>
    <HomeIntro mascot={<Do pose="sit" size={144} event="idle" />} date={format(today.day, { weekday: "long" }) + ", " + format(today.day)} />
    <View style={s.panel}>
      <View style={s.row}><Copy small>Current cycle</Copy><Copy small>{cycle.data.identity}</Copy></View>
      <Text style={s.sub}>{cycle.data.title}</Text>
      <View style={s.row}><Copy small>Week {week} of 12</Copy><Copy small>Day {dayNumber} of 84 · {percent(progress)}</Copy></View>
      <Meter percent={progress} />
    </View>
    <View style={s.panel}>
      <Copy small>Weekly execution</Copy>
      <View style={[s.row, { flexWrap: "wrap" }]}>
        <Text style={[s.title, { fontSize: weekly.total ? 44 : 24, lineHeight: 50 }]}>{percent(weekly.percent)}</Text>
        <View style={{ alignItems: "flex-end" }}>
          <Copy small>{weekly.completed} of {weekly.total} committed</Copy>
          <Copy small>{weekly.provisional && weekly.total > 0 ? "Provisional · " : ""}Target {weekly.target}%</Copy>
        </View>
      </View>
      <Meter percent={weekly.percent} />
    </View>
    <View style={{ gap: 6 }}>
      <Action label={morning ? "Open Today" : "Morning check-in"} onPress={morning ? openToday : () => edit("morning")} />
      <Copy small center>{morning ? "Morning check-in saved on device." : today.dated.length || today.flexible.length
        ? "Your activities are ready for today." : "No activities planned for today."}</Copy>
    </View>
    <Action link label={evening ? "Edit evening reflection" : "Evening check-in"} onPress={() => edit("evening")} />
    {day.returning && <Action link label="Ready to begin again?" onPress={() => edit("return")} />}
  </>;
}

function Dates({ day, select }: { day: Day; select: (day: string) => void; }) {
  const { width } = useWindowDimensions();
  const { dates, today, week, now } = day;
  const shown = today.day;
  const offset = dates.indexOf(shown);
  return <>
    <View style={s.row}>
      <View style={{ flex: 1, gap: 8 }}>
        <Text accessibilityRole="header" style={s.title}>{shown === now ? "Today" : format(shown)}</Text>
        <Copy small>{shown === now ? format(shown) : format(shown, { weekday: "long" })} · Week {week} of 12</Copy>
      </View>
      <View style={{ flexDirection: "row" }}>
        {week > 1 && <Tap label="Previous week" press={() => select(add(shown, -7))}>
          <View style={{ alignItems: "center" }}><Icon name="back" color={c.deep} /></View>
        </Tap>}
        {week < 12 && <Tap label="Next week" press={() => select(add(shown, 7))}>
          <View style={{ alignItems: "center" }}><Icon name="next" color={c.deep} /></View>
        </Tap>}
      </View>
    </View>
    <ScrollView horizontal key={shown} showsHorizontalScrollIndicator={width < 376}
      contentOffset={{ x: Math.max(0, (offset - 2) * 49), y: 0 }} contentContainerStyle={{ gap: 5, flexGrow: 1, paddingVertical: 3 }}>
      {dates.map(date => {
        const active = date === shown;
        const label = format(date, { weekday: "long", month: "long", day: "numeric" });
        const color = active ? c.canvas : c.ink;
        return <Tap key={date} wide label={label} selected={active} press={() => select(date)}>
          <View style={{
            borderWidth: 1, borderRadius: 4, borderColor: active ? c.deep : c.line, minHeight: 50,
            alignItems: "center", justifyContent: "center", backgroundColor: active ? c.deep : c.canvas
          }}>
            <Text style={{ color, fontFamily: type.body, fontSize: 11 }}>{format(date, { weekday: "short" })}</Text>
            <Text style={[s.label, { color }]}>{Number(date.slice(-2))}</Text>
          </View>
        </Tap>;
      })}
    </ScrollView>
    {shown !== now && <Action link label="Return to today" onPress={() => select(now)} />}
  </>;
}

function ActivityRow({ item, day, edit, quick, record }: Props & { record: (item: Item) => void; item: Item; quick: (item: Item) => void; }) {
  const { data, log, state } = item;
  const complete = state === "completed";
  const binary = data.target_type === "binary";
  const title = data.slot ? data.title + " · Session " + data.slot : data.title;
  const future = day.today.day > day.now;
  const details = [binary ? "" : (log ? log.value + " / " : "") + target(item), state,
  log && data.slot ? format(log.local_date) : ""].filter(Boolean).join(" · ");
  const mark = <View style={{
    width: 22, height: 22, borderWidth: 1, borderRadius: 3, borderColor: complete ? c.deep : c.control,
    backgroundColor: complete ? c.deep : c.canvas, alignItems: "center", justifyContent: "center"
  }}>
    {complete && <Icon name="check" color={c.canvas} />}
  </View>;
  return <View style={[s.line, { flexDirection: "row", alignItems: "center", paddingVertical: 8 }]}>
    {binary && !log && !future && day.today.day === day.now ?
      <Tap label={"Complete " + title} press={() => quick(item)}>{mark}</Tap> :
      !future ? <Tap label={"Record " + title} press={() => record(item)}>{mark}</Tap> : <View style={{ width: 44 }}>{mark}</View>}
    <Tap wide label={title + ", " + details} press={() => edit(item)}>
      <Text style={s.label}>{title}</Text>
      <Copy small>{details}</Copy>
    </Tap>
  </View>;
}
export function Today({ day, select, edit, quick, event, habits, record }: Props & {
  record: (item: Item) => void;
  habits: (create: boolean) => void;
  select: (date: string) => void; quick: (item: Item) => void; event?: "habit" | "milestone";
}) {
  const { today, now } = day;
  const { dated, flexible, score, journals, unplanned } = today;
  const [expanded, toggle] = useState(false);
  const sessions = flexible.filter(item => item.state === "completed").length;
  const byGoal = new Map<string, Item[]>();
  for (const item of dated) {
    const group = byGoal.get(item.data.goal_id) ?? [];
    group.push(item);
    byGoal.set(item.data.goal_id, group);
  }
  const future = today.day > now;
  const rows = (items: Item[]) => items.map(item => <ActivityRow key={item.id} item={item} day={day} edit={edit} quick={quick} record={record} />);
  return <>
    <Dates day={day} select={select} />
    {dated.length || flexible.length ? <>
      <View style={[s.line, s.row, { paddingTop: 0 }]}>
        <View style={{ flex: 1, gap: 8 }}>
          <Copy small>Daily progress</Copy>
          <Text style={s.sub}>{score.total ? `${score.completed} of ${score.total} complete` : "Not scored"}</Text>
          <Meter percent={score.percent} />
        </View>
        <Do size={84} pose="sit" event={event} />
      </View>
      {!!dated.length && <View>
        <Heading>{today.day === now ? "Today’s habits" : "Planned habits"}</Heading>
        {Array.from(byGoal, ([id, items]) => <View key={id}>
          {byGoal.size > 1 && <Text style={[s.label, { marginTop: 12 }]}>{day.goals.get(id)}</Text>}
          {rows(items)}
        </View>)}
      </View>}
      {!!flexible.length && <View>
        <Tap label="Flexible weekly action" selected={expanded} press={() => toggle(!expanded)}>
          <View style={[s.row, { borderBottomWidth: 1, borderColor: c.line, paddingBottom: 10 }]}>
            <View style={{ flex: 1 }}><Text style={s.label}>Flexible weekly action</Text>
              <Copy small>{sessions} of {flexible.length} sessions</Copy></View>
            <Text style={s.link}>{expanded ? "Close" : "Open"}</Text>
          </View>
        </Tap>
        {expanded && rows(flexible)}
      </View>}
    </> : <View style={{ paddingVertical: 32, gap: 14 }}>
      <Do pose="encourage" size={144} />
      <Text style={[s.sub, { textAlign: "center" }]}>Make room for your first habit.</Text>
      <Copy small center>You have no activities planned for this day.</Copy>
      <Action secondary label="Add a habit" onPress={() => habits(true)} />
    </View>}
    <Action link label="Habit library" onPress={() => habits(false)} />
    {!!unplanned.length && <Copy small>{unplanned.length} extra activities outside your score.</Copy>}
    {future ? <Copy>Recording opens on this date.</Copy> : <View>
      <Heading>Check-ins</Heading>
      {(["morning", "evening", "note"] as const).map(kind => {
        const label = { morning: "Morning", evening: "Evening", note: "Daily note" }[kind];
        const saved = journals.some(j => j.data.kind === kind);
        return <Tap key={kind} label={(saved ? "Edit " : "Start ") + label} press={() => edit(kind)}>
          <View style={[s.row, s.line]}>
            <View style={{ flex: 1 }}><Text style={s.label}>{label}</Text><Copy small>{saved ? "Saved on device" : "Optional"}</Copy></View>
            <Text style={s.link}>{saved ? "Edit" : "Start"}</Text>
          </View>
        </Tap>;
      })}
    </View>}
  </>;
}
