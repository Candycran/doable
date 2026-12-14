// Verify a lost activity response across two real process restarts and retry windows.
import assert from "node:assert/strict";
import { command, day, device, devices, login, open, pass, record, results, scores, sync } from "./acceptance.mjs";

try {
  const d = await device(), cycle = crypto.randomUUID(), goal = crypto.randomUUID();
  await command(d, { type: "cycle.create", payload: { id: cycle, title: "Synthetic replay", mission: "", start_date: day(1), timezone: "Europe/London", identity: "builder", color: "#E24A33", vision_id: null } });
  await command(d, { type: "goal.create", cycle_id: cycle, payload: { id: goal, title: "Synthetic goal", baseline: "0", target: "1", target_date: day(12, 6) } });
  await command(d, { type: "cycle.start", entity_id: cycle, expected_revision: 1, payload: {} });
  const occurrence = crypto.randomUUID();
  await command(d, { type: "week.confirm", cycle_id: cycle, week: 1, payload: { one_offs: [{ id: occurrence, goal_id: goal, title: "Synthetic one-off", scheduled_date: day(1), target_type: "binary", target: "1" }] } });
  await sync(d);
  const activity = crypto.randomUUID();
  const op = await command(d, { type: "activity.record", entity_id: occurrence, payload: { id: activity, local_date: day(1), value: "1", status: "recorded", reason: "Synthetic replay" } });
  const pending = () => d.page.evaluate(async id => (await coordinator.storage.queue()).find(p => p.intent.operation_id === id), op.operation_id);
  const original = await pending();
  let committed;
  await d.context.route("**/api/v1/sync/push", async route => {
    const response = await route.fetch();
    committed = (await response.json()).receipts[0];
    await route.abort("failed");
  });
  assert.equal(await d.page.evaluate(() => coordinator.run()), "retry_later");
  assert.equal(committed.status, "accepted");
  assert.equal(committed.digest, original.digest);
  for (let windowIndex = 1; windowIndex <= 2; windowIndex++) {
    await d.context.close(); await open(d); await login(d, true);
    assert.equal((await pending()).state, "in_flight");
    await d.page.evaluate(index => {
      coordinator.close();
      window.coordinator = new syncTest.SyncCoordinator(vault, undefined, () => Date.now() + index * 120000);
    }, windowIndex);
    let queries = 0;
    await d.context.route("**/api/v1/sync/receipts/query", async route => {
      queries++;
      await route.fulfill({ status: 429, headers: { "Retry-After": "60" }, json: { detail: "Synthetic throttle" } });
    });
    for (let attempt = 0; attempt < 2; attempt++) assert.equal(await d.page.evaluate(() => coordinator.run()), "retry_later");
    assert.equal(queries, 1);
  }
  await d.context.unroute("**/api/v1/sync/receipts/query");
  await d.page.evaluate(() => {
    coordinator.close();
    window.coordinator = new syncTest.SyncCoordinator(vault, undefined, () => Date.now() + 360000);
  });
  await sync(d);
  const recovered = await pending();
  assert.equal(recovered.state, "acknowledged");
  assert.deepEqual(recovered.receipt, committed);
  const replays = await d.page.evaluate(async intent => {
    const transport = new syncTest.SyncTransport(syncTest.sessionCsrf), credentials = await coordinator.storage.credentials();
    const replies = [];
    try {
      for (let i = 0; i < 3; i++) {
        const response = await transport.request("/api/v1/sync/push", credentials, { protocol_version: 1, operations: [intent] }, new AbortController().signal);
        replies.push(response.receipts[0]);
      }
      return replies;
    } finally { credentials.device_secret = ""; }
  }, original.intent);
  for (const receipt of replays) assert.deepEqual(receipt, committed);
  const observer = await device();
  for (const profile of [d, observer]) {
    const score = await scores(profile, cycle);
    assert.deepEqual([score.completed, score.total, score.percent], [1, 1, 100]);
    assert.deepEqual(await profile.page.evaluate(async () => (await queries.records("activity")).map(row => row.id)), [activity]);
  }
  await pass("Two process restarts, two throttled receipt windows and three identical activity replays preserve one credit and the original receipt");
  results.complete = true;
} finally { for (const d of devices) await d.context?.close(); await record(results.current); }
