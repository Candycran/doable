import assert from "node:assert/strict";
import { installMetrics } from "./profile.mjs";
import { origin, devices, results, record, pass, interact, returnToDevice, login, open, device, command, sync, read, edit, day } from "./acceptance.mjs";
try {
  const a = await device(), vision = crypto.randomUUID();
  await command(a, { type: "vision.create", entity_id: vision, payload: { vision: "Synthetic concurrent baseline" } }); await sync(a);
  const b = await device(), bVision = (await b.page.evaluate(() => queries.records("vision")))[0].id;
  await a.context.setOffline(true); await b.context.setOffline(true);
  await edit(a, "vision", vision, { vision: "Synthetic device A revision" });
  const parent = await edit(b, "vision", bVision, { vision: "Synthetic device B conflicting revision" });
  const childId = crypto.randomUUID();
  const child = await command(b, { type: "cycle.create", payload: { id: childId, title: "Synthetic dependent draft", mission: "", start_date: day(1), timezone: "Europe/London", identity: "builder", color: "#E24A33", vision_id: bVision } });
  const independent = await command(b, { type: "vision.create", entity_id: crypto.randomUUID(), payload: { vision: "Synthetic unrelated branch" } });
  await a.context.setOffline(false); await sync(a); await b.context.setOffline(false); await sync(b);
  const queue = await b.page.evaluate(() => queries.pending());
  assert.equal(queue.find(p => p.intent.operation_id === parent.operation_id).state, "conflict");
  assert.equal(queue.find(p => p.intent.operation_id === child.operation_id).state, "blocked_dependency");
  assert.equal(queue.find(p => p.intent.operation_id === independent.operation_id).state, "acknowledged");
  await pass("Conflicting parent preserves blocked child while independent branch commits");
  await b.page.evaluate(async ({ parent, child }) => {
    const pending = await coordinator.storage.queue(), p = pending.find(p => p.intent.operation_id === parent.operation_id);
    const credentials = await coordinator.storage.credentials();
    const c = await new syncTest.SyncTransport(syncTest.sessionCsrf).request(`/api/v1/sync/conflicts/${p.receipt.result.conflict_id}`, credentials, undefined, new AbortController().signal);
    await coordinator.prepareResolution(p.intent.operation_id, p.receipt.result.conflict_id, c.versions.server.revision, "keep_server", "Synthetic reviewed parent", null);
  }, { parent, child });
  await sync(b);
  const replacement = await b.page.evaluate(async child => {
    const original = (await coordinator.storage.queue()).find(p => p.intent.operation_id === child.operation_id);
    return coordinator.prepareResolution(child.operation_id, null, 0, "keep_local", "Synthetic explicit child supersession", original.intent.payload.command);
  }, child);
  await sync(b);
  const resolved = await b.page.evaluate(() => coordinator.storage.queue());
  assert.equal(resolved.find(p => p.intent.operation_id === replacement).state, "acknowledged");
  assert.equal(resolved.find(p => p.intent.operation_id === child.operation_id).state, "resolved_superseded");
  assert.equal(resolved.find(p => p.intent.operation_id === child.operation_id).digest, queue.find(p => p.intent.operation_id === child.operation_id).digest);
  await pass("Explicit reviewed child supersession uses a fresh UUID without changing original intent or parent");
  // A second device archives a parent while a genuinely offline child edit remains pending.
  const goal = crypto.randomUUID();
  await command(b, { type: "goal.create", cycle_id: childId, payload: { id: goal, title: "Synthetic archived parent goal", baseline: "0", target: "10", target_date: day(12, 6) } });
  await sync(b); await sync(a); await b.context.setOffline(true);
  const rejected = await edit(b, "goal", goal, { id: goal, title: "Synthetic retained rejected correction", motivation: "", baseline: "0", target: "10", unit: "", target_date: day(12, 6), active: true, reason: "Synthetic offline edit" });
  await command(a, { type: "cycle.archive", entity_id: childId, expected_revision: (await read(a, "cycle", childId)).local_revision, payload: { reason: "Synthetic concurrent archive" } });
  await sync(a); await b.context.setOffline(false); await sync(b);
  assert.equal((await b.page.evaluate(() => coordinator.storage.queue())).find(p => p.intent.operation_id === rejected.operation_id).state, "conflict");
  assert.equal((await read(b, "goal", goal)).data.title, "Synthetic retained rejected correction");
  await pass("Archived parent rejects offline child correction without deleting local evidence or resurrecting archive");
  // Long genuine command chain, not synthetic queue rows. Reset epoch while all work is pending.
  await sync(a); await a.context.setOffline(true);
  for (let i = 0; i < 110; i++) {
    if (i % 10 === 0) await record(`offline chain ${i}/110`);
    await edit(a, "vision", vision, { vision: `Synthetic long chain ${i}` });
  }
  const before = await a.page.evaluate(async () => ({ queue: (await coordinator.storage.queue()).map(p => [p.intent.operation_id, p.digest, p.state]), history: (await queries.history()).length }));
  await a.context.setOffline(false); await a.context.request.post(origin + "/synthetic-expiry");
  assert.equal(await a.page.evaluate(() => coordinator.run()), "authentication_required");
  assert.equal(await a.page.evaluate(() => vault.isUnlocked), true);
  await login(a, true); await a.context.request.post(origin + "/synthetic-epoch");
  await interact(a); const started = Date.now(); await a.page.evaluate(() => coordinator.bootstrap());
  const after = await a.page.evaluate(async () => ({ queue: (await coordinator.storage.queue()).map(p => [p.intent.operation_id, p.digest, p.state]), history: (await queries.history()).length }));
  assert.deepEqual(after.queue.map(p => p.slice(0, 2)), before.queue.map(p => p.slice(0, 2)));
  assert.ok(after.history >= before.history); assert.equal((await read(a, "vision", vision)).data.vision, "Synthetic long chain 109");
  results.measurements.push({ task: "resnapshot-with-110-pending-commands", milliseconds: Date.now() - started });
  await pass("110-operation chain and audit history survive actual session expiry, authorised reauthentication and epoch resnapshot");
  let lost = 0;
  const interrupt = async route => { if (lost++ < 2) { await route.fetch(); await route.abort("failed"); } else await route.continue(); };
  await a.context.route("**/api/v1/sync/push", interrupt);
  assert.equal(await a.page.evaluate(() => coordinator.run()), "retry_later");
  await a.context.close(); await open(a); await login(a, true);
  await a.page.evaluate(installMetrics);
  await a.context.route("**/api/v1/sync/push", interrupt); await sync(a);
  const drain = await a.page.evaluate(() => readMetrics());
  results.measurements.push({ task: "drain", ...drain });
  assert.ok(drain.times.foregroundClick?.count > 0);
  const verified = await a.page.evaluate(async () => {
    const queue = await coordinator.storage.queue();
    let matching = 0;
    for (const p of queue) {
      if (p.state === "acknowledged" && p.receipt.status === "accepted" &&
          p.receipt.operation_id === p.intent.operation_id && p.receipt.digest === p.digest &&
          await domainTest.digest(p.intent) === p.digest) matching++;
    }
    return { matching, identities: queue.map(p => [p.intent.operation_id, p.digest]) };
  });
  assert.equal(verified.matching, before.queue.length);
  assert.deepEqual(verified.identities, before.queue.map(p => p.slice(0, 2)));
  assert.equal(verified.matching, 113);
  results.measurements.push({ task: "verified-receipts", matching: verified.matching });
  await pass("Repeated post-commit response loss and browser restart recover the original chain receipts");
  // Explicit revoked-device recovery on a newly enrolled device; credentials are never copied.
  await login(a, true);
  await returnToDevice(b);
  const source = await b.page.evaluate(async () => (await coordinator.storage.credentials()).device_id);
  await a.page.evaluate(id => coordinator.revoke(id), source);
  const retained = await edit(b, "vision", bVision, { vision: "Synthetic pending work after revocation" });
  assert.equal(await b.page.evaluate(() => coordinator.run()), "authentication_required");
  const transfer = await b.page.evaluate(async id => (await coordinator.storage.queue()).find(p => p.intent.operation_id === id), retained.operation_id);
  const c = await device();
  await c.page.evaluate(async pending => {
    await vault.transact(["outbox"], async () => ({ writes: [{ purpose: "outbox", id: pending.intent.operation_id, expectedRevision: 0, value: { ...pending, state: "awaiting_enrolment" } }], result: undefined }));
  }, transfer);
  await c.page.evaluate(async ({ id, source }) => coordinator.adopt([id], "Synthetic explicit restored provenance", source), { id: retained.operation_id, source });
  await sync(c);
  const recovered = await c.page.evaluate(async id => (await coordinator.storage.queue()).find(p => p.intent.operation_id === id), retained.operation_id);
  // Concurrent long-chain edits require review rather than silent overwrite of the recovered draft.
  assert.equal(recovered.state, "conflict"); assert.equal(recovered.digest, transfer.digest);
  assert.equal((await read(b, "vision", bVision)).data.vision, "Synthetic pending work after revocation");
  await pass("Revoked device retains local access; new authorised device adopts original intent and preserves its revision conflict");
  results.complete = true;
} catch (error) { results.failure = String(error.stack).slice(0, 2500); throw error; }
finally { for (const d of devices) await d.context?.close(); await record(results.current); }
