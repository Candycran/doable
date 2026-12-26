import { LocalDomain } from "../domain/commands";
import { Command } from "../domain/entities";
import { LocalQueries } from "../domain/queries";
import Dexie from "dexie";
import { Pending, SYNC_CREDENTIALS } from "../domain/contracts";
import { SYNC_STATE } from "../domain/server-state";
import { VaultDB } from "../vault/database";
import { Restore, RESTORE } from "../sync/storage";
import { SyncCoordinator } from "../sync/coordinator";
import { Credentials, sessionCsrf, TransportError } from "../sync/transport";
import { Kit, normalizePassphrase, VaultError } from "../vault/format";
import { capabilities, Vault } from "../vault/vault";

type Stage = "loading" | "unsupported" | "signin" | "setup" | "locked" | "kit" | "ready" | "open";
type Summary = { pending: number; conflicts: number; rejected: number; };
const SETTINGS = "1f66827d-9ca8-40e0-8b6b-e6cd97b2ca28";
export type Preferences = {
  name: string; timezone: string; morning: string; evening: string; reduce: boolean; idle: 1 | 3 | 5;
};
function validateSettings(value: Preferences) {
  new Intl.DateTimeFormat("en", { timeZone: value.timezone });
  if (!value.name.trim() || value.name.length > 40 || !value.timezone.trim() || typeof value.reduce !== "boolean" ||
    ![1, 3, 5].includes(value.idle) || ![value.morning, value.evening].every(t => !t || /^([01]\d|2[0-3]):[0-5]\d$/.test(t)))
    throw Error("Invalid settings");
}
type Model = {
  preferences?: Preferences; settingsRevision?: number;
  stage: Stage; epoch: number; syncVersion: number; online: boolean; busy: boolean; error: string;
  bound: boolean; data: boolean; hasKit: boolean; reason: string; notice: string;
  restoring?: boolean; alternatives?: boolean; summary?: Summary; persistent?: boolean;
};
const fresh = (stage: Stage, epoch: number): Model => ({
  stage, epoch, syncVersion: 0, online: navigator.onLine, busy: false, error: "", notice: "",
  bound: false, data: false, hasKit: false, reason: ""
});
const invalidKit = "Choose the matching Doable recovery kit. Your records have not been changed.";
const paused = "Your session expired or needs to be linked again.";
const revoked = "This device is no longer authorised. It may have been revoked. Your local records remain here.";
const prefix = "doable-vault-";
export async function localVaults() {
  const names = (await Dexie.getDatabaseNames()).filter(name => name.startsWith(prefix));
  const usable: { id: string; activated: number; }[] = [];
  for (const name of names) {
    const id = name.slice(prefix.length);
    const db = new VaultDB(id);
    try {
      const marker = (await db.meta.get("restore"))?.value;
      if (marker !== "incomplete" && await db.meta.get("header"))
        usable.push({ id, activated: typeof marker === "number" ? marker : 0 });
    } finally { db.close(); }
  }
  return usable.sort((a, b) => b.activated - a.activated);
}
async function locate() { return (await localVaults())[0]?.id; }
function explain(e: unknown) {
  if (e instanceof VaultError) {
    switch (e.code) {
      case "THROTTLED": return "Too many attempts. Wait a few minutes before trying again.";
      case "WEAK_PASSPHRASE": return "Use at least 16 characters, within 256 bytes. Avoid numbers alone or one repeated character.";
      case "WRONG_SECRET_OR_CORRUPT": return "Check the passphrase or recovery kit. No records were removed.";
      case "VAULT_EXISTS": return "Access was set up in another tab. Reload to unlock.";
    }
  }
  if (e instanceof TransportError && e.status === 429) return "Too many requests. Please wait before trying again.";
  return "Could not finish. Check this browser’s storage and connection, then retry. Keep your existing data.";
}
export function matching(value: string, repeat: string) {
  const secret = normalizePassphrase(value);
  if (secret !== repeat.normalize("NFC")) throw new Error("mismatch");
  return secret;
}

// One session per running web app. No route, storage entry or snapshot holds a secret.
class Access {
  private model = fresh("loading", 0);
  private vault?: Vault;
  private kit?: Kit;
  private coordinator?: SyncCoordinator;
  private listeners = new Set<() => void>();
  private installed = false;
  private created = false;
  private generation = 0;
  private active?: AbortController;
  private file?: HTMLInputElement;
  private blob?: string;

  snapshot = () => this.model;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private update(changes: Partial<Model>) {
    this.model = { ...this.model, ...changes };
    this.listeners.forEach(notify => notify());
  }
  private check(id: number) {
    if (id !== this.generation || document.hidden) throw new VaultError("LOCKED");
  }
  private async task(work: (id: number, signal: AbortSignal) => Promise<void>) {
    if (this.model.busy || document.hidden) return;
    const id = ++this.generation;
    const request = new AbortController();
    this.active = request;
    this.update({ busy: true, error: "", notice: "" });
    try { await work(id, request.signal); }
    catch (error) {
      if (id !== this.generation) return;
      if (error instanceof TransportError && [401, 403].includes(error.status)) {
        if (this.model.stage === "setup") this.update({ stage: "signin", error: "Sign in again to set up this device." });
        else if (this.vault?.isUnlocked) this.update({ reason: error.status === 401 ? paused : revoked });
      } else this.update({ error: error instanceof Error && error.message === "mismatch" ? "The passphrases do not match." : explain(error) });
    } finally {
      if (id === this.generation) { this.active = undefined; this.update({ busy: false }); }
    }
  }
  private revokeDownload() {
    if (this.blob) URL.revokeObjectURL(this.blob);
    this.blob = undefined;
  }
  private clear = () => {
    this.generation++;
    this.active?.abort();
    this.coordinator?.close();
    this.coordinator = undefined;
    this.kit = undefined;
    this.revokeDownload();
    if (this.file) { this.file.value = ""; this.file.onchange = null; this.file = undefined; }
    const previous = this.model;
    this.update({
      ...fresh(this.created ? "locked" : "signin", previous.epoch + 1),
      preferences: undefined, settingsRevision: undefined, summary: undefined, persistent: undefined, alternatives: previous.alternatives, restoring: false,
      error: previous.busy && previous.stage === "locked" && !document.hidden
        ? "Could not unlock. Check your passphrase or recovery kit." : ""
    });
  };
  lock = () => {
    if (this.vault) void this.vault.lock().catch(() => this.update({ error: "Locked here. Check other tabs and browser storage." }));
    else this.clear();
  };
  private attach(id: string) {
    const vault = new Vault(id);
    this.vault = vault;
    vault.onLock(this.clear);
    return vault;
  }
  start = () => {
    if (this.installed) return;
    this.installed = true;
    const connection = () => {
      this.update({ online: navigator.onLine });
      if (navigator.onLine && this.model.stage === "open" && this.model.bound && !this.model.reason) void this.sync();
    };
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    const hide = () => {
      if (!this.vault && this.model.stage === "setup") this.clear();
    };
    document.addEventListener("visibilitychange", () => { if (document.hidden) hide(); });
    window.addEventListener("pagehide", hide);
    void this.discover();
  };
  private async discover() {
    const id = this.generation;
    try {
      const { wasm: _wasm, ...required } = capabilities();
      if (!Object.values(required).every(Boolean)) throw new VaultError("UNSUPPORTED_BROWSER");
      const available = await localVaults();
      const existing = available[0]?.id;
      if (id !== this.generation) return;
      if (existing) {
        const vault = this.attach(existing);
        this.created = !!await vault.db.meta.get("header");
        if (this.created) { this.update({ stage: "locked", alternatives: available.length > 1 }); return; }
      }
      if (navigator.onLine && location.pathname === "/setup/offline") {
        try { await sessionCsrf(); this.check(id); this.update({ stage: "setup" }); return; }
        catch { /* Require a fresh online sign-in. */ }
      }
      if (id === this.generation) this.update({ stage: "signin" });
    } catch { this.update({ stage: "unsupported" }); }
  }

  invalid = (error: string) => this.update({ error, notice: "" });
  dismiss = () => this.update({ error: "", notice: "" });
  create = (value: string, repeat: string) => this.task(async id => {
    if (this.model.stage !== "setup") return;
    const passphrase = matching(value, repeat);
    if (!capabilities().wasm) { this.invalid("This browser cannot set up the approved vault. Use a browser with WebAssembly."); return; }
    await sessionCsrf();
    this.check(id);
    await navigator.locks.request("doable:initial-setup", async () => {
      const existing = await locate();
      this.check(id);
      if (existing && existing !== this.vault?.vaultId) throw new VaultError("VAULT_EXISTS");
      const vault = this.vault ?? this.attach(crypto.randomUUID());
      try {
        const kit = await vault.create(passphrase);
        this.check(id);
        this.created = true;
        this.kit = kit;
        this.update({ stage: "kit", hasKit: true });
      } catch (error) {
        if (await vault.db.meta.get("header")) { this.created = true; this.lock(); }
        else if (id !== this.generation) this.update({ error: "Setup did not finish. Sign in again to retry." });
        throw error;
      }
    });
  });

  switchLocal = async () => {
    if (this.model.stage !== "locked" || this.model.busy || !this.vault) return;
    const old = this.vault;
    const choices = await localVaults();
    if (this.model.stage !== "locked" || this.model.busy || document.hidden || this.vault !== old) return;
    const next = choices[(choices.findIndex(c => c.id === old.vaultId) + 1) % choices.length];
    if (!next) return;
    this.update({ busy: true });
    try {
      await old.close();
      this.attach(next.id);
      this.update({
        ...fresh("locked", this.model.epoch + 1), alternatives: choices.length > 1,
        notice: "Local vault " + (choices.indexOf(next) + 1) + " of " + choices.length + " selected."
      });
    } catch { this.update({ busy: false, error: "Reload to select another vault." }); }
  };
  unlock = (passphrase: string) => this.task(async id => {
    if (!this.vault || this.model.stage !== "locked") return;
    try {
      await this.vault.unlock(passphrase);
    } catch (error) {
      // The vault drops keys on a failed unlock. Replace only that failure's message.
      if (error instanceof VaultError && error.code === "WORKER_FAILED"
        && this.generation === id + 1 && this.model.stage === "locked") {
        this.invalid("The security worker could not load. Reconnect to load the app files, then unlock locally.");
        return;
      }
      throw error;
    }
    await this.open(id);
  });
  private async open(id: number) {
    this.check(id);
    const vault = this.vault!;
    try {
      const header = await vault.db.header();
      this.check(id);
      if (!header.recoveryVerified) { this.update({ stage: "kit" }); return; }
      const credential = await vault.read("control", SYNC_CREDENTIALS) as Credentials | undefined;
      if (credential) credential.device_secret = "";
      const data = !!await vault.read("control", SYNC_STATE);
      this.check(id);
      const restore = await vault.read("control", RESTORE) as Restore | undefined;
      this.check(id);
      const saved = await vault.transact(["control"], async rows => ({ writes: [], result: rows[0] && { revision: rows[0].revision, value: rows[0].value } }), true, { control: [SETTINGS] });
      this.check(id);
      const preferences = saved?.value as Preferences | undefined;
      if (preferences) validateSettings(preferences);
      vault.setIdleMinutes(preferences?.idle ?? 5);
      this.check(id);
      this.coordinator = new SyncCoordinator(vault);
      this.update({ preferences, settingsRevision: saved?.revision ?? 0, stage: data ? "open" : "ready", data, restoring: !!restore?.required, bound: !!credential && !restore?.required, hasKit: false });
    } catch (e) { if (id === this.generation) this.lock(); throw e; }
  }
  reissue = (value: string) => this.task(async id => {
    const kit = await this.vault!.reissueRecovery(value);
    this.check(id);
    this.kit = kit;
    this.update({ hasKit: true });
  });
  download = () => {
    if (!this.kit || !this.vault?.isUnlocked || document.hidden) return;
    this.revokeDownload();
    const link = document.createElement("a");
    this.blob = URL.createObjectURL(new Blob([JSON.stringify(this.kit)], { type: "application/json" }));
    link.href = this.blob;
    link.download = "Doable-recovery.json";
    link.click();
    const current = this.blob;
    setTimeout(() => { if (this.blob === current) this.revokeDownload(); }, 30000);
  };
  chooseKit = () => {
    if (this.model.busy || !this.vault) return;
    const file = document.createElement("input");
    this.file = file;
    file.type = "file";
    file.accept = ".json,application/json";
    const epoch = this.model.epoch;
    file.onchange = () => {
      const source = file.files?.[0];
      file.value = "";
      if (!source || this.model.epoch !== epoch || this.file !== file) return;
      this.file = undefined;
      void this.task(async id => {
        let kit: Kit;
        try {
          if (source.size > 8192) throw new Error();
          kit = JSON.parse(await source.text());
          if (typeof kit?.code !== "string" || kit.code.length > 128 || !kit.wrapper) throw new Error();
        } catch { if (id === this.generation) this.update({ error: invalidKit }); return; }
        this.check(id);
        const vault = this.vault!;
        if (this.model.stage === "locked") {
          await vault.unlockWithKit(kit);
          this.check(id);
          try {
            if (!(await vault.db.header()).recoveryVerified) { this.check(id); await vault.confirmRecovery(kit); }
          } catch (error) {
            if (id === this.generation) this.lock();
            throw error;
          }
        } else if (this.model.stage === "kit") await vault.confirmRecovery(kit);
        else return;
        this.check(id);
        this.kit = undefined;
        this.revokeDownload();
        await this.open(id);
      });
    };
    file.click();
  };
  change = (old: string, value: string, repeat: string, recovery: boolean) => this.task(async id => {
    await this.vault!.changePassphrase(old, matching(value, repeat), recovery);
    this.check(id);
    this.update({ notice: "Passphrase changed on this device." });
  });
  enter = () => { if (this.model.stage === "ready") this.update({ stage: "open" }); };
  private dailyVault(epoch: number) {
    if (this.model.epoch !== epoch || this.model.stage !== "open" || !this.vault?.isUnlocked || document.hidden)
      throw new VaultError("LOCKED");
    return this.vault;
  }
  savePreferences = (epoch: number, value: Preferences) => this.task(async id => {
    const vault = this.dailyVault(epoch);
    try { validateSettings(value); }
    catch { this.invalid("Check your name, time zone and 24-hour times (HH:mm)."); return; }
    const expectedRevision = this.model.settingsRevision ?? 0;
    await vault.transact(["control"], async () => ({
      writes: [{ id: SETTINGS, purpose: "control", expectedRevision, value }], result: undefined
    }), false, { control: [SETTINGS] });
    this.check(id);
    vault.setIdleMinutes(value.idle);
    this.check(id);
    this.update({ preferences: value, settingsRevision: expectedRevision + 1, notice: "Preferences saved on this device." });
  });
  backupVault(epoch: number) { return this.dailyVault(epoch); }
  async execution(epoch: number, day?: string) {
    const result = await new LocalQueries(this.dailyVault(epoch)).execution(day);
    this.dailyVault(epoch);
    return result;
  }
  async setupState(epoch: number, includeVision: boolean) {
    const vault = this.dailyVault(epoch);
    if (!this.model.bound || !this.model.data) throw new VaultError("LOCKED");
    const state = await new LocalQueries(vault).setup(includeVision);
    this.dailyVault(epoch);
    return state;
  }
  async planning(epoch: number, draft?: string, week?: number) {
    const plan = await new LocalQueries(this.dailyVault(epoch)).planning(draft, week);
    this.dailyVault(epoch);
    return plan;
  }
  async linkedVision(epoch: number, id: string) {
    const entity = await new LocalQueries(this.dailyVault(epoch)).linkedVision(id);
    this.dailyVault(epoch);
    return entity;
  }
  async reflection(epoch: number, cycleId?: string, period?: number) {
    const result = await new LocalQueries(this.dailyVault(epoch)).reflection(cycleId, period);
    this.dailyVault(epoch);
    return result;
  }
  async auditTrail(epoch: number, ids: string[]) {
    const events = await new LocalQueries(this.dailyVault(epoch)).history();
    this.dailyVault(epoch);
    const selected = new Set(ids);
    return events.filter(e => selected.has(String(e.entity_id))).map(e => {
      const after = e.after as { data?: Record<string, unknown>; } | undefined;
      const snapshot = after?.data ?? (e.snapshot as Record<string, unknown> | undefined);
      return {
        id: String(e.entity_id), at: String(e.client_recorded_at ?? e.created_at ?? ""),
        reason: String(e.reason ?? ""), value: String(snapshot?.value ?? ""),
        text: Object.values((snapshot?.data ?? {}) as Record<string, unknown>).filter(v => typeof v === "string" && v).join(" · ")
      };
    }).sort((a, b) => a.at.localeCompare(b.at));
  }
  async revisions(epoch: number, week: string) {
    const events = await new LocalQueries(this.dailyVault(epoch)).history(week);
    this.dailyVault(epoch);
    return events.map(e => ({ reason: String(e.reason ?? "Recorded change"), at: String(e.client_recorded_at ?? e.created_at ?? "") }));
  }
  async saveLocal(epoch: number, command: Extract<Command, {
    type: "activity.record" | "activity.correct" | "journal.save" |
    "vision.create" | "vision.edit" | "cycle.create" | "cycle.edit" | "goal.create" | "cycle.start" | "goal.edit" | "habit.create" | "habit.edit" | "habit.archive" |
    "cycle.end" | "cycle.archive" | "cycle.copy" | "schedule.append" | "outcome.record" | "outcome.correct" | "week.confirm" | "week.revise";
  }>, reviewedProposal?: string) {
    const result = await new LocalDomain(this.dailyVault(epoch)).execute(command, reviewedProposal);
    this.dailyVault(epoch);
    this.update({ summary: undefined });
    if (this.model.online && this.model.bound && !this.model.reason && !this.model.busy) void this.sync();
    return result;
  }
  async conflicts(epoch: number) {
    const data = await this.dailyVault(epoch).transact(["outbox", "conflicts"], async view => {
      const queue = view.filter(v => v.purpose === "outbox").map(v => v.value as Pending);
      const prepared = new Set(queue.filter(p => p.intent.operation_type === "conflict.resolve" &&
        !["rejected", "resolved_superseded", "conflict"].includes(p.state)).map(p =>
          (p.intent.payload as { command: { original_operation_id: string; }; }).command.original_operation_id));
      const result = queue.filter(p => p.state === "conflict").flatMap(p => {
        const id = p.intent.operation_id, conflict = p.receipt?.result.conflict_id;
        const evidence = view.find(v => v.purpose === "conflicts" && (v.value as { operation_id: string; }).operation_id === id)?.value as
          { conflict?: { versions?: { server?: { revision: number; data: Record<string, unknown>; }; }; }; } | undefined;
        const server = evidence?.conflict?.versions?.server;
        if (!conflict || !server || !Number.isSafeInteger(server.revision)) return [];
        return [{
          id, conflict, kind: p.intent.operation_type, revision: server.revision, server: server.data,
          local: (p.intent.payload as { command: Record<string, unknown>; }).command, prepared: prepared.has(id)
        }];
      });
      return { writes: [], result };
    }, true);
    this.dailyVault(epoch);
    return data;
  }
  async resolveEdit(epoch: number, id: string, revision: number, action: "keep_server" | "keep_local", reason: string) {
    const item = (await this.conflicts(epoch)).find(c => c.id === id && c.revision === revision && !c.prepared);
    if (!item || !this.coordinator) throw new VaultError("LOCKED");
    await this.coordinator.prepareResolution(id, item.conflict, revision, action, reason,
      action === "keep_local" ? item.local : null);
    this.dailyVault(epoch);
    this.update({ summary: undefined });
    if (this.model.online && this.model.bound && !this.model.reason && !this.model.busy) void this.sync();
  }
  async status() {
    await this.task(async id => {
      const storage = await this.vault!.storageStatus().catch(() => undefined);
      this.check(id);
      const queue = await this.coordinator!.storage.queue();
      this.check(id);
      const summary = { pending: 0, conflicts: 0, rejected: 0 };
      for (const item of queue) {
        if (item.state === "conflict") summary.conflicts++;
        else if (item.state === "rejected") summary.rejected++;
        else if (item.state !== "acknowledged" && item.state !== "resolved_superseded") summary.pending++;
      }
      this.update({ summary, persistent: storage?.persistent });
    });
  }
  sync = (resume = false) => this.task(async id => {
    const coordinator = this.coordinator;
    if (!coordinator || !navigator.onLine) return;
    this.update({ summary: undefined });
    if (this.model.restoring) {
      if (!resume) return;
      await coordinator.recover("Owner confirmed restore and authorised outstanding operations");
      this.check(id);
      this.update({ bound: true, restoring: false });
    } else if (!this.model.bound) {
      await coordinator.enrol();
      this.check(id);
      this.update({ bound: true });
    } else if (resume) {
      await coordinator.reauthenticate();
      this.check(id);
    }
    const outcome = await coordinator.run();
    this.check(id);
    this.update({ syncVersion: this.model.syncVersion + 1 });
    if (outcome === "authentication_required") { this.update({ reason: paused }); return; }
    const data = !!await this.vault!.read("control", SYNC_STATE);
    this.check(id);
    this.update({
      data, reason: "", notice: outcome === "completed"
        ? "Sync pass finished. Check pending changes for outstanding work."
        : "Sync is waiting. Keep this device’s data and try again later."
    });
  });
  signOut = () => this.task(async (id, signal) => {
    if (!this.vault?.isUnlocked || !navigator.onLine) return;
    let csrf: string;
    try { csrf = await sessionCsrf(); }
    catch (error) {
      if (error instanceof TransportError && error.status === 401) {
        this.check(id);
        this.lock();
        return;
      }
      throw error;
    }
    this.check(id);
    const result = await fetch("/api/v1/auth/logout", {
      method: "POST", signal, credentials: "same-origin", cache: "no-store", redirect: "error",
      headers: { "X-CSRF-Token": csrf }
    });
    this.check(id);
    if (result.status !== 204 && result.status !== 401) throw new Error("Sign out failed");
    this.lock();
  });
}

let instance: Access | undefined;
export function access() { return instance ??= new Access(); }
