import { useEffect, useRef, useState } from "react";
import { access } from "./access";
import { Action, Copy, Frame, Heading, Tabs } from "./shared";
import { Tap } from "./DailyControls";
import { Page, Plan, Props, Route } from "./PlanControls";
import { Weeks } from "./Weeks";
import { Goals } from "./Goals";
import { Habits } from "./Habits";

export function failure(e: unknown) {
  switch ((e as { code?: string; })?.code) {
    case "STORAGE_FULL_NOT_SAVED": return "Storage is full. Nothing saved. Free space without clearing Doable data.";
    case "REVISION_CONFLICT": case "CONFIRMED_IMMUTABLE": case "SCHEDULE_ORDER": case "ARCHIVED":
      return "This plan changed. Close the form and reopen the plan before retrying.";
    case "GOAL_LIMIT": return "A cycle can have up to five active goals.";
    case "REASON_REQUIRED": case "LATE_DECLARATION_REQUIRED": return "Add a reason for this change.";
    case "PROSPECTIVE_REQUIRED": return "Choose a future date outside locked commitments.";
    case "DATE_OUTSIDE_CYCLE": case "DATE_OUTSIDE_WEEK": case "FUTURE_ACTIVITY":
      return "Check the date against today and the plan dates.";
    case "INVALID_INPUT": return "Check required fields, dates, values and any reason for the change.";
    default: return "Save not confirmed. Check your plan before retrying.";
  }
}

export function Planning({ initial, draft, go }: { initial: Page; draft?: string; go: (path: string) => void; }) {
  const session = access();
  const m = session.snapshot();
  const [route, setRoute] = useState<Route>({ page: initial });
  const [plan, set] = useState<Plan | null>();
  const [busy, work] = useState(false);
  const [error, warn] = useState("");
  const [notice, notify] = useState("");
  const [version, reload] = useState(0);
  const serial = useRef(0);
  const writing = useRef(false);
  const library = ["habits", "habit", "newHabit", "schedule", "rename", "archiveHabit"].includes(route.page);
  const forms = ["newHabit", "schedule", "rename", "archiveHabit", "newGoal", "editGoal", "archiveGoal", "outcome", "cycle", "vision"].includes(route.page);
  const open = (next: Route) => {
    if (writing.current) return;
    warn(""); notify("");
    if (next.week !== route.week || forms) { set(undefined); reload(v => v + 1); }
    setRoute(next);
  };
  useEffect(() => () => { serial.current++; }, []);
  useEffect(() => {
    if (writing.current || (plan && (forms || route.page === "weekly"))) return;
    const token = ++serial.current;
    void session.planning(m.epoch, draft, route.week).then(result => {
      if (token === serial.current) set(result);
    }).catch(() => { if (token === serial.current) { set(undefined); warn("Could not read the local plan."); } });
    return () => { if (token === serial.current) serial.current++; };
  }, [version, m.epoch, m.syncVersion, draft, session]);
  const save: Props["save"] = async (command, next) => {
    if (writing.current || !plan) return;
    const token = ++serial.current;
    writing.current = true; work(true); warn(""); notify("");
    let committed = false;
    try {
      await session.saveLocal(m.epoch, command, command.type === "week.confirm" ? plan.reviewedProposal : undefined);
      committed = true;
      if (serial.current !== token) return;
      const updated = await session.planning(m.epoch, draft, next.week);
      if (serial.current !== token) return;
      set(updated); setRoute(next); notify("Saved on this device.");
    } catch (e) {
      if (serial.current !== token) return;
      if (committed) { set(undefined); warn("Saved on device. Reload the local plan."); }
      else warn(failure(e));
    } finally {
      if (serial.current === token) { writing.current = false; work(false); }
    }
  };
  const lock = session.lock;
  const navigation = draft ? <Action label="Return to cycle goals" secondary disabled={busy} onPress={() => go("/setup/cycle")} /> :
    <Tabs current={library ? "Today" : "Plan"} select={tab => {
      if (initial === "plan" && tab === "Plan" && route.page !== "plan") open({ page: "plan" });
      else go("/" + tab.toLowerCase());
    }} />;
  if (!plan) return <Frame lock={lock} navigation={navigation} error={error}>
    {error ? <Action label="Reload plan" onPress={() => { warn(""); reload(v => v + 1); }} /> : plan === undefined ?
      <Copy>Opening local plan…</Copy> : <>
        <Heading>No active cycle</Heading>
        <Action label="Go to Home" onPress={() => go("/home")} />
      </>}
  </Frame>;
  const props = { plan, route, open, busy, error, save };
  const status = m.reason ? "Sync paused" : m.busy ? "Syncing" : plan.sync.attention ? "Review sync" :
    plan.sync.count ? plan.sync.count + " pending sync" : m.online ? "Saved on device" : "Offline";
  const body = ["plan", "weekly", "week", "cycle", "vision"].includes(route.page) ? <Weeks {...props} /> : library ? <Habits {...props} /> : <Goals {...props} />;
  if (forms) return body;
  const footer = route.page === "goals" && plan.goals.filter(g => g.data.active).length < 5 ?
    <Action label="Add goal" onPress={() => open({ page: "newGoal" })} /> :
    route.page === "habits" ? <Action label="Add habit" onPress={() => open({ page: "newHabit" })} /> : undefined;
  return <Frame footer={footer} key={route.page} lock={lock} navigation={navigation} busy={busy} error={error} notice={notice}
    status={draft ? <Copy small>Draft</Copy> : <Tap wide label="Sync status" press={() => go(m.reason ? "/reauthenticate" : "/settings/sync")}>
      <Copy small center>{status}</Copy></Tap>}>
    {body}
  </Frame>;
}
