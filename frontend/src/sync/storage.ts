/** Staging is invisible until a single encrypted activation/cursor transaction commits. */
import { Vault, Write } from "../vault/vault";
import { hex, utf8 } from "../vault/format";
import { canonical, check, Pending, SyncReceipt, SYNC_CREDENTIALS, uuid5, validateReceipt } from "../domain/contracts";
import { Activation, activeEvents, pageRanges, project, ServerEvent, stageEvents, StageRecord, SyncState, SYNC_STATE, validateEvent, View } from "../domain/server-state";
import { Credentials } from "./transport";
import { identifier } from "../domain/validation";
export type Stage = { id: string; source: "bootstrap" | "group" | "ack"; epoch: string; seq: number; count: number; digest: string; };
type StageLedger = { kind: "sync_staging"; stage: Stage; pages: { id: string; index: number; count: number; bytes: number; }[]; };
const put = (view: View, purpose: Write["purpose"], id: string, value: unknown): Write => ({ purpose, id, expectedRevision: view.find(p => p.purpose === purpose && p.id === id)?.revision ?? 0, value });
export const RESTORE = "dbb503b3-4845-4871-8c46-bdf2be6ff031";
export type Restore = { required: boolean; owner: string; source: string; };
export class SyncStorage {
  constructor(readonly vault: Vault) { }
  async credentials() { return this.vault.transact(["control"], async view => ({ writes: [], result: view.find(p => p.id === SYNC_CREDENTIALS)?.value as Credentials | undefined }), true); }
  async bind(credentials: Credentials) {
    identifier(credentials.owner_id); identifier(credentials.device_id);
    await this.vault.transact(["control"], async view => {
      const old = view.find(p => p.id === SYNC_CREDENTIALS)?.value as Credentials | undefined;
      const state = view.find(p => p.id === SYNC_STATE)?.value as SyncState | undefined;
      check(!old && (!state || state.owner_id === credentials.owner_id), "EXPLICIT_DEVICE_RECOVERY_REQUIRED");
      check(credentials.protocol_version === 1 && /^[A-Za-z0-9_-]{43}$/.test(credentials.device_secret), "INVALID_ENROLMENT");
      const writes = [put(view, "control", SYNC_CREDENTIALS, credentials)];
      const restore = view.find(p => p.id === RESTORE)?.value as Restore | undefined;
      if (restore?.required) {
        check(state && state.owner_id === restore.owner && restore.owner === credentials.owner_id &&
          state.device_id === restore.source && credentials.device_id !== restore.source, "OWNER_BINDING_MISMATCH");
        writes.push(put(view, "control", SYNC_STATE, { ...state, device_id: credentials.device_id }));
      }
      return { writes, result: undefined };
    });
  }
  async state() { return this.vault.transact(["control"], async view => ({ writes: [], result: view.find(p => p.id === SYNC_STATE)?.value as SyncState | undefined }), true, { control: [SYNC_STATE] }); }
  async queue() { return this.vault.transact(["outbox"], async view => ({ writes: [], result: view.map(p => p.value as Pending) }), true); }
  async mark(id: string, state: Pending["state"], receipt?: SyncReceipt) {
    await this.vault.transact(["outbox"], async view => {
      const packet = view.find(p => p.id === id); check(packet, "OPERATION_MISSING"); const value = packet.value as Pending;
      check(!["acknowledged", "conflict", "rejected", "resolved_superseded"].includes(value.state), "TERMINAL_OPERATION");
      if (receipt) check(receipt.operation_id === id && receipt.digest === value.digest, "RECEIPT_IDENTITY_MISMATCH");
      return { writes: [put(view, "outbox", id, { ...value, state, blocked_by: receipt?.result.blocked_by ?? value.blocked_by, receipt: receipt ?? value.receipt })], result: undefined };
    }, false, { outbox: [id] });
  }
  async stage(stage: Stage, start: number, items: ServerEvent[]) {
    identifier(stage.id); identifier(stage.epoch);
    check(["bootstrap", "group", "ack"].includes(stage.source) && Number.isSafeInteger(stage.seq) && stage.seq >= 0 && Number.isSafeInteger(stage.count) && stage.count >= 0 && (stage.source === "bootstrap" || stage.count <= 5000) && /^[0-9a-f]{64}$/.test(stage.digest), "INVALID_STAGE");
    check(Array.isArray(items) && items.length <= 64 && Number.isSafeInteger(start) && start >= 0 && start + items.length <= stage.count, "INVALID_STAGE_PAGE");
    for (const event of items) { validateEvent(event); check(new TextEncoder().encode(canonical(event)).length <= 64 * 1024, "EVENT_TOO_LARGE"); }
    // Reserve room for page metadata within the existing 256 KiB encrypted packet limit.
    const pageBytes = utf8(canonical(items)).length;
    check(pageBytes <= 248 * 1024, "PAGE_TOO_LARGE");
    let cancelled = false;
    const detach = this.vault.onLock(() => { cancelled = true; });
    try {
      const pageId = await uuid5(`sync-page:${stage.id}:${start}`);
      check(!cancelled, "SYNC_LOCKED");
      const known = await this.vault.read("control", stage.id) as StageLedger | undefined;
      check(!cancelled, "SYNC_LOCKED");
      // Earlier B.3 random-address pages remain readable. Scan them once when adopting
      // an old stage; subsequent pages use an encrypted ledger and opaque page addresses.
      await this.vault.transact(["shadow", "control"], async view => {
        check(!cancelled, "SYNC_LOCKED");
        const ledger = view.find(p => p.purpose === "control" && p.id === stage.id)?.value as StageLedger | undefined;
        check(!ledger || ledger.kind === "sync_staging" && canonical(ledger.stage) === canonical(stage), "STAGE_CHANGED");
        const pages = ledger?.pages ?? view.filter(p => p.purpose === "shadow" && (p.value as StageRecord).stage_id === stage.id).map(p => {
          const row = p.value as StageRecord;
          check(row.source === stage.source && row.epoch === stage.epoch && row.seq === stage.seq, "STAGE_CHANGED");
          return { id: p.id, index: row.index, count: stageEvents(row).length, bytes: new TextEncoder().encode(canonical(stageEvents(row))).length };
        });
        const prior = pages.find(p => p.index === start);
        if (prior) {
          const packet = view.find(p => p.purpose === "shadow" && p.id === prior.id); check(packet, "INCOMPLETE_STAGE");
          check(canonical(stageEvents(packet.value as StageRecord)) === canonical(items), "STAGE_PAGE_CHANGED"); return { writes: [], result: undefined };
        }
        check(pages.every(p => p.index + p.count <= start || p.index >= start + items.length), "OVERLAPPING_STAGE_PAGE");
        if (!items.length) return { writes: [], result: undefined };
        const bytes = 1 + pages.reduce((size, p) => size + p.bytes - 1, 0) + pageBytes - 1;
        check(bytes <= (stage.source === "bootstrap" ? 64 : 8) * 1024 * 1024, "STAGE_TOO_LARGE");
        const value: StageRecord = { kind: "sync_stage", stage_id: stage.id, source: stage.source, epoch: stage.epoch, seq: stage.seq, index: start, events: items };
        const next: StageLedger = { kind: "sync_staging", stage, pages: [...pages, { id: pageId, index: start, count: items.length, bytes: pageBytes }] };
        return { writes: [{ purpose: "shadow", id: pageId, expectedRevision: 0, value }, put(view, "control", stage.id, next)], result: undefined };
      }, false, known ? { control: [stage.id], shadow: [known.pages.find(p => p.index === start)?.id ?? pageId] } : { control: [stage.id] });
    } finally { detach(); }
  }
  private async complete(view: View, stage: Stage) {
    const records = view.filter(p => p.purpose === "shadow" && (p.value as StageRecord).stage_id === stage.id).map(p => p.value as StageRecord).sort((a, b) => a.index - b.index);
    let index = 0;
    const events: ServerEvent[] = [];
    for (const record of records) {
      const page = stageEvents(record);
      check(record.index === index && page.length > 0 && page.length <= 64 && record.epoch === stage.epoch && record.seq === stage.seq && record.source === stage.source, "INCOMPLETE_STAGE");
      events.push(...page); index += page.length;
    }
    check(index === stage.count, "INCOMPLETE_STAGE");
    // Hash the exact canonical flat array once. Yield between bounded groups of pages.
    const limit = (stage.source === "bootstrap" ? 64 : 8) * 1024 * 1024;
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 2;
    try {
      for (const record of records) {
        const chunk = utf8(canonical(stageEvents(record)).slice(1, -1));
        size += chunk.length + (chunks.length ? 1 : 0);
        chunks.push(chunk);
        check(size <= limit, "STAGE_TOO_LARGE");
        if (chunks.length % 8 === 0) {
          await new Promise(resolve => setTimeout(resolve, 0));
          check(view.length, "SYNC_LOCKED");
        }
      }
      const bytes = new Uint8Array(size);
      try {
        let offset = 0;
        bytes[offset++] = 91;
        for (const chunk of chunks) {
          if (offset > 1) bytes[offset++] = 44;
          bytes.set(chunk, offset); offset += chunk.length;
        }
        bytes[offset] = 93;
        check(hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))) === stage.digest, "STAGE_DIGEST_MISMATCH");
      } finally { bytes.fill(0); }
    } finally { for (const chunk of chunks) chunk.fill(0); }
    return events;
  }
  async activate(stage: Stage, cursor: string, credentials: Credentials) {
    await this.vault.transact(["control", "aliases", "shadow"], async view => {
      const events = await this.complete(view, stage);
      const previous = view.find(p => p.id === SYNC_STATE)?.value as SyncState | undefined;
      check(!previous || previous.owner_id === credentials.owner_id && previous.device_id === credentials.device_id, "OWNER_BINDING_MISMATCH");
      if (stage.source === "bootstrap" && previous?.epoch === stage.epoch) check(stage.seq >= previous.applied_seq, "STALE_BOOTSTRAP");
      if (stage.source === "group") check(previous && previous.epoch === stage.epoch && stage.seq === previous.applied_seq + 1, "CURSOR_SEQUENCE_GAP");
      project([...(stage.source === "bootstrap" ? [] : activeEvents(view)), ...events.map(event => ({ event, seq: stage.seq }))], view);
      const state: SyncState = {
        protocol_version: 1, owner_id: credentials.owner_id, device_id: credentials.device_id, epoch: stage.epoch, applied_cursor: cursor, applied_seq: stage.seq,
        base_pages: stage.source === "bootstrap" ? pageRanges(view, stage.id) : previous!.base_pages ?? null,
        base_stage: stage.source === "bootstrap" ? stage.id : previous!.base_stage, base_seq: stage.source === "bootstrap" ? stage.seq : previous!.base_seq
      };
      const writes = [put(view, "control", SYNC_STATE, state)];
      if (stage.source === "group") writes.push(put(view, "control", crypto.randomUUID(), { kind: "sync_activation", pages: pageRanges(view, stage.id), stage_id: stage.id, source: "group", epoch: stage.epoch, seq: stage.seq, operation_id: null } satisfies Activation));
      return { writes, result: undefined };
    });
  }
  async acknowledge(receipt: SyncReceipt, stage?: Stage, conflict?: unknown) {
    validateReceipt(receipt);
    // Resolve the original from authenticated intent for supersession. Ordinary
    // receipts need only their own outbox row. Audit/conflict writes are inserts.
    const addresses = receipt.result.resolution ? {} : { outbox: [receipt.operation_id] };
    await this.vault.transact(["outbox", "control", "aliases", "shadow"], async view => {
      const packet = view.find(p => p.purpose === "outbox" && p.id === receipt.operation_id); check(packet, "OPERATION_MISSING"); const pending = packet.value as Pending;
      check(pending.digest === receipt.digest, "RECEIPT_IDENTITY_MISMATCH");
      if (["acknowledged", "conflict", "rejected"].includes(pending.state)) { check(canonical(pending.receipt) === canonical(receipt), "TERMINAL_RECEIPT_CHANGED"); return { writes: [], result: undefined }; }
      const writes: Write[] = [];
      const mapping = receipt.result.primary;
      if (receipt.status === "accepted" && mapping?.local_id) {
        const old = view.find(p => p.purpose === "aliases" && (p.value as { local_id: string; }).local_id === mapping.local_id);
        check(old, "ALIAS_MISSING"); const alias = old.value as { canonical_id: string | null; };
        check(!alias.canonical_id || alias.canonical_id === mapping.id, "ALIAS_CHANGED");
        const value = { ...old.value as object, canonical_id: mapping.id, server_revision: mapping.revision };
        writes.push(put(view, "aliases", old.id, value)); old.value = value;
      }
      if (stage) {
        const events = await this.complete(view, stage);
        check(receipt.status === "accepted" && receipt.result.group?.digest === stage.digest && receipt.result.group.seq === stage.seq && receipt.result.group.epoch === stage.epoch, "RECEIPT_STAGE_MISMATCH");
        project([...activeEvents(view), ...events.map(event => ({ event, seq: stage.seq }))], view);
        writes.push(put(view, "control", crypto.randomUUID(), { kind: "sync_activation", pages: pageRanges(view, stage.id), stage_id: stage.id, source: "ack", epoch: stage.epoch, seq: stage.seq, operation_id: receipt.operation_id } satisfies Activation));
      } else check(!receipt.result.group, "RECEIPT_GROUP_REQUIRED");
      const state = receipt.status === "accepted" ? "acknowledged" : receipt.status === "blocked" ? "blocked_dependency" : receipt.status === "awaiting_declaration" ? "awaiting_declaration" : receipt.status;
      writes.push(put(view, "outbox", packet.id, { ...pending, state, receipt, blocked_by: receipt.result.blocked_by ?? [] }));
      if (receipt.status === "accepted" && receipt.result.resolution) {
        const command = (pending.intent.payload as { command: { original_operation_id: string; }; }).command;
        const original = view.find(p => p.purpose === "outbox" && p.id === command.original_operation_id); check(original, "RESOLUTION_ORIGINAL_MISSING");
        writes.push(put(view, "outbox", original.id, { ...original.value as Pending, state: "resolved_superseded" }));
      }
      writes.push(put(view, "history", crypto.randomUUID(), { kind: "sync_receipt", receipt, operation_id: packet.id }));
      if (conflict) writes.push(put(view, "conflicts", crypto.randomUUID(), { operation_id: packet.id, receipt, conflict, local_intent: pending.intent }));
      // Local record packets are deliberately untouched: later edits retain their own intent/revision.
      return { writes, result: undefined };
    }, false, addresses);
  }
}
