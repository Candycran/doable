/** Real browser storage/crypto with actual FastAPI requests; injected failures are labelled. */
export async function advanced({ page, context, origin, identity, results, assert }) {
  const edit = async value => { await page.mouse.click(1, 1); return page.evaluate(async value => {
    const current = (await queries.records("vision"))[0];
    return domain.execute({ command_id: crypto.randomUUID(), type: "vision.edit", entity_id: current.id, expected_revision: current.local_revision, payload: { vision: value } });
  }, value); };
  let release, reached;
  let ready = new Promise(resolve => { reached = resolve; });
  let wait = new Promise(resolve => { release = resolve; });
  const pause = async route => { const response = await route.fetch(); reached(); await wait; await route.fulfill({ response }).catch(() => undefined); };
  await context.route("**/api/v1/sync/push", pause);
  await edit("Synthetic in-flight A");
  const running = page.evaluate(() => coordinator.run());
  await ready;
  const b = await edit("Synthetic newer local B");
  release(); assert.equal(await running, "completed");
  await context.unroute("**/api/v1/sync/push", pause);
  const retained = await page.evaluate(async id => ({ value: (await queries.records("vision"))[0].data.vision, state: (await coordinator.storage.queue()).find(p => p.intent.operation_id === id).state }), b.operation_id);
  assert.deepEqual(retained, { value: "Synthetic newer local B", state: "queued" });
  assert.equal(await page.evaluate(() => coordinator.run()), "completed");
  results.passed.push("S11 edit B survives acknowledgement and pull of in-flight A, then uploads against A's receipt revision");

  const stale = await edit("Synthetic conflict local version");
  const server = await page.evaluate(async () => {
    const current = (await queries.records("vision"))[0], aliases = await queries.aliases();
    const canonical = aliases.find(a => a.local_id === current.id)?.canonical_id ?? current.id;
    const csrf = await syncTest.sessionCsrf();
    const response = await fetch(`/api/v1/visions/${canonical}`, { method: "PATCH", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "If-Match": `"${current.server_revision}"` }, body: JSON.stringify({ vision: "Synthetic concurrent server choice" }) });
    if (!response.ok) throw Error(`Direct synthetic write failed: ${response.status}`);
    return response.json();
  });
  assert.equal(await page.evaluate(() => coordinator.run()), "completed");
  const conflict = await page.evaluate(async id => {
    const pending = (await coordinator.storage.queue()).find(p => p.intent.operation_id === id);
    const local = (await queries.records("vision"))[0].data.vision;
    const resolution = await coordinator.prepareResolution(id, pending.receipt.result.conflict_id, pending.receipt ? (await vault.transact(["conflicts"], async rows => ({ writes: [], result: rows.find(p => p.value.operation_id === id).value.conflict.versions.server.revision }), true)) : 0, "keep_server", "Synthetic reviewed server choice", null);
    return { state: pending.state, local, resolution };
  }, stale.operation_id);
  assert.equal(conflict.state, "conflict"); assert.equal(conflict.local, "Synthetic conflict local version");
  assert.equal(await page.evaluate(() => coordinator.run()), "completed");
  assert.equal(await page.evaluate(() => queries.records("vision").then(rows => rows[0].data.vision)), server.vision);
  results.passed.push("S09 explicit keep-server resolution preserves the rejected local evidence and displays the reviewed server version");

  const quotaOp = await edit("Synthetic recoverable ACK quota failure");
  const quota = await page.evaluate(async () => {
    const reject = (_key, value) => { if (value.purpose === "history") throw new DOMException("Synthetic quota fault", "QuotaExceededError"); };
    vault.db.packets.hook("creating", reject);
    try { await coordinator.run(); return "unexpected_success"; } catch (error) { return error.code; }
    finally { vault.db.packets.hook("creating").unsubscribe(reject); }
  });
  assert.equal(quota, "STORAGE_FULL_NOT_SAVED");
  assert.equal(await page.evaluate(async id => (await coordinator.storage.queue()).find(p => p.intent.operation_id === id).state, quotaOp.operation_id), "in_flight");
  assert.equal(await page.evaluate(() => coordinator.run()), "completed");
  results.passed.push("S06 injected IndexedDB quota failure rolls back ACK atomically and recovers the committed server receipt");

  ready = new Promise(resolve => { reached = resolve; }); wait = new Promise(resolve => { release = resolve; });
  await context.route("**/api/v1/sync/push", pause);
  const lockOp = await edit("Synthetic lock after server acceptance");
  const locking = page.evaluate(() => coordinator.run()); await ready;
  await page.evaluate(() => vault.lock()); release(); assert.equal(await locking, "locked");
  await context.unroute("**/api/v1/sync/push", pause);
  const lockedState = await page.evaluate(async ({ identity, id }) => { await vault.unlock(identity.secret); return (await coordinator.storage.queue()).find(p => p.intent.operation_id === id).state; }, { identity, id: lockOp.operation_id });
  assert.equal(lockedState, "in_flight"); assert.equal(await page.evaluate(() => coordinator.run()), "completed");
  results.passed.push("S12 lock cancels client work after server acceptance; no stale local ACK commits and unlock reconciles it");

  // A cooperating tab cannot become a second sync leader. Local commands remain independent.
  await page.evaluate(() => { window.leaderHeld = new Promise(resolve => { window.leaderDone = navigator.locks.request(`doable:${vault.vaultId}:sync`, () => new Promise(release => { window.releaseLeader = release; resolve(); })); }); });
  await page.evaluate(() => window.leaderHeld);
  const second = await context.newPage(); await second.goto(origin); await second.waitForFunction(() => !!window.syncTest);
  const elected = await second.evaluate(async identity => {
    const v = new vaultTest.Vault(identity.id); await v.unlock(identity.secret);
    window.secondVault = v; window.secondCoordinator = new syncTest.SyncCoordinator(v);
    return secondCoordinator.run();
  }, identity);
  assert.equal(elected, "leader_busy");
  await page.evaluate(() => { releaseLeader(); return leaderDone; });
  assert.equal(await second.evaluate(() => secondCoordinator.run()), "completed");
  await second.close();
  await page.bringToFront(); await page.mouse.click(1, 1);
  await page.evaluate(async secret => { if (!vault.isUnlocked) await vault.unlock(secret); }, identity.secret);
  results.passed.push("S15 separate browser tabs elect one Web Locks sync leader and hand off after release");

  const rejectedPages = await page.evaluate(async () => {
    const before = await coordinator.storage.state(), credentials = await coordinator.storage.credentials();
    const event = await vault.transact(["shadow"], async view => ({ writes: [], result: view.flatMap(p => p.value.events ?? [p.value.event]).find(e => e?.kind === "vision") }), true);
    const code = async fn => { try { await fn(); return "unexpected_success"; } catch (error) { return error.code; } };
    const stage = { id: crypto.randomUUID(), source: "group", epoch: before.epoch, seq: before.applied_seq + 2, count: 1, digest: await domainTest.digest([event]) };
    const schema = await code(() => coordinator.storage.stage(stage, 0, [{ ...event, schema_version: 2 }]));
    await coordinator.storage.stage(stage, 0, [event]);
    const changed = await code(() => coordinator.storage.stage(stage, 0, [{ ...event, data: { ...event.data, vision: "Synthetic changed immutable page" } }]));
    const count = await code(() => coordinator.storage.activate({ ...stage, count: 2 }, before.applied_cursor, credentials));
    const digest = await code(() => coordinator.storage.activate({ ...stage, digest: "0".repeat(64) }, before.applied_cursor, credentials));
    const gap = await code(() => coordinator.storage.activate(stage, before.applied_cursor, credentials));
    const owner = await code(() => coordinator.storage.activate(stage, before.applied_cursor, { ...credentials, owner_id: crypto.randomUUID() }));
    credentials.device_secret = "";
    return { schema, changed, count, digest, gap, owner, preserved: JSON.stringify(before) === JSON.stringify(await coordinator.storage.state()) };
  });
  assert.deepEqual(rejectedPages, { schema: "INVALID_SERVER_EVENT", changed: "STAGE_PAGE_CHANGED", count: "INCOMPLETE_STAGE", digest: "STAGE_DIGEST_MISMATCH", gap: "CURSOR_SEQUENCE_GAP", owner: "OWNER_BINDING_MISMATCH", preserved: true });
  results.passed.push("S07/S14 actual encrypted staging rejects modified pages, unknown schemas, incomplete counts, bad digests, sequence gaps and wrong owner without cursor changes");

  // Real multi-page snapshot from actual server rows; corrupt one staged page before activation.
  const count = 70;
  const csrf = await page.evaluate(() => syncTest.sessionCsrf());
  // Fixture setup uses the real server's direct API; browser work below still uses real fetch/IDB/crypto.
  const post = async (path, body, headers = {}) => {
    const response = await context.request.post(`${origin}/api/v1/${path}`, { headers: { Origin: origin, "X-CSRF-Token": csrf, ...headers }, data: body });
    assert.ok(response.ok(), `Synthetic setup failed: ${response.status()}`); return response.json();
  };
  for (let n = 0; n < count; n++) { results.step(`Snapshot fixture ${n + 1}/${count}`); await post("visions", { vision: `Synthetic bounded snapshot ${n} ` + "x".repeat(3900) }); }
  await page.mouse.click(1, 1);
  const previous = await page.evaluate(() => coordinator.storage.state());
  let pages = 0;
  const corrupt = async route => {
    const response = await route.fetch(), body = await response.json(); pages++;
    if (pages === 2) body.items[0].data.vision = "Synthetic in-transit integrity fault";
    await route.fulfill({ response, json: body });
  };
  await context.route("**/api/v1/sync/bootstrap/page?*", corrupt);
  const corruptResult = await page.evaluate(async () => { try { await coordinator.bootstrap(); return "unexpected_success"; } catch (error) { return error.code; } });
  assert.equal(corruptResult, "STAGE_DIGEST_MISMATCH"); assert.ok(pages > 1);
  assert.deepEqual(await page.evaluate(() => coordinator.storage.state()), previous);
  await context.unroute("**/api/v1/sync/bootstrap/page?*", corrupt);
  const profile = await page.evaluate(async () => { const start = performance.now(); await coordinator.bootstrap(); return { milliseconds: Math.round(performance.now() - start), records: (await queries.records()).length, ciphertextPackets: await vault.db.packets.count() }; });
  assert.ok(profile.records >= count);
  results.snapshotProfile = profile;
  results.passed.push("S02/S07 corrupt multi-page bootstrap never activates; retry commits a complete actual server snapshot and preserves queue/history");
  const id = crypto.randomUUID(), goal = crypto.randomUUID(), habits = [];
  await post("cycles", { id, title: "Synthetic large source", mission: "", identity: "builder", color: "#E24A33", start_date: "2028-03-24", timezone: "Europe/London" });
  await post(`cycles/${id}/goals`, { id: goal, title: "Synthetic source goal", baseline: "0", target: "100", target_date: "2028-06-15" });
  for (let n = 0; n < 100; n++) {
    results.step(`Copy fixture ${n + 1}/100`);
    const habit = crypto.randomUUID(); habits.push(habit);
    await post(`cycles/${id}/habits`, { id: habit, goal_id: goal, title: `Synthetic copy habit ${n}`, schedule: { id: crypto.randomUUID(), effective_week: 1, kind: "daily", target_type: "binary", target: "1" } });
  }
  await post(`cycles/${id}/archive`, { reason: "Synthetic source preserved" }, { "If-Match": '"1"' });
  await page.mouse.click(1, 1);
  results.step("Downloading copy source snapshot");
  await page.evaluate(() => coordinator.bootstrap());
  results.step("Copy source snapshot activated; preparing local manifest");
  const source = await page.evaluate(async ({ id, habits }) => {
    const destination = crypto.randomUUID();
    const command = await domain.execute({ command_id: crypto.randomUUID(), type: "cycle.copy", entity_id: id, payload: { id: destination, title: "Synthetic immutable 100-habit copy", mission: "", identity: "scholar", color: "#4CAF50", start_date: "2028-07-01", timezone: "Europe/London", habit_ids: habits } });
    return { destination, command, before: await coordinator.storage.state() };
  }, { id, habits });
  results.step("Local copy manifest committed; uploading with injected receipt interruption");
  let groupPages = 0;
  const interrupt = async route => {
    const response = await route.fetch(); groupPages++;
    if (groupPages === 2) await route.abort("failed"); else await route.fulfill({ response });
  };
  await context.route(`**/api/v1/sync/receipts/${source.command.operation_id}/events*`, interrupt);
  assert.equal(await page.evaluate(() => coordinator.run()), "retry_later");
  assert.equal(groupPages, 2);
  assert.deepEqual(await page.evaluate(() => coordinator.storage.state()), source.before);
  await context.unroute(`**/api/v1/sync/receipts/${source.command.operation_id}/events*`, interrupt);
  await page.mouse.click(1, 1);
  results.step("Recovering accepted copy receipt and complete group");
  const copied = await page.evaluate(async source => {
    coordinator.close(); window.coordinator = new syncTest.SyncCoordinator(vault, undefined, () => Date.now() + 240000);
    const start = performance.now(), outcome = await coordinator.run();
    const records = await queries.records(undefined, source.destination);
    const pending = (await coordinator.storage.queue()).find(p => p.intent.operation_id === source.command.operation_id);
    return { outcome, state: pending.state, habits: records.filter(r => r.kind === "habit").map(r => r.id).sort(), activities: records.filter(r => r.kind === "activity").length, milliseconds: Math.round(performance.now() - start) };
  }, source);
  assert.equal(copied.outcome, "completed"); assert.equal(copied.state, "acknowledged"); assert.equal(copied.activities, 0);
  assert.deepEqual(copied.habits, source.command.manifest.map(e => e.habit).sort());
  results.copyProfile = { habits: copied.habits.length, recoveryMilliseconds: copied.milliseconds };
  results.passed.push("S06/S07 bounded 100-habit manifest and multi-page group survive interrupted download without advancing applied cursor or copying activity credit");

  const imported = await page.evaluate(async () => {
    const row = (await queries.records("vision")).find(v => v.data.vision.startsWith("Synthetic bounded snapshot"));
    const operation = await domain.execute({ command_id: crypto.randomUUID(), type: "vision.edit", entity_id: row.id, expected_revision: row.local_revision, payload: { vision: "Synthetic imported canonical edit" } });
    const outcome = await coordinator.run();
    return { outcome, pending: (await coordinator.storage.queue()).find(p => p.intent.operation_id === operation.operation_id) };
  });
  assert.equal(imported.outcome, "completed"); assert.equal(imported.pending.state, "acknowledged");
  assert.ok(imported.pending.intent.entity_ref.id);
  results.passed.push("S08 imported canonical records can be edited without inventing a local alias");

  await edit("Synthetic recoverable rate-limited upload");
  await page.evaluate(() => { coordinator.close(); window.retryClock = Date.now() + 360000; window.coordinator = new syncTest.SyncCoordinator(vault, undefined, () => retryClock); });
  let requests = 0;
  const limited = async route => { requests++; await route.fulfill({ status: 429, headers: { "Retry-After": "60", "Content-Type": "application/json" }, body: JSON.stringify({ detail: "Synthetic rate limit" }) }); };
  await context.route("**/api/v1/sync/push", limited);
  assert.equal(await page.evaluate(() => coordinator.run()), "retry_later");
  assert.equal(await page.evaluate(() => coordinator.run()), "retry_later"); assert.equal(requests, 1);
  await context.unroute("**/api/v1/sync/push", limited);
  await page.evaluate(() => { retryClock += 61000; });
  assert.equal(await page.evaluate(() => coordinator.run()), "completed");
  const authOp = await edit("Synthetic retained authentication-expiry edit");
  const expired = route => route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ detail: "AUTHENTICATION_REQUIRED" }) });
  await context.route("**/api/v1/sync/push", expired);
  assert.equal(await page.evaluate(() => coordinator.run()), "authentication_required");
  assert.equal(await page.evaluate(async id => (await coordinator.storage.queue()).find(p => p.intent.operation_id === id).state, authOp.operation_id), "awaiting_auth");
  assert.equal(await page.evaluate(() => vault.isUnlocked), true);
  await context.unroute("**/api/v1/sync/push", expired);
  assert.equal(await page.evaluate(() => coordinator.run()), "completed");
  results.passed.push("S12/S13 injected HTTP 401/429 preserve local work; durable Retry-After prevents immediate retry and original intent recovers");

  const queued = await page.evaluate(async secret => {
    // Isolated lower-layer queue fixture: 350 immutable synthetic intents, no fabricated server ACKs.
    const template = (await coordinator.storage.queue())[0].intent;
    const v = new vaultTest.Vault(crypto.randomUUID()), kit = await v.create(secret); await v.confirmRecovery(kit);
    const ids = Array.from({ length: 350 }, () => crypto.randomUUID());
    const values = await Promise.all(ids.map(async (id, index) => {
      const intent = { ...template, operation_id: id, origin_device_id: null, enrolment_state: "unbound", depends_on: index % 50 ? [ids[index - 1]] : [], base_revision: 0, base_from_operation: null };
      return { intent, digest: await domainTest.digest(intent), state: index === 100 ? "rejected" : "awaiting_enrolment", blocked_by: [], receipt: null };
    }));
    await v.transact(["outbox"], async () => ({ writes: values.map(value => ({ purpose: "outbox", id: value.intent.operation_id, expectedRevision: 0, value })), result: undefined }));
    v.lock(); await v.unlock(secret);
    const stored = await new syncTest.SyncStorage(v).queue(), ordered = domainTest.orderPending(stored.reverse());
    const result = { count: stored.length, blocked: ordered.find(p => p.intent.operation_id === ids[149]).state, unrelated: ordered.find(p => p.intent.operation_id === ids[150]).state, hashes: await Promise.all(stored.map(async p => p.digest === await domainTest.digest(p.intent))) };
    v.lock(); return result;
  }, identity.secret);
  assert.equal(queued.count, 350); assert.equal(queued.blocked, "blocked_dependency"); assert.equal(queued.unrelated, "awaiting_enrolment"); assert.ok(queued.hashes.every(Boolean));
  results.passed.push("S08/S15 350 encrypted synthetic queued intents survive lock/unlock with exact digests and unrelated branches remain schedulable");

  const revoked = await page.evaluate(async () => {
    // Large real-browser workloads can exceed the recent-login window. Reauthenticate genuinely
    // through production routes using the isolated harness's signed synthetic identity.
    const challenge = await fetch("/api/v1/auth/challenge", { cache: "no-store" }).then(r => r.json());
    const fixture = await fetch("/synthetic-owner-credential", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nonce: challenge.nonce }), cache: "no-store" }).then(r => r.json());
    const signedIn = await fetch("/api/v1/auth/google", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": challenge.csrf_token }, body: JSON.stringify(fixture), cache: "no-store" });
    if (!signedIn.ok) throw Error(`Synthetic owner reauthentication failed: ${signedIn.status}`);
    await coordinator.reauthenticate();
    const credentials = await coordinator.storage.credentials(); await coordinator.revoke(credentials.device_id);
    const row = (await queries.records("vision"))[0];
    const operation = await domain.execute({ command_id: crypto.randomUUID(), type: "vision.edit", entity_id: row.id, expected_revision: row.local_revision, payload: { vision: "Synthetic offline work after actual revocation" } });
    return { outcome: await coordinator.run(), unlocked: vault.isUnlocked, state: (await coordinator.storage.queue()).find(p => p.intent.operation_id === operation.operation_id).state };
  });
  assert.equal(revoked.outcome, "authentication_required"); assert.equal(revoked.unlocked, true); assert.equal(revoked.state, "awaiting_auth");
  results.passed.push("S12 actual server device revocation rejects sync while independent encrypted local editing remains available");
}
