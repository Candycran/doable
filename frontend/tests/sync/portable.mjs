import assert from "node:assert/strict";
import { command, day, device, devices, login, pass, record, results, scores, sync } from "./acceptance.mjs";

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
  let committed;
  await d.context.route("**/api/v1/sync/push", async route => {
    const response = await route.fetch();
    committed = (await response.json()).receipts[0];
    await route.abort("failed");
  });
  assert.equal(await d.page.evaluate(() => coordinator.run()), "retry_later");
  assert.equal(committed.status, "accepted");
  await d.context.unroute("**/api/v1/sync/push");
  const vision = await command(d, { type: "vision.create", entity_id: crypto.randomUUID(), payload: { vision: "Synthetic offline direction" } });
  const submitted = [];
  d.page.on("request", req => {
    if (req.url().endsWith("/sync/push")) submitted.push(req.postData());
  });
  await d.page.evaluate(async phrase => {
    window.kit = await vault.reissueRecovery(phrase);
    await vault.confirmRecovery(kit);
    window.archive = (await vaultTest.createBackup(vault, kit)).file;
  }, "synthetic orchard cobalt otter meadow lantern");
  {
    await login(d);
    await d.page.evaluate(async phrase => {
      await vault.close();
      window.vault = new vaultTest.Vault(crypto.randomUUID());
      const saved = await vault.create(phrase, undefined, true);
      await vaultTest.restoreBackup(vault, saved, archive, kit, () => {});
      window.domain = new domainTest.LocalDomain(vault, () => tick);
      window.queries = new domainTest.LocalQueries(vault, () => tick);
      window.coordinator = new syncTest.SyncCoordinator(vault);
      await coordinator.recover("Synthetic owner approved recovered work");
    }, "synthetic orchard cobalt otter meadow lantern");
    await sync(d);
    const receipt = await d.page.evaluate(async id => (await coordinator.storage.queue()).find(p => p.intent.operation_id === id).receipt, op.operation_id);
    assert.equal(receipt.status, "accepted");
    assert.deepEqual(receipt, committed);
    assert.ok(!submitted.some(body => body.includes(op.operation_id)));
    assert.ok(submitted.some(body => body.includes(vision.operation_id)));
    assert.equal(await d.page.evaluate(async id => (await coordinator.storage.queue()).find(p => p.intent.operation_id === id).state, vision.operation_id), "acknowledged");
    const score = await scores(d, cycle);
    assert.deepEqual([score.completed, score.total, score.percent], [1, 1, 100]);
    assert.deepEqual(await d.page.evaluate(async () => (await queries.records("activity")).map(row => row.id)), [activity]);
    await pass("Restored unknown vision and lost activity receipt reconcile with no repeat activity upload and score parity");
  }
  results.complete = true;
} finally { for (const d of devices) await d.context?.close(); await record(results.current); }
