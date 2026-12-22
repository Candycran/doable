// Actual FastAPI/PostgreSQL downloads and encrypted browser storage. Synthetic rows only.
import assert from "node:assert/strict";
import { origin, devices, results, record, pass, interact, login, device } from "./acceptance.mjs";
import { memoryMonitor } from "./memory.mjs";
import { installMetrics } from "./profile.mjs";
const stopMemory = memoryMonitor();
try {
  const d = await device();
  await d.page.evaluate(installMetrics);
  const collect = async task => results.measurements.push({ task, ...await d.page.evaluate(() => readMetrics()) });
  const initial = await d.page.evaluate(() => coordinator.storage.state());
  const staging = await d.page.evaluate(async () => {
    const event = () => ({ schema_version: 1, event_kind: "upsert", kind: "history", id: crypto.randomUUID(), revision: 1, data: { synthetic: "staging integrity" } });
    const events = [event(), event(), event()];
    const stage = { id: crypto.randomUUID(), epoch: crypto.randomUUID(), seq: 0, source: "bootstrap", count: events.length, digest: await domainTest.digest(events) };
    await Promise.all([coordinator.storage.stage(stage, 0, events.slice(0, 2)), coordinator.storage.stage(stage, 0, events.slice(0, 2))]);
    const errors = [];
    for (const action of [() => coordinator.storage.stage(stage, 1, events.slice(1)), () => coordinator.storage.stage({ ...stage, count: 4 }, 2, events.slice(2)), () => coordinator.storage.stage(stage, 0, [event(), event()])]) {
      try { await action(); errors.push("unexpected_success"); } catch (e) { errors.push(e.code); }
    }
    const before = await vault.db.packets.count();
    const reject = (_mods, _key, row) => { if (row.purpose === "control") throw new DOMException("Synthetic stage ledger quota", "QuotaExceededError"); };
    vault.db.packets.hook("updating", reject);
    try { await coordinator.storage.stage(stage, 2, events.slice(2)); errors.push("unexpected_success"); } catch (e) { errors.push(e.code); }
    finally { vault.db.packets.hook("updating").unsubscribe(reject); }
    const after = await vault.db.packets.count();
    await coordinator.storage.stage(stage, 2, events.slice(2));
    // Earlier random-address stage packets are adopted without erasure or conversion.
    const legacy = { ...stage, id: crypto.randomUUID() }, id = crypto.randomUUID();
    await vault.transact([], async () => ({ writes: [{ purpose: "shadow", id, expectedRevision: 0, value: { kind: "sync_stage", stage_id: legacy.id, source: legacy.source, epoch: legacy.epoch, seq: legacy.seq, index: 0, event: events[0] } }], result: undefined }));
    await coordinator.storage.stage(legacy, 1, events.slice(1));
    await coordinator.storage.stage(legacy, 0, events.slice(0, 1));
    let missing;
    try {
      await vault.transact(["shadow"], async () => { throw Error("Planned with missing page"); }, true,
        { shadow: () => [id, crypto.randomUUID()] });
    } catch (error) { missing = error.code; }
    return { errors, before, after, missing, legacyRetained: !!await vault.read("shadow", id) };
  });
  assert.equal(staging.missing, "CORRUPT_RECORD");
  assert.deepEqual(staging.errors, ["OVERLAPPING_STAGE_PAGE", "STAGE_CHANGED", "STAGE_PAGE_CHANGED", "STORAGE_FULL_NOT_SAVED"]);
  assert.equal(staging.before, staging.after); assert.equal(staging.legacyRetained, true);
  await pass("Concurrent/repeated stages, metadata changes, overlapping pages, ledger rollback and legacy packet adoption preserve integrity");
  for (const bytes of [1024 * 1024, 64 * 1024 * 1024]) {
    await record(`snapshot ${bytes} bytes`);
    const seeded = await d.context.request.post(origin + "/synthetic-workload", { data: { kind: "snapshot", bytes } });
    assert.ok(seeded.ok(), await seeded.text());
    await login(d, true); await interact(d);
    // Normal test-driver interaction while the long workload runs; idle policy is unchanged.
    const timer = setInterval(() => interact(d).catch(() => {}), 10000);
    let pages = 0, pageMax = 0, activation = 0, downloadMs = 0;
    const observe = async route => {
      const requestStart = performance.now();
      const response = await route.fetch(); const body = await response.body();
      downloadMs += performance.now() - requestStart;
      pages++; pageMax = Math.max(pageMax, body.length);
      if (pages % 32 === 0) await record(`snapshot ${bytes} bytes: downloaded ${pages} pages`);
      await route.fulfill({ response, body });
    };
    await d.context.route("**/api/v1/sync/bootstrap/page?*", observe);
    await d.page.evaluate(() => readMetrics());
    const started = Date.now();
    try {
      activation = await d.page.evaluate(async () => {
        const activate = coordinator.storage.activate.bind(coordinator.storage); let duration;
        coordinator.storage.activate = async (...args) => { const start = performance.now(); await activate(...args); duration = performance.now() - start; };
        try { await coordinator.bootstrap(); return duration; } finally { coordinator.storage.activate = activate; }
      });
    } finally { clearInterval(timer); await d.context.unroute("**/api/v1/sync/bootstrap/page?*", observe); }
    assert.ok(pageMax <= 256 * 1024);
    await collect("bootstrap-" + bytes);
    const retained = await d.page.evaluate(async () => { const start = performance.now(); const count = (await queries.records("vision")).length; return { count, queryMilliseconds: performance.now() - start, packets: await vault.db.packets.count(), storage: await vault.storageStatus(), heap: performance.memory?.usedJSHeapSize ?? null }; });
    results.measurements.push({ task: "snapshot", bytes, milliseconds: Date.now() - started, activationMilliseconds: activation, downloadMs, pages, maximumPageBytes: pageMax, ...retained });
    await collect("query-" + bytes);
    assert.ok(retained.count > 0);
    await pass(`${bytes}-byte snapshot activates with bounded pages and retained earlier staging`);
  }
  const before = await d.page.evaluate(() => coordinator.storage.state());
  // Reuse the exact fully staged maximum snapshot, failing its activation transaction.
  // Avoid a second identical server materialisation; the same complete validation still runs.
  const interaction = setInterval(() => interact(d).catch(() => {}), 10000);
  let failed;
  try { failed = await d.page.evaluate(async () => {
    const state = await coordinator.storage.state(), credentials = await coordinator.storage.credentials();
    const { stage } = await vault.read("control", state.base_stage);
    const reject = (_mods, _key, row) => { if (row.purpose === "control" && row.id === "dbb503b3-2845-4871-8c46-bdf2be6ff031") throw new DOMException("Synthetic full storage", "QuotaExceededError"); };
    vault.db.packets.hook("updating", reject);
    try { await coordinator.storage.activate(stage, state.applied_cursor, credentials); return "unexpected_success"; } catch (e) { return e.code; }
    finally { vault.db.packets.hook("updating").unsubscribe(reject); credentials.device_secret = ""; }
  }); } finally { clearInterval(interaction); }
  assert.equal(failed, "STORAGE_FULL_NOT_SAVED");
  assert.deepEqual(await d.page.evaluate(() => coordinator.storage.state()), before);
  assert.ok(await d.page.evaluate(async () => (await queries.records("vision")).length > 0));
  await pass("Maximum snapshot activation quota failure preserves prior records and applied cursor");
  await login(d, true); await interact(d);
  const group = await d.context.request.post(origin + "/synthetic-workload", { data: { kind: "group" } });
  assert.ok(group.ok()); assert.equal((await group.json()).bytes, 8 * 1024 * 1024);
  const started = Date.now();
  const timer = setInterval(() => interact(d).catch(() => {}), 10000);
  try { assert.equal(await d.page.evaluate(() => coordinator.run()), "completed"); } finally { clearInterval(timer); }
  assert.equal((await d.page.evaluate(() => coordinator.storage.state())).applied_seq, before.applied_seq + 1);
  results.measurements.push({ task: "8-MiB-group-with-retained-maximum-snapshots", milliseconds: Date.now() - started });
  assert.notEqual((await d.page.evaluate(() => coordinator.storage.state())).base_stage, initial.base_stage);
  await pass("Exact 8-MiB PostgreSQL group reconciles over retained maximum snapshot history");
  const edits = await d.page.evaluate(async count => {
    const rows = await queries.records("vision");
    const samples = [];
    readMetrics();
    for (let i = 0; i < count; i++) {
      const row = rows[Math.floor(i * rows.length / count)];
      const start = performance.now();
      const result = await domain.execute({ command_id: crypto.randomUUID(), type: "vision.edit", entity_id: row.id, expected_revision: row.local_revision, payload: { vision: "Synthetic retained-history pending edit" } });
      samples.push({ milliseconds: performance.now() - start, ...readMetrics() });
      if (result.local_revision !== row.local_revision + 1) throw Error("Unexpected edit revision");
    }
    const pending = await coordinator.storage.queue();
    if (pending.filter(p => p.intent.operation_type === "vision.edit").length !== count) throw Error("Missing pending edit");
    return samples;
  }, process.env.DOABLE_PROFILE === "after" ? 20 : 1);
  results.measurements.push({ task: "local-command-with-retained-maximum-snapshots", milliseconds: edits[0].milliseconds });
  for (const sample of edits) results.measurements.push({ task: "edit", ...sample });
  await record("retained-history edit measured");
  // Independent lower-layer boundary fixtures exercise early rejection, not API promises.
  for (const mib of [8, 64]) {
    await record(`client ${mib}-MiB plus one byte rejection`); await interact(d);
    const timer = setInterval(() => interact(d).catch(() => {}), 10000);
    let checked;
    try { checked = await d.page.evaluate(async mib => {
      const v = new vaultTest.Vault(crypto.randomUUID());
      const phrase = "synthetic separate limit fixture meadow cobalt lantern";
      const kit = await v.create(phrase); await v.confirmRecovery(kit);
      const storage = new syncTest.SyncStorage(v), marker = crypto.randomUUID();
      await v.saveDraft(marker, 0, { synthetic: "preserve before rejected stage" });
      const count = mib * 16 + 1;
      const events = Array.from({ length: count }, () => ({ schema_version: 1, event_kind: "upsert", kind: "history", id: crypto.randomUUID(), revision: 1, data: { synthetic: "" } }));
      const size = mib * 1024 * 1024 + 1;
      let remaining = size - new TextEncoder().encode(domainTest.canonical(events)).length;
      for (const [i, event] of events.entries()) { const width = Math.floor(remaining / (count - i)); event.data.synthetic = "x".repeat(width); remaining -= width; }
      const stage = { id: crypto.randomUUID(), epoch: crypto.randomUUID(), seq: 1, source: mib === 8 ? "group" : "bootstrap", count, digest: await domainTest.digest(events) };
      let error;
      try { for (let i = 0; i < count; i += 3) await storage.stage(stage, i, events.slice(i, i + 3)); }
      catch (e) { error = e.code; }
      const bytes = await v.transact(["shadow"], async view => ({ writes: [], result: 1 + view.reduce((n, p) => n + new TextEncoder().encode(domainTest.canonical(p.value.events)).length - 1, 0) }), true);
      const markerValue = await v.read("drafts", marker);
      await v.close();
      return { error, bytes, markerValue };
    }, mib); } finally { clearInterval(timer); }
    assert.equal(checked.error, "STAGE_TOO_LARGE"); assert.ok(checked.bytes <= mib * 1024 * 1024);
    assert.equal(checked.markerValue.synthetic, "preserve before rejected stage");
    await pass(`${mib}-MiB plus one byte is rejected during staging while existing encrypted records survive`);
  }
  results.complete = true;
} catch (error) { results.failure = String(error.stack).slice(0, 2500); throw error; }
finally { results.memory = stopMemory(); for (const d of devices) await d.context?.close(); await record(results.current); }
