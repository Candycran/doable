import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { SYNC_STATE, SyncState } from "../domain/server-state";
import { Kit } from "../vault/format";
import { createBackup, LIMIT, readBackup, restoreBackup } from "../vault/portable";
import { Vault } from "../vault/vault";
import { access, matching } from "./access";
import { download } from "./Archive";
import { Action, Copy, Heading, Row, Secret } from "./shared";

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
  } finally { URL.revokeObjectURL(url); }
}

type Preview = { at: string; pending: number; count: number; };
type Step = "menu" | "create" | "download" | "import" | "verify" | "preview" | "confirm" | "csv";
type Transfer = { file?: Blob; source?: Kit; target?: Vault; kit?: Kit; owner?: string; };

export function Backup({ go, fresh = false }: { go: (path: string) => void; fresh?: boolean; }) {
  const session = access();
  const { epoch, stage } = session.snapshot();
  const initial = fresh ? "import" : "menu";
  const [step, show] = useState<Step>(initial);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [phrase, edit] = useState(""), [repeat, confirm] = useState("");
  const [preview, describe] = useState<Preview>();
  const ref = useRef<Transfer>({});
  const job = ref.current;
  function guard() {
    const current = session.snapshot();
    if (document.hidden || current.epoch !== epoch || current.stage !== stage || ref.current !== job) throw Error("Closed");
    if (!fresh) session.backupVault(epoch);
  }
  function dispose() {
    const previous = ref.current;
    ref.current = {};
    void previous.target?.close();
    previous.source = previous.kit = previous.target = previous.file = undefined;
  }
  function reset() {
    dispose(); wait(false); warn(""); edit(""); confirm(""); describe(undefined); show(initial);
  }
  useEffect(() => {
    const hide = () => { if (document.hidden) reset(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", reset);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", reset);
      dispose();
    };
  }, []);
  async function run(task: () => Promise<void>) {
    if (busy) return;
    wait(true); warn("");
    try { guard(); await task(); }
    catch {
      if (ref.current !== job) return;
      const failed = step;
      reset();
      warn(failed === "csv" ? "No cycle available or export failed." : failed === "preview" ?
        "Check both passphrases and local storage. Start the import again." :
        "Could not verify the file, kit, format, owner or storage. No existing vault was replaced. Retry with the original files.");
    } finally { if (ref.current === job) wait(false); }
  }
  function choose(archive: boolean) {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = archive ? ".doable,application/octet-stream" : ".json,application/json";
    picker.onchange = () => {
      const file = picker.files?.[0];
      picker.value = "";
      if (!file || ref.current !== job) return;
      void run(async () => {
        if (!file.size || file.size > (archive ? LIMIT : 8192)) throw Error("Size");
        if (archive) { job.file = file; show("verify"); return; }
        const kit: Kit = JSON.parse(await file.text());
        guard();
        if (step === "confirm") {
          await restoreBackup(job.target!, kit, job.file!, job.source!, guard, job.owner);
          guard();
          await job.target!.close();
          guard();
          session.lock();
          location.replace("/home");
          return;
        }
        if (!fresh) {
          const vault = session.backupVault(epoch);
          const state = await vault.read("control", SYNC_STATE) as SyncState;
          guard();
          if (!state?.owner_id) throw Error("Unavailable");
          job.owner = state.owner_id;
          if (step === "create") {
            const result = await createBackup(vault, kit);
            guard(); job.file = result.file;
          }
        }
        const checked = await readBackup(job.file!, kit, guard, job.owner);
        guard();
        describe({ at: new Date(checked.cut.at).toLocaleString(), pending: checked.pending, count: checked.rows.length });
        checked.rows.length = 0;
        if (step !== "create") job.source = kit;
        show(step === "create" ? "download" : "preview");
      });
    };
    picker.click();
  }
  async function prepare() {
    const value = matching(phrase, repeat);
    edit(""); confirm("");
    job.target = new Vault(crypto.randomUUID());
    const kit = await job.target.create(value, undefined, true);
    guard(); job.kit = kit; show("confirm");
  }
  return <>
    <Heading>Backup and restore</Heading>
    {error && <Copy alert>{error}</Copy>}
    {step === "menu" && <>
      <View>
        <Row label="Last backup" value="Import a file to verify its date" />
        <Row label="Pending changes" value="Included with conflicts in encrypted backups" />
      </View>
      <Action label="Create encrypted backup" onPress={() => { warn(""); show("create"); }} />
      <Action secondary label="Export activity CSV" onPress={() => show("csv")} />
      <Action secondary label="Import backup" onPress={() => show("import")} />
      <Copy small>Clearing browser storage can remove unsynced records.</Copy>
    </>}
    {step === "csv" && <>
      <Copy>This cycle report contains private goals, scores and activity in plain text. Anyone with the file can read it. It cannot restore Doable.</Copy>
      <Action label="Download unencrypted CSV" disabled={busy} onPress={() => void run(async () => {
        const { report } = await session.reflection(epoch);
        guard(); if (!report) throw Error("Unavailable");
        download(report);
      })} />
    </>}
    {step === "import" && <>
      <Copy>Select a Doable encrypted backup up to 64 MiB. Keep the original file and its recovery kit. Import checks the file before any restore.</Copy>
      <Action label="Choose encrypted file" disabled={busy} onPress={() => choose(true)} />
    </>}
    {(step === "create" || step === "verify") && <>
      <Copy>Choose the recovery kit for {step === "create" ? "this vault" : "the original backup"}. Keep it separate from the backup. Anyone with both can read the data. Google cannot replace this kit.</Copy>
      <Action label="Choose recovery kit" disabled={busy} onPress={() => choose(false)} />
    </>}
    {preview && <View>
      <Row label="Verified backup cut" value={preview.at} />
      <Row label="Encrypted entries" value={String(preview.count)} />
      <Row label="Unresolved changes" value={String(preview.pending)} />
    </View>}
    {step === "download" && <>
      <Copy>Later edits are excluded. Download the file and check the saved copy using Import backup. You can cancel after verification.</Copy>
      <Action label="Download encrypted backup" onPress={() => void run(async () => save(job.file!, "Doable.doable"))} />
    </>}
    {step === "preview" && <>
      <Copy>Restore creates a separate vault. Existing data stays on this device. The restored vault opens first. Sign in again to sync. Choose a new local passphrase of at least 16 characters.</Copy>
      <Secret label="New local passphrase" placeholder="Enter passphrase" value={phrase} set={edit} disabled={busy} />
      <Secret label="Confirm passphrase" placeholder="Repeat passphrase" value={repeat} set={confirm} disabled={busy} />
      <Action label="Prepare separate vault" disabled={busy} onPress={() => void run(prepare)} />
    </>}
    {step === "confirm" && <>
      <Copy>Save the new recovery kit separately. Select that saved kit to confirm and activate the restored vault. Keep the original files until you have checked your records.</Copy>
      <Action label="Save new recovery kit" disabled={busy} onPress={() => void run(async () =>
        save(new Blob([JSON.stringify(job.kit)], { type: "application/json" }), "Doable-restored-recovery.json"))} />
      <Action label="Confirm restore with new kit" disabled={busy} onPress={() => choose(false)} />
    </>}
    {busy && <Copy>Checking local data…</Copy>}
    {step !== "menu" && <Action link label="Cancel" disabled={busy} onPress={() => { reset(); if (fresh) go("/"); }} />}
  </>;
}
