import { useEffect, useRef, useState } from "react";
import { access } from "./access";
import { Action, Copy, Frame, Heading } from "./shared";
import { Field, Info } from "./DailyControls";
import { Choices, ListRow } from "./PlanControls";

type Items = Awaited<ReturnType<ReturnType<typeof access>["conflicts"]>>;
function describe(fields: Record<string, unknown>): string {
  const keys = ["title", "mission", "local_date", "value", "status", "note", "target", "unit", "reason",
    "vision", "annual_direction", "wins", "blockers", "lessons", "next_adjustments", "confidence",
    "intention", "reflection", "energy", "mood", "sleep", "unfinished_work", "next_cycle", "reset_week"];
  const values = { ...fields, ...fields.data as Record<string, unknown> };
  return keys.filter(key => ["number", "string", "boolean"].includes(typeof values[key]) && values[key] !== "")
    .map(key => key.replaceAll("_", " ") + " · " + String(values[key])).join("\n");
}

export function Conflicts({ close }: { close: () => void; }) {
  const session = access();
  const { epoch } = session.snapshot();
  const [items, set] = useState<Items>();
  const [index, select] = useState(0);
  const [choice, choose] = useState("");
  const [reason, explain] = useState("");
  const [error, warn] = useState("");
  const [notice, tell] = useState("");
  const [busy, work] = useState(false);
  const live = useRef(false);
  const writing = useRef(false);
  useEffect(() => {
    live.current = true;
    void session.conflicts(epoch).then(rows => { if (live.current) set(rows); })
      .catch(() => { if (live.current) warn("Could not open conflict evidence."); });
    return () => { live.current = false; };
  }, [session, epoch]);
  const item = items?.[index];
  const submit = async () => {
    if (!item || writing.current || !reason.trim() || (choice !== "keep_server" && choice !== "keep_local")) return;
    writing.current = true; work(true); warn("");
    try {
      await session.resolveEdit(epoch, item.id, item.revision, choice, reason.trim());
      if (!live.current) return;
      set(items?.map(i => i === item ? { ...i, prepared: true } : i));
      tell("Resolution saved on this device. Check sync for the server result.");
    } catch {
      if (live.current) warn("Resolution not confirmed. Reopen sync to check the latest versions.");
    } finally { writing.current = false; if (live.current) work(false); }
  };
  return <Frame lock={session.lock} busy={busy} error={error} notice={notice}>
    <Heading>Review conflicting edit</Heading>
    {item ? <>
      <Info label={item.kind.replace(".", " · ")} value={"Server revision " + item.revision} />
      <Info label="This device" value={describe(item.local) || "Structured change"} />
      <Info label="Server version" value={describe(item.server) || "Structured change"} />
      {item.prepared ? <Copy>Resolution already queued.</Copy> :
        !describe(item.local) || !describe(item.server) || !["activity.correct", "outcome.correct", "habit.edit", "vision.edit"].includes(item.kind) ?
          <Copy>This change needs a separate review. Both versions are preserved.</Copy> : <>
            <Choices label="Resolve" value={choice} change={choose} options={[["keep_local", "Keep local"], ["keep_server", "Keep server"]]} />
            <Field label="Reason" value={reason} change={explain} disabled={busy} />
            <Copy small>Both versions are retained. Dependent changes remain blocked for separate review.</Copy>
            <Action label="Confirm resolution" disabled={busy || !choice || !reason.trim()} onPress={() => void submit()} />
          </>}
      {items!.length > 1 && items!.map((other, i) => <ListRow key={other.id} title={"Conflict " + (i + 1)}
        detail={other.kind} press={() => { if (!busy) { choose(""); explain(""); warn(""); tell(""); select(i); } }} />)}
    </> : <Copy>{items ? "No comparable versions available. Unresolved records are retained." : "Reading conflict evidence…"}</Copy>}
    <Action link label="Back to sync" onPress={close} disabled={busy} />
  </Frame>;
}
