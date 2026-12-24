import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { access } from "./access";
import { Action, Copy, Frame, Heading, Tabs } from "./shared";
import { ListRow, Save } from "./PlanControls";
import { failure } from "./Planning";
import { Insights, Open, Page } from "./Insights";
import { Reviews } from "./Reviews";
import { Archive } from "./Archive";

type Route = { page: Page; week?: number; cycle?: string; period?: number; };
type Reading = Awaited<ReturnType<ReturnType<typeof access>["reflection"]>>;
export function Reflection({ initial, go }: { initial: Page; go: (path: string) => void; }) {
  const session = access();
  const m = session.snapshot();
  const [route, navigate] = useState<Route>({ page: initial });
  const [reading, set] = useState<Reading>();
  // Never mount a destination editor against the previous route's snapshot.
  const change = (next: Route) => { set(undefined); navigate(next); };
  const [busy, work] = useState(false);
  const [error, warn] = useState("");
  const [notice, tell] = useState("");
  const writing = useRef(false);
  const alive = useRef(false);
  const { page, week, period } = route;
  const data = reading?.report;
  const selected = route.cycle ?? data?.cycle.id;
  const forms = ["form", "end", "retro", "close", "copy", "export"].includes(page);
  const section = ["archive", "detail"].includes(page) || data?.cycle.data.status === "archived" ? "More" : "Insights";
  const open: Open = (next, number, cycle, filter) => {
    if (writing.current) return;
    warn(""); tell("");
    change({
      page: next, week: number, cycle: cycle ?? selected,
      period: (next === "insights" || next === "patterns") ? filter ?? period : undefined
    });
  };
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const version = forms ? null : m.syncVersion;
  const range = page === "score" ? week : period;
  useEffect(() => {
    let live = true;
    set(undefined);
    void session.reflection(m.epoch, route.cycle, range || undefined).then(r => {
      if (live) set(r);
    }).catch(() => { if (live) warn("Could not open saved records."); });
    return () => { live = false; };
  }, [route, version, session, m.epoch, range]);
  const save = async (command: Save, next: Page) => {
    if (writing.current || !data) return;
    writing.current = true; work(true); warn(""); tell("");
    try {
      await session.saveLocal(m.epoch, command);
      if (!alive.current) return;
      tell(command.type === "cycle.copy" ? "Draft saved on this device." : "Saved on this device.");
      change({ page: next, cycle: data.cycle.id });
    } catch (e) { if (alive.current) warn(failure(e)); }
    finally { writing.current = false; if (alive.current) work(false); }
  };
  const status = m.reason ? "Sync paused" : m.busy ? "Syncing" : reading?.sync.attention ? "Review sync" :
    reading?.sync.count ? reading.sync.count + " pending sync" : m.online ? "Saved on device" : "Offline";
  const navigation = !forms && <Tabs current={section} select={tab => {
    if (tab === "Insights" && initial === "insights") { tell(""); warn(""); change({ page: "insights" }); }
    else go("/" + tab.toLowerCase());
  }} />;
  const cycles = reading?.cycles.filter(c => c.data.status === "archived" || c.data.status === "review") ?? [];
  const props = data && { data, page, busy, week: data.weeks[(week ?? 1) - 1]!, open, save, go };
  const unavailable = !data || (["end", "close", "retro", "copy", "export"].includes(page) &&
    (page === "end" ? data.cycle.data.status !== "active" : page === "close" ? data.cycle.data.status !== "review" :
      page === "retro" ? data.cycle.data.status === "active" : data.cycle.data.status !== "archived"));
  return <Frame key={page + week + period} lock={session.lock} busy={busy} error={error} notice={notice} navigation={navigation}
    status={reading && <Copy small>{status}</Copy>}>
    {!reading ? error ? <Action label="Retry" onPress={() => { warn(""); change({ ...route }); }} /> :
      <Copy>Reading saved records…</Copy> : page === "archive" ? <>
        <Heading>Archive</Heading>
        {!cycles.length && <Copy>No past cycles yet.</Copy>}
        <View>{cycles.map(c => <ListRow key={c.id} title={c.data.title}
          detail={c.data.start_date + " – " + c.data.end_date + (c.data.status === "review" ? " · In review" : "")}
          action="Open" press={() => open("detail", undefined, c.id)} />)}</View>
        <Copy small>Select a cycle to review its records.</Copy>
        {notice && <Action label="Go to Home" onPress={() => go("/home")} />}
      </> : unavailable || !props ? <>
        <Heading>No cycle available</Heading>
        <Action label="View archive" onPress={() => open("archive")} />
        <Action label="Go to Home" onPress={() => go("/home")} />
      </> : page === "insights" || page === "patterns" ?
      <Insights data={props.data} open={open} patterns={page === "patterns"} period={period} /> :
      ["reviews", "score", "history", "form"].includes(page) ? <Reviews {...props} /> : <Archive {...props} />}
  </Frame>;
}
