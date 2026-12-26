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
  await d.page.evaluate(async phrase => {
    window.kit = await vault.reissueRecovery(phrase);
    await vault.confirmRecovery(kit);
    window.older = (await vaultTest.createBackup(vault, kit)).file;
  }, "synthetic orchard cobalt otter meadow lantern");
  const vision = await command(d, { type: "vision.create", entity_id: crypto.randomUUID(), payload: { vision: "Synthetic offline direction" } });
  const submitted = [], requests = [];
  d.page.on("request", req => {
    if (req.url().endsWith("/sync/push")) submitted.push(req.postData());
    if (req.url().endsWith("/sync/adoptions")) requests.push(["authorise",req.postDataJSON().operations.map(item=>item.operation_id)]);
    if (req.url().endsWith("/sync/receipts/query")) requests.push(["query",req.postDataJSON().operation_ids]);
  });
  await d.page.evaluate(async () => {
    window.archive = (await vaultTest.createBackup(vault, kit)).file;
  });
  for (const cut of ["archive","older","older"]) {
    submitted.length = requests.length = 0;
    await login(d);
    await d.page.evaluate(async ({phrase,cut}) => {
      await vault.close();
      window.vault = new vaultTest.Vault(crypto.randomUUID());
      const saved = await vault.create(phrase, undefined, true);
      await vaultTest.restoreBackup(vault, saved, window[cut], kit, () => {});
      window.domain = new domainTest.LocalDomain(vault, () => tick);
      window.queries = new domainTest.LocalQueries(vault, () => tick);
      window.coordinator = new syncTest.SyncCoordinator(vault);
      if (await coordinator.run() !== "idle") throw Error("Unexpected automatic sync");
      let denied=false;
      try { await coordinator.recover(" "); } catch (error) { denied=error.code==="RECOVERY_REQUIRED"; }
      if (!denied || await coordinator.storage.credentials()) throw Error("Consent missing");
    }, {phrase:"synthetic orchard cobalt otter meadow lantern",cut});
    assert.deepEqual(requests, []);
    await d.page.evaluate(async () => {
      await coordinator.recover("Synthetic owner approved recovered work");
    });
    const i=requests.findIndex(([action,ids]) => action==="authorise" && ids.includes(op.operation_id));
    assert.ok(i>0);
    assert.deepEqual(requests.slice(i-1,i+2),["query","authorise","query"].map(action=>[action,[op.operation_id]]));
    await sync(d);
    const receipt = await d.page.evaluate(async id => (await coordinator.storage.queue()).find(p => p.intent.operation_id === id).receipt, op.operation_id);
    assert.equal(receipt.status, "accepted");
    assert.deepEqual(receipt, committed);
    assert.ok(!submitted.some(body => body.includes(op.operation_id)));
    if (cut==="archive") {
      assert.ok(submitted.some(body => body.includes(vision.operation_id)));
      assert.equal(await d.page.evaluate(async id => (await coordinator.storage.queue()).find(p => p.intent.operation_id === id).state, vision.operation_id), "acknowledged");
    } else {
      assert.equal(submitted.length,0);
      assert.equal(await d.page.evaluate(async () => (await queries.records("vision")).length),1);
    }
    const score = await scores(d, cycle);
    assert.deepEqual([score.completed, score.total, score.percent], [1, 1, 100]);
    assert.deepEqual(await d.page.evaluate(async () => (await queries.records("activity")).map(row => row.id)), [activity]);
    await pass(cut==="archive" ? "Restored unknown vision and lost activity receipt reconcile with no repeat activity upload and score parity" :
      "Older archive reconciled on a new device with newer server data, exact receipt and no uploads");
  }
  results.complete = true;
} finally { for (const d of devices) await d.context?.close(); await record(results.current); }
