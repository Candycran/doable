import { useEffect, useRef, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { boundaries, localDate } from "../domain/calculations";
import { Entity, GoalInput } from "../domain/entities";
import { access } from "./access";
import { Action, Copy, Frame, Heading } from "./shared";
import { Do, Field, format, Info, s } from "./DailyControls";
import { CycleDetails } from "./CycleDetails";

type Session = ReturnType<typeof access>;
type State = Awaited<ReturnType<Session["setupState"]>>;
type Save = Parameters<Session["saveLocal"]>[1];
type Step = "welcome" | "vision" | "cycle" | "drafts" | "goals" | "add" | "review";
const id = () => crypto.randomUUID();
const longDate = (day: string) => format(day, { dateStyle: "long" });

function GoalForm({ cycle, busy, error, close, submit }: {
  cycle: Entity<"cycle">; busy: boolean; error: string; close: () => void; submit: (goal: GoalInput) => void;
}) {
  const [goal, set] = useState(() => ({
    id: id(), title: "", baseline: "", target: "", unit: "", target_date: cycle.data.end_date, motivation: ""
  }));
  const input = (key: keyof GoalInput, label: string, hint?: string) =>
    <Field single={key !== "motivation"} numeric={key === "baseline" || key === "target"} disabled={busy}
      label={label} hint={hint} value={goal[key]} change={v => set(g => ({ ...g, [key]: v }))} />;
  return <Frame lock={access().lock} busy={busy} error={error} footer={<>
    <Action label="Save goal" disabled={busy} onPress={() => submit(goal)} />
    <Action link label="Cancel" onPress={close} disabled={busy} />
  </>}>
    <Heading>Add a goal</Heading>
    {input("title", "Goal title")}
    {input("baseline", "Starting value")}
    {input("target", "Target value")}
    {input("unit", "Unit", "Optional")}
    {input("target_date", "Target date", "YYYY-MM-DD")}
    <Copy small>{longDate(cycle.data.start_date)} to {longDate(cycle.data.end_date)}</Copy>
    {input("motivation", "Motivation", "Optional")}
  </Frame>;
}

function message(e: unknown, step: Step) {
  switch ((e as { code?: string; })?.code) {
    case "STORAGE_FULL_NOT_SAVED": return "Storage is full. Nothing saved. Free space without clearing Doable data.";
    case "ACTIVE_CYCLE_LIMIT": return "A cycle is already active. Return to Home.";
    case "GOAL_REQUIRED": return "Add at least one goal before starting.";
    case "GOAL_LIMIT": return "A cycle can have up to five active goals.";
    case "INVALID_INPUT": return step === "add" ? "Enter a title, different starting and target values, and a valid date within this cycle." : "Check your text lengths and dates.";
    case "REVISION_CONFLICT": case "INVALID_STATE": case "ARCHIVED":
      return "The draft changed or is no longer available. Return to Home and reopen setup.";
    default: return "Save not confirmed. Check your local data before retrying.";
  }
}

export function Setup({ home }: { home: () => void; }) {
  const session = access();
  const { height } = useWindowDimensions();
  const { epoch, online, reason } = session.snapshot();
  const [state, set] = useState<State>();
  const [step, show] = useState<Step>("welcome");
  const [draftId, select] = useState<string>();
  const [vision, setVision] = useState<Entity<"vision">>();
  const [values, update] = useState({ vision: "", annual_direction: "", reason: "" });
  const [error, warn] = useState("");
  const [busy, working] = useState(false);
  const current = useRef(0);
  const writing = useRef(false);
  const draft = state?.drafts.find(c => c.id === draftId);
  const goals = state?.goals.filter(g => g.data.cycle_id === draftId) ?? [];
  const move = (next: Step) => { warn(""); show(next); };
  useEffect(() => {
    const token = ++current.current;
    // Only read vision pages for an owner who still needs to create a draft.
    void session.setupState(epoch, false).then(result =>
      result.active || result.drafts.length || current.current !== token ? result : session.setupState(epoch, true)
    ).then(result => {
      if (current.current !== token) return;
      if (result.active) { home(); return; }
      set(result);
      const first = result.drafts[0];
      if (result.drafts.length > 1) show("drafts");
      else if (first) { select(first.id); show("goals"); }
      else if (result.visions.length) {
        const latest = result.visions.sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]!;
        const { vision, annual_direction, reason } = latest.data;
        update({ vision, annual_direction, reason }); setVision(latest); show("vision");
      }
    }).catch(() => { if (current.current === token) warn("Could not load setup. Return to Home and retry."); });
    return () => { current.current++; };
  }, [session, epoch]);

  const save = async (command: Save, next: Step) => {
    if (writing.current) return;
    const token = current.current;
    writing.current = true; working(true); warn("");
    let saved = false;
    try {
      const result = await session.saveLocal(epoch, command);
      saved = true;
      if (token !== current.current) return;
      if (command.type === "cycle.start") { home(); return; }
      const editingVision = command.type.startsWith("vision.");
      const fresh = await session.setupState(epoch, editingVision);
      if (token !== current.current) return;
      if (fresh.active) { home(); return; }
      if (editingVision) {
        const row = fresh.visions.find(v => v.id === result.entity_id);
        if (!row) throw new Error();
        setVision(row);
      } else {
        const cycleId = command.type === "goal.create" ? command.cycle_id : result.entity_id;
        if (!fresh.drafts.some(c => c.id === cycleId)) throw new Error();
        select(cycleId);
      }
      set(fresh); move(next);
    } catch (e) {
      if (token !== current.current) return;
      if (saved) { set(undefined); warn("Saved on device. Reopen setup from Home to load the latest data."); }
      else warn(message(e, step));
    } finally {
      if (token === current.current) { writing.current = false; working(false); }
    }
  };
  const lock = session.lock;
  const later = <Action link label="Finish later" disabled={busy} onPress={home} />;
  if (!state) return <Frame lock={lock} error={error} footer={error && later}>
    {!error && <Copy>Opening local setup…</Copy>}
  </Frame>;
  if (step === "welcome") return <Frame lock={lock} footer={<>
    <Action label="Get started" onPress={() => move("vision")} />
    <Action secondary label="Skip introduction" onPress={() => move("cycle")} />
  </>}>
    <View style={{ paddingTop: height < 700 ? 0 : 18, gap: height < 700 ? 10 : 18, alignItems: "center" }}>
      <Text accessibilityRole="header" style={[s.title, { fontWeight: "500" }]}>Meet Do</Text>
      <Do pose="wave" size={height < 700 ? 170 : 252} />
      <View style={{ maxWidth: 300, gap: 12 }}>
        <Copy center>I’m Do, your companion for the next 12 weeks.</Copy>
        <Copy small center>Plan your week, record your habits and see how far you’ve come.</Copy>
      </View>
    </View>
  </Frame>;
  if (step === "vision") {
    const proceed = () => {
      if (!values.vision.trim()) return warn("Enter your longer-term vision.");
      if (vision && Object.entries(values).every(([k, v]) => vision.data[k as keyof typeof values] === v)) return move("cycle");
      void save(vision ? { command_id: id(), type: "vision.edit", entity_id: vision.id, expected_revision: vision.local_revision, payload: values } :
        { command_id: id(), type: "vision.create", entity_id: id(), payload: values }, "cycle");
    };
    const input = (key: keyof typeof values, label: string, hint = "Optional") =>
      <Field label={label} hint={hint} change={v => update(d => ({ ...d, [key]: v }))} value={values[key]} disabled={busy} />;
    return <Frame lock={lock} error={error} busy={busy} footer={<>
      <Action label="Create my cycle" disabled={busy} onPress={proceed} />{later}
    </>}>
      <View style={s.row}><View style={{ flex: 1 }}><Heading>What are you working toward?</Heading></View><Do pose="planner" size={76} /></View>
      {input("vision", "Longer-term vision", "What do you want to change?")}
      {input("annual_direction", "Annual direction")}
      {input("reason", "Why this matters")}
      <Copy small>{vision ? "Review your saved vision. Changes will not rewrite earlier cycles." : "You can edit this before saving the cycle draft."}</Copy>
    </Frame>;
  }
  if (step === "cycle") return <CycleDetails draft={draft} busy={busy} error={error}
    back={() => move(draft ? "goals" : "vision")} submit={input => {
      const { title, mission, identity, color } = input;
      void save(draft ? {
        type: "cycle.edit", entity_id: draft.id, expected_revision: draft.local_revision, command_id: id(),
        payload: { title, mission, identity, color }
      } :
        { type: "cycle.create", command_id: id(), payload: { ...input, vision_id: vision?.id ?? null } }, "goals");
    }} />;
  if (!draft) return <Frame lock={lock} footer={later}>
    <Heading>Resume a cycle draft</Heading>
    {state.drafts.map(c => <Action key={c.id} secondary label={c.data.title + " · " + longDate(c.data.start_date)}
      onPress={() => { select(c.id); move("goals"); }} />)}
  </Frame>;
  const cycle = draft.data;
  if (step === "add") return <GoalForm cycle={draft} busy={busy} error={error} close={() => move("goals")}
    submit={payload => void save({ type: "goal.create", command_id: id(), cycle_id: draft.id, payload }, "goals")} />;
  if (step === "review") {
    const dates = boundaries(cycle.start_date);
    const expired = cycle.end_date < localDate(new Date().toISOString(), cycle.timezone);
    return <Frame lock={lock} busy={busy} error={error} footer={<>
      <Action label="Start cycle" disabled={busy || expired || !goals.length} onPress={() => void save({
        type: "cycle.start", entity_id: draft.id, expected_revision: draft.local_revision, payload: {}, command_id: id()
      }, "review")} />
      <Action link label="Back" onPress={() => move("goals")} disabled={busy} />
    </>}>
      <Heading>Ready to begin</Heading>
      <Do pose={cycle.identity} size={210} />
      <View style={{ gap: 6 }}>
        <Heading>{cycle.title}</Heading>
        <Copy small>{longDate(cycle.start_date)} to {longDate(cycle.end_date)}</Copy>
      </View>
      <View>
        {!!cycle.mission && <Info label="Mission" value={cycle.mission} />}
        <Info label="Goals" value={goals.length + (goals.length === 1 ? " active goal" : " active goals")} />
        <Copy small>Week 1 runs from {format(cycle.start_date)} to {format(dates.week_end)}. Starting does not confirm weekly commitments.</Copy>
      </View>
      {expired && <Copy alert>This draft has passed its end date.</Copy>}
    </Frame>;
  }
  return <Frame lock={lock} error={error} footer={<>
    <Action label="Review cycle" disabled={!goals.length} onPress={() => move("review")} />{later}
  </>}>
    <Heading>Your cycle goals</Heading>
    <View>
      {goals.map(g => <Info key={g.id} label={g.data.title} value={g.data.baseline + " / " + g.data.target + " " + g.data.unit} />)}
      <Copy small>{goals.length} of 5 active goals</Copy>
    </View>
    {goals.length < 5 && <Action secondary label={goals.length ? "Add another goal" : "Add a goal"} onPress={() => move("add")} />}
    <Info label="Lead actions" value="You can link habits to each outcome when planning is available." />
    <Action link label="Edit cycle draft" onPress={() => move("cycle")} />
    <Copy small success>{reason ? "Saved on this device · sync paused" : online ? "Saved on this device" : "Offline · saved on this device"}</Copy>
  </Frame>;
}
