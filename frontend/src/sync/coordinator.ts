/** Foreground coordinator; server completion remains possible after abort/lock. */
import { Vault, Write } from "../vault/vault";
import { canonical, check, digest, Intent, orderPending, Pending, SyncReceipt, validateReceipt } from "../domain/contracts";
import { ServerEvent } from "../domain/server-state";
import { Credentials, sessionCsrf, SyncTransport, TransportError } from "./transport";
import { RESTORE, Restore, Stage, SyncStorage } from "./storage";

type Group = { epoch: string; seq: number; count: number; digest: string; };
type Page = { group: Group | null; start: number; items: ServerEvent[]; continuation: string | null; completed_cursor?: string | null; };
type Snapshot = { snapshot_id: string; owner_id: string; stream_epoch: string; cut_seq: number; count: number; byte_count: number; digest: string; page_token: string; cut_cursor: string; };
type ReceiptResponse = { receipts: (SyncReceipt | { operation_id: string; status: "unknown" | "pending"; digest: string | null; result: null; })[]; };
const RETRY = "dbb503b3-3845-4871-8c46-bdf2be6ff031";
export type SyncOutcome = "idle" | "completed" | "leader_busy" | "authentication_required" | "retry_later" | "locked" | "resnapshot_required";

export class SyncCoordinator {
  readonly storage: SyncStorage;
  private epoch = 0;
  private abort = new AbortController();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private detach: () => void;
  private started = false;
  private readonly foreground = () => { if (!document.hidden && this.vault.isUnlocked) void this.run().catch(() => undefined); };
  constructor(readonly vault: Vault, private readonly transport = new SyncTransport(sessionCsrf), private readonly clock = () => Date.now()) {
    this.storage = new SyncStorage(vault);
    this.detach = vault.onLock(() => { this.epoch++; this.abort.abort(); if (this.timer) clearTimeout(this.timer); this.timer = undefined; });
  }
  start() { if (this.started) return; this.started = true; window.addEventListener("online", this.foreground); document.addEventListener("visibilitychange", this.foreground); }
  close() { this.abort.abort(); this.detach(); window.removeEventListener("online", this.foreground); document.removeEventListener("visibilitychange", this.foreground); if (this.timer) clearTimeout(this.timer); }
  private guard(epoch: number) { check(this.epoch === epoch && this.vault.isUnlocked && !document.hidden, "SYNC_LOCKED"); }
  private async session<T>(fn: (request: <R>(path: string, body?: unknown) => Promise<R>, credentials: Credentials, epoch: number) => Promise<T>) {
    const epoch = this.epoch; this.guard(epoch); const credentials = await this.storage.credentials(); this.guard(epoch); check(credentials, "ENROLMENT_REQUIRED");
    if (this.abort.signal.aborted) this.abort = new AbortController();
    const signal = this.abort.signal;
    const request = async <R>(path: string, body?: unknown) => { this.guard(epoch); const result = await this.transport.request<R>(path, credentials, body, signal); this.guard(epoch); return result; };
    try { return await fn(request, credentials, epoch); }
    finally { credentials.device_secret = ""; }
  }
  async enrol() {
    const epoch = this.epoch; this.guard(epoch); check(!await this.storage.credentials(), "DEVICE_ALREADY_ENROLLED"); this.guard(epoch);
    if (this.abort.signal.aborted) this.abort = new AbortController();
    const credentials = await this.transport.request<Credentials>("/api/v1/sync/devices", null, {}, this.abort.signal); this.guard(epoch);
    try { await this.storage.bind(credentials); } finally { credentials.device_secret = ""; }
  }
  async reauthenticate() { await this.session(async request => { await request("/api/v1/sync/devices/resume", {}); }); }
  async revoke(deviceId: string) { await this.session(async request => { await request(`/api/v1/sync/devices/${encodeURIComponent(deviceId)}/revoke`, {}); }); }
  /** Explicit caller-approved provenance binding; immutable intent bytes are not changed. */
  async adopt(ids: string[], reason: string, sourceDeviceId: string | null = null) {
    check(reason.trim().length > 0 && reason.length <= 1000 && ids.length > 0, "ADOPTION_REASON_REQUIRED");
    await this.session(async (request, credentials, epoch) => {
      const pending = await this.storage.queue(); this.guard(epoch);
      for (let offset = 0; offset < ids.length; offset += 20) {
        const selected = ids.slice(offset, offset + 20).map(id => { const p = pending.find(p => p.intent.operation_id === id); check(p, "OPERATION_MISSING"); check(p.intent.origin_device_id !== credentials.device_id, "ADOPTION_NOT_NEEDED"); check(!p.intent.origin_device_id || p.intent.origin_device_id === sourceDeviceId, "RESTORED_PROVENANCE_REQUIRED"); return p; });
        await request("/api/v1/sync/adoptions", { reason, operations: selected.map(p => ({ operation_id: p.intent.operation_id, intent_sha256: p.digest, provenance: sourceDeviceId ? "restored" : "unbound", source_device_id: sourceDeviceId })) });
        for (const p of selected) { this.guard(epoch); if (!["acknowledged", "conflict", "rejected"].includes(p.state)) await this.storage.mark(p.intent.operation_id, "queued"); }
      }
    });
  }
  /** A restored queue is inert until the owner explicitly links it to a new device. */
  async recover(reason: string) {
    const epoch = this.epoch;
    await navigator.locks.request(`doable:${this.vault.vaultId}:sync`, async () => {
      this.guard(epoch);
      const marker = await this.vault.read("control", RESTORE) as Restore | undefined;
      check(marker?.required && !!reason.trim(), "RECOVERY_REQUIRED");
      const credentials = await this.storage.credentials();
      if (credentials) { credentials.device_secret = ""; await this.reauthenticate(); }
      else await this.enrol();
      await this.bootstrap();
      await this.session(async (request, current, ticket) => {
        check(current.owner_id === marker.owner && current.device_id !== marker.source, "OWNER_BINDING_MISMATCH");
        const queue = orderPending(await this.storage.queue()).filter(p =>
          !["acknowledged", "rejected", "conflict", "resolved_superseded"].includes(p.state) &&
          p.intent.origin_device_id !== current.device_id);
        // A batch-level denial identifies no particular intent. Isolate it before
        // asking for owner-approved receipt access. Never queue a known submission.
        const query = async (entries: Pending[]): Promise<ReceiptResponse> => {
          const read = () => request<ReceiptResponse>("/api/v1/sync/receipts/query", {
            operation_ids: entries.map(p => p.intent.operation_id)
          });
          try { return await read(); }
          catch (error) {
            if (!(error instanceof TransportError && error.status === 403 && error.code === "OPERATION_ADOPTION_REQUIRED")) throw error;
            if (entries.length > 1) {
              const receipts: ReceiptResponse["receipts"] = [];
              for (const entry of entries) receipts.push(...(await query([entry])).receipts);
              return { receipts };
            }
            const entry = entries[0]!;
            const operation_id = entry.intent.operation_id;
            await request("/api/v1/sync/adoptions", {
              reason, operations: [{
                operation_id, intent_sha256: entry.digest, provenance: "restored",
                source_device_id: entry.intent.origin_device_id ?? marker.source
              }]
            });
            const response = await read();
            check(response.receipts.length === 1 && response.receipts[0]?.operation_id === operation_id &&
              response.receipts[0].status !== "unknown", "RECEIPT_REQUIRED");
            return response;
          }
        };
        for (let i = 0; i < queue.length; i += 20) {
          const batch = queue.slice(i, i + 20);
          const ids = batch.map(p => p.intent.operation_id);
          const { receipts } = await query(batch);
          check(receipts.length === ids.length && new Set(receipts.map(r => r.operation_id)).size === ids.length, "INVALID_RECEIPT_QUERY");
          const missing = new Map<string | null, string[]>();
          for (const receipt of receipts) {
            this.guard(ticket);
            const entry = batch.find(p => p.intent.operation_id === receipt.operation_id);
            check(entry && (receipt.status === "unknown" || receipt.digest === entry.digest), "RECEIPT_IDENTITY_MISMATCH");
            check(receipt.status !== "pending", "AWAITING_ORIGINAL_RECEIPT");
            if (receipt.status === "unknown") {
              const source = entry.intent.origin_device_id;
              missing.set(source, [...(missing.get(source) ?? []), receipt.operation_id]);
            } else await this.accept(receipt as SyncReceipt, request, ticket);
          }
          for (const [source, operations] of missing) await this.adopt(operations, reason, source);
        }
        this.guard(ticket);
        await this.vault.transact(["control", "outbox"], async view => {
          const record = view.find(r => r.id === RESTORE && r.purpose === "control");
          check(record && (record.value as Restore).required, "RECOVERY_REQUIRED");
          check(!view.some(r => r.purpose === "outbox" && (r.value as Pending).state === "awaiting_enrolment"), "RECOVERY_QUEUE_CHANGED");
          return {
            writes: [{
              purpose: "control", id: RESTORE, expectedRevision: record.revision,
              value: { ...marker, required: false }
            }], result: undefined
          };
        });
      });
    });
  }
  async bootstrap() {
    await this.session(async (request, credentials, epoch) => {
      const snapshot = await request<Snapshot>("/api/v1/sync/bootstrap", {});
      check(snapshot.owner_id === credentials.owner_id && snapshot.byte_count <= 64 * 1024 * 1024 && Number.isSafeInteger(snapshot.cut_seq) && snapshot.cut_seq >= 0 && Number.isSafeInteger(snapshot.count) && snapshot.count >= 0, "INVALID_BOOTSTRAP");
      const stage: Stage = { id: crypto.randomUUID(), source: "bootstrap", epoch: snapshot.stream_epoch, seq: snapshot.cut_seq, count: snapshot.count, digest: snapshot.digest };
      try {
        let next: string | null = snapshot.page_token, index = 0;
        while (next) {
          const page: { snapshot_id: string; start: number; items: ServerEvent[]; next_page: string | null; } = await request(`/api/v1/sync/bootstrap/page?page_token=${encodeURIComponent(next)}`);
          check(page.snapshot_id === snapshot.snapshot_id && page.start === index && (page.items.length > 0 || snapshot.count === 0 && !page.next_page), "INVALID_BOOTSTRAP_PAGE");
          this.guard(epoch); await this.storage.stage(stage, index, page.items); index += page.items.length; next = page.next_page;
        }
        check(index === snapshot.count, "INCOMPLETE_BOOTSTRAP"); this.guard(epoch); await this.storage.activate(stage, snapshot.cut_cursor, credentials);
      } finally {
        // This expires only a temporary server download, never vault records, outbox or receipts.
        if (this.epoch === epoch && this.vault.isUnlocked) {
          try { await request(`/api/v1/sync/bootstrap/${snapshot.snapshot_id}/cancel`, {}); }
          catch { /* The server's one-hour TTL and active-session bound still apply. */ }
        }
      }
    });
  }
  private async accept(receipt: SyncReceipt, request: <R>(path: string, body?: unknown) => Promise<R>, epoch: number) {
    validateReceipt(receipt);
    let stage: Stage | undefined, conflict: unknown;
    if (receipt.status === "accepted" && receipt.result.group) {
      stage = { id: crypto.randomUUID(), source: "ack", ...receipt.result.group }; let next: string | null = null, index = 0;
      do {
        const page: Page = await request(`/api/v1/sync/receipts/${receipt.operation_id}/events${next ? `?continuation=${encodeURIComponent(next)}` : ""}`);
        check(canonical(page.group) === canonical(receipt.result.group) && page.start === index && page.items.length > 0, "INVALID_RECEIPT_PAGE");
        this.guard(epoch); await this.storage.stage(stage, index, page.items); index += page.items.length; next = page.continuation;
      } while (next);
      check(index === stage.count, "INCOMPLETE_RECEIPT_GROUP");
    }
    if (receipt.status === "conflict") { check(receipt.result.conflict_id, "CONFLICT_REFERENCE_REQUIRED"); conflict = await request(`/api/v1/sync/conflicts/${receipt.result.conflict_id}`); }
    this.guard(epoch); await this.storage.acknowledge(receipt, stage, conflict);
  }
  private async pull(request: <R>(path: string, body?: unknown) => Promise<R>, credentials: Credentials, epoch: number) {
    // Bound each foreground pass. A later pass resumes from the committed cursor.
    for (let count = 0; count < 100; count++) {
      const state = await this.storage.state(); this.guard(epoch); check(state, "BOOTSTRAP_REQUIRED");
      let next: string | null = null, stage: Stage | undefined, index = 0, completed: string | null = null;
      do {
        const page: Page = await request(`/api/v1/sync/pull?applied_cursor=${encodeURIComponent(state.applied_cursor)}${next ? `&continuation=${encodeURIComponent(next)}` : ""}`);
        if (!page.group) { check(index === 0, "INCOMPLETE_CHANGE_GROUP"); return; }
        check(page.group.epoch === state.epoch && page.group.seq === state.applied_seq + 1 && page.start === index && page.items.length > 0, "INVALID_CHANGE_SEQUENCE");
        if (!stage) stage = { id: crypto.randomUUID(), source: "group", ...page.group };
        check(stage.digest === page.group.digest && stage.count === page.group.count, "CHANGE_GROUP_MODIFIED");
        this.guard(epoch); await this.storage.stage(stage, index, page.items); index += page.items.length; next = page.continuation; completed = page.completed_cursor ?? null;
        check(!next || !completed, "CONTINUATION_IS_NOT_APPLIED_CURSOR");
      } while (next);
      check(stage && index === stage.count && completed, "INCOMPLETE_CHANGE_GROUP"); this.guard(epoch); await this.storage.activate(stage, completed, credentials);
    }
  }
  async run(): Promise<SyncOutcome> {
    if (!this.vault.isUnlocked || document.hidden) return "locked";
    const epoch = this.epoch;
    return navigator.locks.request(`doable:${this.vault.vaultId}:sync`, { ifAvailable: true }, async lock => {
      if (!lock) return "leader_busy";
      this.guard(epoch);
      if ((await this.vault.read("control", RESTORE) as Restore | undefined)?.required) return "idle";
      const backoff = await this.vault.read("control", RETRY) as { at: number; attempt: number; } | undefined;
      if (backoff && backoff.at > this.clock()) return "retry_later";
      try {
        if (!await this.storage.state()) await this.bootstrap();
        await this.session(async (request, credentials, ticket) => {
          let queue = await this.storage.queue(); this.guard(ticket);
          // A sent operation may have committed despite a lost response or terminated browser.
          const uncertain = queue.filter(p => ["in_flight", "awaiting_auth"].includes(p.state));
          for (let offset = 0; offset < uncertain.length; offset += 20) {
            const ids = uncertain.slice(offset, offset + 20).map(p => p.intent.operation_id);
            const recovered = await request<ReceiptResponse>("/api/v1/sync/receipts/query", { operation_ids: ids });
            check(recovered.receipts.length === ids.length && new Set(recovered.receipts.map(r => r.operation_id)).size === ids.length && recovered.receipts.every(r => ids.includes(r.operation_id)), "INVALID_RECEIPT_QUERY");
            for (const r of recovered.receipts) { this.guard(ticket); if (r.status === "unknown" || r.status === "pending") await this.storage.mark(r.operation_id, "queued"); else await this.accept(r as SyncReceipt, request, ticket); }
          }
          queue = orderPending(await this.storage.queue()); this.guard(ticket);
          const terminal = new Map(queue.map(p => [p.intent.operation_id, p.state]));
          let sent = 0;
          for (const pending of queue) {
            if (sent >= 100 || ["acknowledged", "conflict", "rejected", "resolved_superseded", "awaiting_enrolment"].includes(pending.state)) continue;
            const late = pending.intent.operation_type === "late.declare";
            const blocked = pending.intent.depends_on.filter(id => terminal.get(id) !== "acknowledged");
            if (blocked.length && !late) continue;
            if (["operation.supersede", "conflict.resolve"].includes(pending.intent.operation_type)) {
              const originalId = (pending.intent.payload as { command: { original_operation_id: string; }; }).command.original_operation_id;
              const original = queue.find(p => p.intent.operation_id === originalId); check(original, "ORIGINAL_INTENT_REQUIRED");
              // Locally blocked children may never have reached the server. Register their
              // unchanged intent before explicit supersession; recover uncertain acceptance first.
              if (!original.receipt) {
                if (sent >= 99) continue;
                check(original.digest === await digest(original.intent), "IMMUTABLE_INTENT_CHANGED"); this.guard(ticket);
                const recovered = await request<ReceiptResponse>("/api/v1/sync/receipts/query", { operation_ids: [originalId] });
                check(recovered.receipts.length === 1 && recovered.receipts[0]!.operation_id === originalId, "INVALID_RECEIPT_QUERY");
                let receipt = recovered.receipts[0]!;
                if (receipt.status === "unknown" || receipt.status === "pending") {
                  await this.storage.mark(originalId, "in_flight");
                  const registered = await request<{ receipts: SyncReceipt[]; }>("/api/v1/sync/push", { protocol_version: 1, operations: [original.intent] });
                  check(registered.receipts.length === 1, "INVALID_PUSH_RESPONSE"); receipt = registered.receipts[0]!; sent++;
                }
                check(receipt.operation_id === originalId && receipt.digest === original.digest, "RECEIPT_IDENTITY_MISMATCH");
                await this.accept(receipt as SyncReceipt, request, ticket);
              }
            }
            check(pending.digest === await digest(pending.intent), "IMMUTABLE_INTENT_CHANGED"); this.guard(ticket);
            await this.storage.mark(pending.intent.operation_id, "in_flight");
            const response = await request<{ receipts: SyncReceipt[]; }>("/api/v1/sync/push", { protocol_version: 1, operations: [pending.intent] });
            check(response.receipts.length === 1, "INVALID_PUSH_RESPONSE"); const r = response.receipts[0]!;
            check(r.operation_id === pending.intent.operation_id && r.digest === pending.digest, "PUSH_RECEIPT_IDENTITY_MISMATCH");
            await this.accept(r, request, ticket); terminal.set(r.operation_id, r.status === "accepted" ? "acknowledged" : r.status === "blocked" ? "blocked_dependency" : r.status); sent++;
          }
          await this.pull(request, credentials, ticket);
        });
        this.guard(epoch); await this.retryState(0, 0); return "completed";
      } catch (error) {
        if (this.epoch !== epoch || !this.vault.isUnlocked) return "locked";
        if (error instanceof TransportError && [401, 403].includes(error.status)) {
          for (const p of await this.storage.queue()) if (p.state === "in_flight") { this.guard(epoch); await this.storage.mark(p.intent.operation_id, "awaiting_auth"); }
          return "authentication_required";
        }
        if (error instanceof TransportError && error.code === "RESNAPSHOT_REQUIRED") return "resnapshot_required";
        if (error instanceof TransportError && error.status < 500 && error.status !== 429) throw error;
        if (!(error instanceof TransportError) && !(error instanceof TypeError)) throw error;
        const attempt = (backoff?.attempt ?? 0) + 1;
        const delay = Math.max(100, error instanceof TransportError ? error.retryAfter * 1000 : 0, Math.min(60000, 1000 * 2 ** Math.min(attempt - 1, 6)) * Math.random());
        await this.retryState(Math.ceil(this.clock() + delay), attempt);
        if (this.started) this.timer = setTimeout(this.foreground, delay);
        return "retry_later";
      }
    });
  }
  private async retryState(at: number, attempt: number) {
    await this.vault.transact(["control"], async view => ({ writes: [{ purpose: "control", id: RETRY, expectedRevision: view.find(v => v.id === RETRY)?.revision ?? 0, value: { at, attempt } }], result: undefined }));
  }
  /** Prepare a reviewed new intent; a prior immutable body and its children remain unchanged. */
  async prepareResolution(originalId: string, conflictId: string | null, observedRevision: number, action: "keep_local" | "keep_server" | "retain_draft", reason: string, replacement: unknown, dependencies: string[] = []) {
    const epoch = this.epoch; this.guard(epoch);
    check(reason.trim().length > 0 && reason.length <= 1000 && Number.isSafeInteger(observedRevision) && observedRevision >= 0 && dependencies.length <= 20, "INVALID_RESOLUTION");
    const credentials = await this.storage.credentials(); this.guard(epoch); check(credentials, "ENROLMENT_REQUIRED");
    try {
      return await this.vault.transact(["outbox", "history"], async view => {
        const original = view.find(v => v.purpose === "outbox" && v.id === originalId)?.value as Pending | undefined; check(original && original.state !== "acknowledged", "ORIGINAL_INTENT_REQUIRED");
        const id = crypto.randomUUID(), body = original.intent.payload as { context: unknown; };
        const intent: Intent = { ...original.intent, operation_id: id, origin_device_id: credentials.device_id, enrolment_state: "bound", operation_type: conflictId ? "conflict.resolve" : "operation.supersede", base_revision: observedRevision, base_from_operation: null, depends_on: [...dependencies], client_recorded_at: new Date(this.clock()).toISOString(), payload: { command: { original_operation_id: originalId, conflict_id: conflictId, observed_revision: observedRevision, action, reason, children: "preserve_blocked", replacement }, context: body.context, late_offline_declaration: null, client_time_trusted: false } };
        check(new TextEncoder().encode(canonical(intent)).length <= 12288, "INTENT_TOO_LARGE");
        const pending: Pending = { intent, digest: await digest(intent), state: "queued", blocked_by: [], receipt: null };
        const writes: Write[] = [{ purpose: "outbox", id, expectedRevision: 0, value: pending }, { purpose: "history", id: crypto.randomUUID(), expectedRevision: 0, value: { kind: "resolution_prepared", intent, original_digest: original.digest } }];
        return { writes, result: id };
      });
    } finally { credentials.device_secret = ""; }
  }
}
