import { CryptoWorker } from "./worker-client";
import { reserveNonces, Rotation, storageError, VaultDB } from "./database";
import {
  ARGON, Header, jsonBytes, Kit, MAX_BYTES, Meta, Packet, packetKey, Profile, Purpose, requireThat,
  uuid, validateHeader, VaultError
} from "./format";

export type LocalOperation = {
  operationId: string; deviceId: string; entityId: string; type: string;
  baseRevision: number | null; schemaVersion: 1; dependencies: string[]; payload: unknown;
};
type Opened = { id: string; purpose: Purpose; revision: number; value: unknown; };
type Selection = readonly string[] | ((view: Opened[]) => readonly string[] | undefined);
export type Write = { purpose: Purpose; id: string; expectedRevision: number; value: unknown; };
export function capabilities() {
  return {
    secureContext: isSecureContext, indexedDB: typeof indexedDB !== "undefined",
    crypto: !!globalThis.crypto?.subtle, worker: typeof Worker !== "undefined",
    locks: !!navigator.locks, broadcast: typeof BroadcastChannel !== "undefined",
    wasm: typeof WebAssembly !== "undefined"
  };
}

// Browser-only service. No product UI, Google enrolment shortcut or domain command layer.
export class Vault {
  readonly db: VaultDB;
  private worker?: CryptoWorker;
  private epoch = 0;
  private unlocked = false;
  private sessionFence = -1;
  private sessionKey = "";
  private inactivity = 300000;
  setIdleMinutes(minutes: 1 | 3 | 5) {
    requireThat([1, 3, 5].includes(minutes));
    this.inactivity = minutes * 60000;
    this.checkIdle();
  }
  private lastActivity = Date.now();
  private lastActivityMono = performance.now();
  private channel: BroadcastChannel;
  private timer: ReturnType<typeof setInterval>;
  private listeners = new Set<() => void>();
  private closed = false;
  private fence: Promise<void> = Promise.resolve();
  private readonly writerName: string;
  constructor(readonly vaultId: string) {
    const { wasm: _wasm, ...required } = capabilities();
    requireThat(Object.values(required).every(Boolean), "UNSUPPORTED_BROWSER");
    uuid(vaultId); this.db = new VaultDB(vaultId); this.writerName = `doable:${vaultId}:writer`;
    this.channel = new BroadcastChannel(`doable:${vaultId}`);
    this.channel.onmessage = ({ data }) => { if (data === "lock") this.dropKeys(); };
    document.addEventListener("visibilitychange", this.visibility);
    window.addEventListener("pagehide", this.background);
    window.addEventListener("focus", this.checkIdle);
    for (const event of ["pointerdown", "keydown", "input"] as const) document.addEventListener(event, this.activity, true);
    this.timer = setInterval(this.checkIdle, 1000);
    this.db.on("versionchange", () => this.dropKeys());
  }
  get isUnlocked() { return this.unlocked; }
  onLock(listener: () => void) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  private activity = (event: Event) => {
    if (event.isTrusted && !document.hidden) { this.lastActivity = Date.now(); this.lastActivityMono = performance.now(); }
  };
  private visibility = () => { if (document.hidden) this.background(); else this.checkIdle(); };
  private background = () => { void this.lock().catch(() => undefined); };
  private checkIdle = () => {
    if (this.worker && (document.hidden || Math.max(Date.now() - this.lastActivity,
      performance.now() - this.lastActivityMono) >= this.inactivity)) this.background();
  };
  private dropKeys() {
    this.epoch++; this.unlocked = false;
    this.worker?.terminate(); this.worker = undefined;
    for (const listener of this.listeners) { try { listener(); } catch { /* Cleanup must continue. */ } }
  }
  async lock() {
    this.dropKeys(); this.channel.postMessage("lock");
    // Do not wait for the writer Web Lock: fence a writer currently preparing ciphertext.
    this.fence = this.fence.catch(() => undefined).then(async () => {
      await this.db.transaction("rw", this.db.meta, async () => {
        const row = await this.db.meta.get("header");
        if (row) {
          const h = row.value as Header;
          await this.db.meta.put({ key: "header", value: { ...h, lockEpoch: h.lockEpoch + 1 } });
        }
      });
    });
    return this.fence;
  }
  private ticket() {
    requireThat(!this.closed && !document.hidden, "LOCKED");
    return this.epoch;
  }
  private check(ticket: number) {
    this.checkIdle(); requireThat(!this.closed && ticket === this.epoch && !!this.worker && !document.hidden, "LOCKED");
  }
  private start() {
    this.worker?.terminate(); this.unlocked = false; this.worker = new CryptoWorker();
    this.lastActivity = Date.now(); this.lastActivityMono = performance.now();
  }
  private async writer<T>(fn: () => Promise<T>) {
    try { return await navigator.locks.request(this.writerName, fn); }
    catch (error) { return storageError(error); }
  }
  private async kdf<T>(fn: () => Promise<T>) { return navigator.locks.request("doable:kdf", fn); }
  async create(passphrase: string, profile: Profile = ARGON, staging = false): Promise<Kit> {
    const ticket = this.ticket();
    return this.writer(async () => {
      await this.fence;
      requireThat(!(await this.db.meta.get("header")), "VAULT_EXISTS");
      this.start(); this.check(ticket);
      try {
        const result = await this.kdf(() => this.worker!.call("create", this.vaultId, passphrase, profile));
        this.check(ticket);
        if (staging) result.header = await this.worker!.call("stamp", { ...result.header, staging: true });
        this.check(ticket);
        await this.db.transaction("rw", this.db.meta, async () => {
          this.check(ticket); requireThat(!(await this.db.meta.get("header")), "VAULT_EXISTS");
          await this.db.meta.add({ key: "header", value: result.header });
          if (staging) await this.db.meta.add({ key: "restore", value: "incomplete" });
        });
        this.check(ticket); this.sessionFence = result.header.lockEpoch; this.sessionKey = result.header.keyId;
        this.unlocked = true; return result.kit;
      } catch (error) { this.dropKeys(); throw error; }
    });
  }
  async unlock(secret: string, recovery = false, kit?: Kit) {
    const ticket = this.ticket();
    return this.writer(async () => {
      await this.fence;
      requireThat(!this.unlocked, "ALREADY_UNLOCKED");
      const original = (await this.db.meta.get("header"))?.value as Header | undefined;
      requireThat(original, "NOT_ENROLLED");
      requireThat(!original.staging, "INCOMPLETE_RESTORE");
      // A separately saved kit can repair its matching damaged local recovery envelope. The
      // original authenticated header binding must still verify; no unauthenticated replacement.
      const h = kit ? { ...original, recovery: kit.wrapper } : original;
      validateHeader(h);
      if (kit) requireThat(recovery && kit.format === 1 && kit.vaultId === h.vaultId && kit.keyId === h.keyId
        && kit.code === secret, "WRONG_SECRET_OR_CORRUPT");
      const throttle = (await this.db.meta.get("throttle"))?.value as { failures: number; until: number; } | undefined;
      requireThat(!throttle || Date.now() >= throttle.until, "THROTTLED");
      this.start(); this.check(ticket);
      try {
        await this.kdf(() => this.worker!.call("unlock", h, secret, recovery));
        this.check(ticket);
        await this.db.transaction("rw", this.db.meta, async () => {
          if (kit) {
            this.check(ticket);
            requireThat(JSON.stringify((await this.db.meta.get("header"))?.value) === JSON.stringify(original), "STALE_STATE");
            await this.db.meta.put({ key: "header", value: h });
          } else await this.assertHeader(h, ticket);
          await this.db.meta.put({ key: "throttle", value: { failures: 0, until: 0 } });
        });
        this.check(ticket); this.sessionFence = h.lockEpoch; this.sessionKey = h.keyId; this.unlocked = true;
      } catch (error) {
        if (ticket === this.epoch && error instanceof VaultError && error.code === "WRONG_SECRET_OR_CORRUPT") {
          const failures = Math.min(100, (throttle?.failures ?? 0) + 1);
          const delay = failures < 5 ? 0 : Math.min(300000, 30000 * 2 ** Math.min(4, failures - 5));
          await this.db.meta.put({ key: "throttle", value: { failures, until: Date.now() + delay } });
        }
        this.dropKeys(); throw error;
      }
    });
  }
  async unlockWithKit(kit: Kit) { return this.unlock(kit.code, true, kit); }
  private async current(ticket: number, allowRotation = false) {
    this.check(ticket); requireThat(this.unlocked, "LOCKED");
    const h = await this.db.header();
    if (h.lockEpoch !== this.sessionFence || h.keyId !== this.sessionKey) { this.dropKeys(); throw new VaultError("LOCKED"); }
    await this.worker!.call("verifyHeader", h); this.check(ticket);
    if (!allowRotation) requireThat(!(await this.db.rotation()), "ROTATION_PENDING");
    return h;
  }
  private async assertHeader(h: Header, ticket: number) {
    this.check(ticket);
    const current = await this.db.header();
    requireThat(current.revision === h.revision && current.generation === h.generation
      && current.keyId === h.keyId && current.lockEpoch === h.lockEpoch && current.binding === h.binding, "STALE_STATE");
  }
  private async replaceHeader(h: Header, next: Header, ticket: number) {
    await this.db.transaction("rw", this.db.meta, async () => {
      await this.assertHeader(h, ticket); await this.db.meta.put({ key: "header", value: next });
    });
    this.check(ticket);
  }
  async changePassphrase(oldSecret: string, next: string, recovery = false, profile?: Profile) {
    const ticket = this.ticket();
    return this.writer(async () => {
      const h = await this.current(ticket);
      const nextHeader = await this.kdf(() => this.worker!.call("changePassphrase", h, oldSecret, next, recovery, profile));
      this.check(ticket); await this.replaceHeader(h, nextHeader, ticket);
    });
  }
  // Reissuing after a background lock lets onboarding resume without retaining the secret on disk.
  async reissueRecovery(passphrase: string) {
    const ticket = this.ticket();
    return this.writer(async () => {
      const h = await this.current(ticket);
      const result = await this.kdf(() => this.worker!.call("newRecovery", h, passphrase));
      this.check(ticket); await this.replaceHeader(h, result.header, ticket); return result.kit;
    });
  }
  async confirmRecovery(kit: Kit) {
    const ticket = this.ticket();
    return this.writer(async () => {
      const h = await this.current(ticket);
      await this.worker!.call("verifyKit", h, kit);
      const next = await this.worker!.call("stamp", { ...h, recoveryVerified: true, revision: h.revision + 1 });
      this.check(ticket); await this.replaceHeader(h, next, ticket);
    });
  }
  /** A portable cut is one authenticated generation, never a series of racing per-store reads. */
  async exportCut<T>(kit: Kit, encode: (rows: Opened[], h: Header, guard: () => void, at: string) => Promise<T>) {
    const ticket = this.ticket();
    const guard = () => this.check(ticket);
    const { h, packets, at } = await this.writer(async () => {
      const h = await this.current(ticket);
      requireThat(h.recoveryVerified);
      await this.worker!.call("verifyKit", h, kit);
      const packets: Packet[] = [];
      let bytes = 0;
      await this.db.transaction("r", this.db.meta, this.db.packets, async () => {
        await this.assertHeader(h, ticket);
        await this.db.packets.where("generation").equals(h.generation).each(p => {
          guard(); this.assertPacket(p, h, p.purpose, p.id);
          bytes += p.ciphertext.length / 2;
          requireThat(bytes <= 64 * 1024 * 1024 && packets.length < 100000, "BACKUP_LIMIT");
          packets.push(p);
        });
      });
      return { h, packets, at: new Date().toISOString() };
    });
    const rows: Opened[] = [];
    const clear = () => { for (const r of rows) r.value = null; rows.length = 0; packets.length = 0; };
    const detach = this.onLock(clear);
    try {
      for (let i = 0; i < packets.length;) {
        guard();
        let end = i, chars = 0;
        while (end < packets.length && end < i + 32 && packets[end]!.purpose === packets[i]!.purpose &&
          chars + packets[end]!.ciphertext.length <= 1024 * 1024) chars += packets[end++]!.ciphertext.length;
        requireThat(end > i, "CORRUPT_RECORD");
        const batch = packets.slice(i, end);
        i = end;
        const values = await this.worker!.call("openBatch", batch);
        guard();
        for (const [j, value] of values.entries()) {
          const { purpose, id, revision } = batch[j]!;
          rows.push({ purpose, id, revision, value });
        }
      }
      packets.length = 0;
      const result = await encode(rows, h, guard, at);
      await this.assertHeader(h, ticket); guard();
      return result;
    } finally { clear(); detach(); }
  }
  async activateRestore() {
    const ticket = this.ticket();
    return this.writer(async () => {
      const h = await this.current(ticket);
      requireThat(h.recoveryVerified && h.staging);
      const { staging: _staging, ...live } = h;
      const activated = await this.worker!.call("stamp", { ...live, revision: h.revision + 1 });
      await this.db.transaction("rw", this.db.meta, async () => {
        await this.assertHeader(h, ticket);
        requireThat((await this.db.meta.get("restore"))?.value === "incomplete");
        await this.db.meta.put({ key: "header", value: activated });
        await this.db.meta.put({ key: "restore", value: Date.now() });
        this.check(ticket);
      });
    });
  }
  async read(purpose: Purpose, id: string): Promise<unknown | undefined> {
    uuid(id); const ticket = this.ticket();
    const h = await this.current(ticket, true);
    const p = await this.db.packets.get([h.generation, purpose, id]);
    if (!p) { await this.assertHeader(h, ticket); return undefined; }
    this.assertPacket(p, h, purpose, id);
    const value = await this.worker!.call("open", p);
    await this.assertHeader(h, ticket); return value;
  }
  private assertPacket(p: Packet, h: Header, purpose: Purpose, id: string) {
    requireThat(p.vaultId === h.vaultId && p.keyId === h.keyId && p.generation === h.generation
      && p.purpose === purpose && p.id === id, "CORRUPT_RECORD");
  }
  async saveRecord(id: string, expectedRevision: number, record: unknown, audit: unknown, operation: LocalOperation) {
    uuid(id); uuid(operation.operationId); uuid(operation.deviceId); uuid(operation.entityId);
    requireThat(operation.entityId === id && operation.schemaVersion === 1 && operation.type.length > 0
      && operation.type.length <= 80 && operation.dependencies.length <= 20
      && (operation.baseRevision === null || Number.isSafeInteger(operation.baseRevision) && operation.baseRevision >= 0));
    operation.dependencies.forEach(uuid);
    requireThat(jsonBytes(operation).length <= 12 * 1024, "PAYLOAD_TOO_LARGE");
    return this.save([
      { purpose: "records", id, expectedRevision, value: record },
      { purpose: "history", id: crypto.randomUUID(), expectedRevision: 0, value: { entityId: id, audit } },
      { purpose: "outbox", id: operation.operationId, expectedRevision: 0, value: { intent: operation, state: "queued" } },
    ]);
  }
  async saveDraft(id: string, expectedRevision: number, value: unknown) {
    return this.save([{ purpose: "drafts", id, expectedRevision, value }]);
  }
  private async save(writes: Write[]) {
    const ticket = this.ticket();
    return this.writer(async () => {
      const h = await this.current(ticket);
      return this.commit(writes, h, ticket);
    });
  }
  /** Fresh snapshot and planner run under the same writer lock as every vault mutation.
   * No IndexedDB transaction spans decryption/planning. Caller must not call another vault method
   * inside the callback. The callback's transient view is cleared on lock and on completion. */
  async transact<T>(purposes: Purpose[], planner: (view: Opened[]) =>
    Promise<{ writes: Write[]; result: T; }>, readOnly = false, addresses: Partial<Record<Purpose, Selection>> = {}): Promise<T> {
    const ticket = this.ticket();
    return this.writer(async () => {
      const h = await this.current(ticket, readOnly);
      const view: Opened[] = [];
      const clear = () => { for (const item of view) item.value = null; view.length = 0; };
      const detach = this.onLock(clear);
      try {
        for (const purpose of new Set(purposes)) {
          // Opaque packet addresses only. Selected packets undergo the same authenticated
          // decryption, writer lock, epoch/header fencing and commit checks as a full view.
          const selection = addresses[purpose];
          const selected = typeof selection === "function" ? selection(view) : selection;
          const collection = this.db.packets.where("[generation+purpose]").equals([h.generation, purpose]);
          // A large generation must not materialise all ciphertext alongside its plaintext.
          const keys = selected !== undefined ? [...new Set(selected)].map(id => { uuid(id); return [h.generation, purpose, id]; })
            : purpose === "shadow" ? await collection.primaryKeys() : undefined;
          const all = keys ? undefined : await collection.toArray();
          this.check(ticket);
          for (let offset = 0; offset < (keys?.length ?? 1); offset += 16) {
            // A full shadow scan has contiguous, ordered primary keys. Fetch each
            // range in one bounded request, then verify every expected address.
            const group = keys?.slice(offset, offset + 16);
            const packets = all ?? (selected === undefined
              ? await this.db.packets.where(":id").between(group![0]!, group![group!.length - 1]!, true, true).limit(group!.length + 1).toArray()
              : (await this.db.packets.bulkGet(group!)).filter((p): p is Packet => p !== undefined));
            if (keys && (selected === undefined || typeof selection === "function")) {
              requireThat(packets.length === Math.min(16, keys.length - offset), "CORRUPT_RECORD");
              packets.forEach((packet, i) => requireThat(packet.id === keys[offset + i]![2], "CORRUPT_RECORD"));
            }
            // Queue bounded reads to the serial worker. Waiting a browser task per packet
            // dominates long WebKit histories. Preserve order and authenticate every packet.
            for (let start = 0; start < packets.length;) {
              this.check(ticket);
              let end = start, hexChars = 0;
              while (end < packets.length && end - start < 32) {
                const packet = packets[end]!;
                this.assertPacket(packet, h, purpose, packet.id);
                requireThat(typeof packet.ciphertext === "string" && packet.ciphertext.length <= 2 * (MAX_BYTES + 16), "CORRUPT_RECORD");
                if (end > start && hexChars + packet.ciphertext.length > 1024 * 1024) break;
                hexChars += packet.ciphertext.length;
                end++;
              }
              const batch = packets.slice(start, end);
              const opened = await this.worker!.call("openBatch", batch);
              this.check(ticket);
              requireThat(opened.length === batch.length, "CORRUPT_RECORD");
              for (const [i, value] of opened.entries()) {
                const packet = batch[i]!;
                view.push({ id: packet.id, purpose, revision: packet.revision, value });
              }
              start = end;
            }
          }
        }
        const planned = await planner(view); this.check(ticket);
        requireThat(!readOnly || planned.writes.length === 0, "READ_ONLY");
        if (planned.writes.length) await this.commit(planned.writes, h, ticket);
        await this.assertHeader(h, ticket); this.check(ticket);
        return planned.result;
      } finally { clear(); detach(); }
    });
  }
  private async commit(writes: Write[], h: Header, ticket: number) {
    requireThat(h.recoveryVerified, "RECOVERY_NOT_CONFIRMED");
    requireThat(writes.length > 0 && writes.length <= 5000, "TRANSACTION_TOO_LARGE");
    // Bound preflight reads independently of the final atomic revision checks.
    for (let offset = 0; offset < writes.length; offset += 16) {
      this.check(ticket);
      const batch = writes.slice(offset, offset + 16).filter(w => w.expectedRevision !== 0);
      if (!batch.length) continue;
      const rows = await this.db.packets.bulkGet(batch.map(w => [h.generation, w.purpose, w.id]));
      for (const [i, w] of batch.entries()) {
        this.check(ticket);
        const previous = rows[i];
        requireThat((previous?.revision ?? 0) === w.expectedRevision, "REVISION_CONFLICT");
        if (previous) {
          this.assertPacket(previous, h, w.purpose, w.id);
          await this.worker!.call("open", previous); // Never silently overwrite damaged ciphertext.
        }
      }
    }
    requireThat(new Set(writes.map(w => `${w.purpose}:${w.id}`)).size === writes.length, "DUPLICATE_WRITE");
    const prepared: Packet[] = [];
    const values = writes.map(w => {
      uuid(w.id); requireThat(Number.isSafeInteger(w.expectedRevision) && w.expectedRevision >= 0);
      return jsonBytes(w.value);
    });
    requireThat(values.reduce((n, v) => n + v.length, 0) <= 8 * 1024 * 1024, "TRANSACTION_TOO_LARGE");
    try {
      // Permanent reservations survive encryption errors, CAS rejection and failed packet transactions.
      const nonces: string[] = [];
      for (let offset = 0; offset < writes.length; offset += 32) {
        this.check(ticket);
        nonces.push(...await reserveNonces(this.db, writes.slice(offset, offset + 32).map(w => `${h.keyId}:${w.purpose}`)));
      }
      for (let i = 0; i < writes.length; i++) {
        this.check(ticket); const w = writes[i]!;
        const meta: Meta = {
          format: 1, vaultId: this.vaultId, keyId: h.keyId, generation: h.generation,
          purpose: w.purpose, id: w.id, revision: w.expectedRevision + 1, schema: h.schema
        };
        prepared.push(await this.worker!.call("seal", meta, nonces[i]!, values[i]!));
      }
      await this.db.transaction("rw", this.db.meta, this.db.packets, async () => {
        await this.assertHeader(h, ticket);
        // Batch requests inside the same transaction. A later mismatch still
        // rolls back every earlier batch. Keep per-packet errors and hooks.
        for (let offset = 0; offset < prepared.length; offset += 16) {
          const batch = prepared.slice(offset, offset + 16);
          const updates = batch.filter(packet => packet.revision > 1);
          const current = updates.length ? await this.db.packets.bulkGet(updates.map(packetKey)) : [];
          this.check(ticket);
          for (const [i, packet] of updates.entries()) {
            requireThat(current[i]?.revision === packet.revision - 1, "REVISION_CONFLICT");
          }
          // add enforces expected revision zero atomically, even on a racing
          // insert. Never put over an existing packet without authenticating it.
          try {
            await Promise.all(batch.map(packet => packet.revision === 1
              ? this.db.packets.add(packet) : this.db.packets.put(packet)));
          } catch (error) {
            if ((error as Error).name === "ConstraintError") throw new VaultError("REVISION_CONFLICT");
            throw error;
          }
          this.check(ticket);
        }
        this.check(ticket);
      });
      // Callers may announce Saved on device only after this committed result.
      return { committed: true as const, revision: prepared[0]!.revision };
    } finally { values.forEach(v => v.fill(0)); }
  }
  async storageStatus(requestPersistence = false) {
    const persistent = requestPersistence ? await navigator.storage.persist() : await navigator.storage.persisted();
    const estimate = await navigator.storage.estimate();
    return { persistent, usage: estimate.usage, quota: estimate.quota };
  }
  // Bounded copy-on-write migration/rotation foundation. No arbitrary payload transformer is
  // accepted in V1; future payload schema adapters require their own reviewed implementation.
  async beginRotation(passphrase: string): Promise<Kit> {
    const ticket = this.ticket();
    return this.writer(async () => {
      const h = await this.current(ticket);
      await this.kdf(() => this.worker!.call("unlock", h, passphrase));
      const next = await this.kdf(() => this.worker!.call("create", h.vaultId, passphrase, h.passphrase.profile));
      next.header = await this.worker!.call("stamp", { ...next.header, revision: h.revision + 1, lockEpoch: h.lockEpoch });
      await this.db.transaction("rw", this.db.meta, async () => {
        await this.assertHeader(h, ticket);
        const rotation: Rotation = {
          key: "rotation", sourceGeneration: h.generation, sourceRevision: h.revision,
          target: next.header, completed: false, count: 0
        };
        await this.db.meta.add({ key: "rotation", value: rotation });
      });
      this.check(ticket); return next.kit;
    });
  }
  async resumeRotation(passphrase: string, kit: Kit, batchSize = 16) {
    requireThat(Number.isInteger(batchSize) && batchSize >= 1 && batchSize <= 32);
    const ticket = this.ticket();
    return this.writer(async () => {
      const h = await this.current(ticket, true);
      const job = await this.db.rotation(); requireThat(job, "NO_ROTATION"); validateHeader(job.target);
      requireThat(h.generation === job.sourceGeneration && h.revision === job.sourceRevision, "STALE_STATE");
      await this.kdf(() => this.worker!.call("unlock", job.target, passphrase));
      await this.worker!.call("verifyKit", job.target, kit); this.check(ticket);
      const source = await this.db.packets.where("generation").equals(h.generation).sortBy("id");
      // No product-size scalability claim: bounded batches, preserved source, complete final verification.
      const pending: Packet[] = [];
      for (const p of source) {
        const existing = await this.db.packets.get([job.target.generation, p.purpose, p.id]);
        if (!existing && pending.length < batchSize) pending.push(p);
      }
      if (pending.length) {
        const nonces = await reserveNonces(this.db, pending.map(p => `${job.target.keyId}:${p.purpose}`));
        const packets: Packet[] = [];
        for (let i = 0; i < pending.length; i++) {
          const p = pending[i]!; this.assertPacket(p, h, p.purpose, p.id); this.check(ticket);
          const value = await this.worker!.call("open", p);
          const bytes = jsonBytes(value);
          try {
            packets.push(await this.worker!.call("seal", {
              ...p, keyId: job.target.keyId,
              generation: job.target.generation
            }, nonces[i]!, bytes));
          }
          finally { bytes.fill(0); }
        }
        await this.db.transaction("rw", this.db.meta, this.db.packets, async () => {
          await this.assertHeader(h, ticket);
          await this.db.packets.bulkAdd(packets);
          await this.db.meta.put({ key: "rotation", value: { ...job, count: job.count + packets.length } });
          this.check(ticket);
        });
        return { complete: false, copied: job.count + packets.length };
      }
      const target = await this.db.packets.where("generation").equals(job.target.generation).toArray();
      requireThat(target.length === source.length, "CORRUPT_MIGRATION");
      for (const p of source) {
        const q = target.find(x => x.id === p.id && x.purpose === p.purpose);
        requireThat(q && q.revision === p.revision, "CORRUPT_MIGRATION");
        this.assertPacket(q, job.target, p.purpose, p.id);
        requireThat(JSON.stringify(await this.worker!.call("open", p)) === JSON.stringify(await this.worker!.call("open", q)), "CORRUPT_MIGRATION");
        this.check(ticket);
      }
      const next = await this.worker!.call("stamp", { ...job.target, recoveryVerified: true, lockEpoch: h.lockEpoch });
      await this.db.transaction("rw", this.db.meta, async () => {
        await this.assertHeader(h, ticket);
        await this.db.meta.put({ key: `retired:${h.keyId}`, value: h });
        await this.db.meta.put({ key: "header", value: next });
        await this.db.meta.delete("rotation");
      });
      // Old ciphertext, wrappers and reservations deliberately remain. Cleanup is separately reviewed.
      this.dropKeys(); this.channel.postMessage("lock");
      return { complete: true, copied: source.length };
    });
  }
  // If recovery-kit saving was interrupted, restart an unactivated rotation without touching source.
  async abandonRotation() {
    const ticket = this.ticket();
    return this.writer(async () => {
      const h = await this.current(ticket, true); const job = await this.db.rotation();
      requireThat(job, "NO_ROTATION");
      await this.db.transaction("rw", this.db.meta, async () => {
        await this.assertHeader(h, ticket);
        await this.db.meta.put({ key: `abandoned:${job.target.keyId}`, value: job });
        await this.db.meta.delete("rotation");
      });
      // No rows or wrappers removed; future cleanup requires explicit review.
    });
  }
  async close() {
    await this.lock(); this.closed = true; clearInterval(this.timer);
    document.removeEventListener("visibilitychange", this.visibility);
    window.removeEventListener("pagehide", this.background); window.removeEventListener("focus", this.checkIdle);
    for (const event of ["pointerdown", "keydown", "input"] as const) document.removeEventListener(event, this.activity, true);
    this.channel.close(); this.db.close(); this.listeners.clear();
  }
}
