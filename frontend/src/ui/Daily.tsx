import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { localDate } from "../domain/calculations";
import { access } from "./access";
import { Action, Copy, Frame, Heading, HomeIntro, Tabs } from "./shared";
import { DailyCommand, Do, EditorProps, format, Reading, s, Tap } from "./DailyControls";
import { Editor, Home, Journal, Today } from "./DailyViews";
import { CheckIn, Saved } from "./CheckIn";
import { Activity, ActivitySaved } from "./Activity";

function failure(error: unknown) {
  switch ((error as { code?: string; })?.code) {
    case "STORAGE_FULL_NOT_SAVED": return "Storage is full. Nothing saved. Free space without clearing Doable data.";
    case "INVALID_INPUT": return "Check the values and text lengths. Nothing saved.";
    case "REASON_REQUIRED": return "Add a reason for this change.";
    case "FUTURE_ACTIVITY": return "You can’t record a future activity.";
    case "DATE_OUTSIDE_SCHEDULE": return "Choose a day within this habit’s schedule.";
    case "ARCHIVED": return "This record is archived and cannot be changed.";
    case "DUPLICATE_ALLOCATION": case "REVISION_CONFLICT": case "NATURAL_KEY_CONFLICT":
      return "This entry changed elsewhere. Go back and reopen it before editing.";
    default: return "Save not confirmed. Check the entry and device storage before retrying.";
  }
}

export function Daily({ home, go }: { home: boolean; go: (path: string) => void; }) {
  const session = access();
  const m = session.snapshot();
  const [reading, setReading] = useState<Reading>();
  const [editor, setEditor] = useState<Editor>();
  const [focused, focus] = useState<string>();
  const [saved, setSaved] = useState<Journal | "activity">();
  const [event, setEvent] = useState<"habit" | "milestone">();
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const [error, setError] = useState("");
  const [day, select] = useState<string>();
  const [revision, refresh] = useState(0);
  const token = useRef(0);
  const data = reading?.data;
  const success = saved === "morning" || saved === "evening";
  const edit = (next?: Editor, record?: string) => {
    if (writing.current) return;
    token.current++;
    focus(record); setEditor(next); setError(""); setSaved(undefined); setEvent(undefined);
    if (!next) refresh(r => r + 1);
  };
  useEffect(() => () => { token.current++; }, []);
  useEffect(() => {
    if (editor || success || writing.current) return;
    const id = ++token.current;
    const read = async () => {
      try {
        const result = await session.execution(m.epoch, day);
        if (id === token.current) { setReading(result); setError(""); }
      } catch {
        if (id === token.current) { setReading(undefined); setError("Could not load local data. Unlock or retry."); }
      }
    };
    void read();
    return () => { if (token.current === id) token.current++; };
  }, [day, m.epoch, m.syncVersion, revision, session]);
  useEffect(() => {
    const zone = data?.cycle.data.timezone ?? reading?.outside?.timezone;
    const now = data?.now ?? reading?.outside?.now;
    if (!zone || !now || editor || success) return;
    const timer = setInterval(() => {
      if (!writing.current && localDate(new Date().toISOString(), zone) !== now) {
        setSaved(undefined); select(undefined); refresh(r => r + 1);
      }
    }, 60000);
    return () => clearInterval(timer);
  }, [data, reading, editor, success]);

  const submit = async (command: DailyCommand) => {
    if (!data || writing.current) return;
    const id = ++token.current;
    writing.current = true; setBusy(true); setError(""); setSaved(undefined); setEvent(undefined);
    let committed = false;
    try {
      await session.saveLocal(m.epoch, command);
      committed = true;
      if (token.current !== id) return;
      const next = await session.execution(m.epoch, data.today.day);
      if (token.current !== id) return;
      setReading(next); setEditor(undefined);
      if (command.type === "journal.save") setSaved(command.kind as Journal);
      else {
        setSaved("activity");
        const current = next.data;
        if (current && current.weekly.completed > data.weekly.completed) {
          const crossed = (data.weekly.percent ?? 0) < data.weekly.target &&
            (current.weekly.percent ?? 0) >= current.weekly.target;
          setEvent(crossed ? "milestone" : "habit");
        }
      }
    } catch (e) {
      if (token.current !== id) return;
      if (committed) {
        setReading(undefined); setEditor(undefined);
        setError("Saved on device. Reload local data before editing again.");
      } else setError(failure(e));
    } finally {
      if (token.current === id) { writing.current = false; setBusy(false); }
    }
  };
  const openToday = () => { if (home || day) go("/today"); edit(); select(undefined); };
  const form: EditorProps | undefined = data && { day: data, busy, error, close: () => edit(), save: command => void submit(command) } || undefined;
  if (form && editor && typeof editor === "object") return <Activity {...form} item={editor} focused={!!focused} />;
  if (data && focused && saved === "activity") {
    const item = [...data.today.dated, ...data.today.flexible].find(o => o.id === focused);
    if (item?.log) return <ActivitySaved day={data} item={item} correct={() => edit(item, item.id)}
      close={() => edit()} go={go} event={event} />;
  }
  if (form && typeof editor === "string" && editor !== "return") return <CheckIn {...form} kind={editor} />;
  if (data && success) return <Saved day={data} kind={saved} openToday={openToday} finish={() => home ? edit() : go("/home")} />;
  if (data && editor === "return") return <Frame lock={session.lock} footer={<Action label="Open Today" onPress={openToday} />}>
    <View style={{ paddingTop: 80, gap: 16 }}>
      <Do pose="encourage" size={180} event="recovery" />
      <Text style={[s.title, { textAlign: "center" }]}>Ready to begin again?</Text>
      <Copy center>Your previous progress is still here. Start with one planned action today.</Copy>
    </View>
  </Frame>;
  const sync = reading?.sync;
  const status = m.reason ? "Sync paused" : m.busy ? "Syncing" : sync?.attention ? "Review sync" :
    !m.online && home ? "Offline" : sync?.count ? sync.count + " pending sync" : !m.online ? "Offline" : m.bound ? "On device" : "Local only";
  const syncPath = m.reason ? "/reauthenticate" : "/settings/sync";
  return <Frame lock={session.lock} busy={busy} error={error || m.error}
    notice={saved === "activity" ? "Activity saved on device." : saved === "note" ? "Note saved on device." : undefined}
    status={<Tap label="Sync status" wide press={() => go(syncPath)}><Copy small center>{status}</Copy></Tap>}
    navigation={<Tabs current={home ? "Home" : "Today"} select={t => go("/" + t.toLowerCase())} />}>
    {!reading ? error ? <Action label="Reload local data" onPress={() => refresh(r => r + 1)} /> : <Copy>Opening local data…</Copy> :
      !data ? <>
        {home ? <HomeIntro /> : <Heading>Today</Heading>}
        {reading.outside ? <>
          <Heading>{reading.outside.title}</Heading>
          <Copy>{reading.outside.now < reading.outside.start_date ? "Starts " + format(reading.outside.start_date, { dateStyle: "long" })
            : "Ended " + format(reading.outside.end_date, { dateStyle: "long" })}</Copy>
        </> : <>
          <Heading>No active cycle for today</Heading>
          <Copy>Activities and check-ins will appear here when a cycle covers today.</Copy>
          {m.data && m.bound && <Action label={reading.draft ? "Resume cycle setup" : "Set up my cycle"} onPress={() => go("/setup/cycle")} />}
        </>}
        <Action label="Sync and storage" icon="sync" secondary onPress={() => go("/settings/sync")} />
      </> : home ? <Home day={data} edit={edit} openToday={openToday} /> :
        <Today day={data} record={item => edit(item, item.id)} habits={create => go(create ? "/habits/new" : "/habits")} event={event} edit={edit} select={date => {
          if (writing.current || date === data.today.day) return;
          setReading(undefined); select(date); setError(""); setSaved(undefined); setEvent(undefined);
        }} quick={item => void submit({
          type: "activity.record", command_id: crypto.randomUUID(), entity_id: item.id,
          payload: { id: crypto.randomUUID(), local_date: data.today.day, value: "1" }
        })} />}
    {m.reason && <Action label="Review paused sync" onPress={() => go(syncPath)} />}
  </Frame>;
}
