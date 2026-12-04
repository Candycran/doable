import { chromium, firefox, webkit } from "playwright";
import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { writeFileSync } from "node:fs";
import { advanced } from "./scenarios.mjs";
const origin = process.env.DOABLE_BROWSER_ORIGIN, engine = process.env.DOABLE_BROWSER_ENGINE;
const output = path.resolve("tmp/phase03b3"); await mkdir(output, { recursive: true });
const launcher = { chromium, firefox, webkit }[engine];
const profile = path.join(output, `profile-${engine}-${crypto.randomUUID()}`);
let context = await launcher.launchPersistentContext(profile, { headless: true });
const blockExternal = async () => context.route("**/*", route => route.request().url().startsWith(origin + "/") ? route.continue() : route.abort("blockedbyclient"));
await blockExternal();
await context.addCookies([{ name: "doable_session", value: process.env.DOABLE_BROWSER_COOKIE, url: origin, httpOnly: true, sameSite: "Strict", expires: Math.floor(Date.now() / 1000) + 28800 }]);
delete process.env.DOABLE_BROWSER_COOKIE;
const results = { engine, passed: [], physicalDevice: false };
results.step = label => writeFileSync(path.join(output, `progress-${engine}.json`), JSON.stringify({ ...results, currentStep: label }, null, 2));
results.passed.push = (...labels) => {
  const length = Array.prototype.push.apply(results.passed, labels);
  results.step(labels.at(-1));
  return length;
};
try {
  let page = context.pages()[0] ?? await context.newPage(); await page.goto(origin); await page.waitForFunction(() => !!window.syncTest);
  const identity = await page.evaluate(async () => {
    const vault = new vaultTest.Vault(crypto.randomUUID()), secret = "Synthetic browser passphrase with six independent sample words";
    const kit = await vault.create(secret); await vault.confirmRecovery(kit);
    Object.assign(window, { vault, secret, domain: new domainTest.LocalDomain(vault, () => "2028-03-24T12:00:00.000Z"), coordinator: new syncTest.SyncCoordinator(vault), queries: new domainTest.LocalQueries(vault, () => "2028-03-24T12:00:00.000Z") });
    return { id: vault.vaultId, secret };
  });
  await context.setOffline(true);
  const offline = await page.evaluate(async () => {
    const vision = crypto.randomUUID(), cycle = crypto.randomUUID(), goal = crypto.randomUUID(), habit = crypto.randomUUID();
    const run = command => domain.execute({ command_id: crypto.randomUUID(), ...command });
    await run({ type: "vision.create", entity_id: vision, payload: { vision: "Synthetic offline reconnection canary" } });
    await run({ type: "cycle.create", payload: { id: cycle, title: "Synthetic offline cycle", mission: "Synthetic mission", start_date: "2028-03-24", timezone: "Europe/London", identity: "builder", color: "#E24A33", vision_id: vision } });
    await run({ type: "goal.create", cycle_id: cycle, payload: { id: goal, title: "Synthetic goal", baseline: "0", target: "12", target_date: "2028-06-15" } });
    await run({ type: "habit.create", cycle_id: cycle, payload: { id: habit, goal_id: goal, title: "Synthetic daily", schedule: { id: crypto.randomUUID(), effective_week: 1, kind: "daily", target_type: "count", target: "2" } } });
    await run({ type: "cycle.start", entity_id: cycle, expected_revision: 1, payload: {} });
    await run({ type: "week.confirm", cycle_id: cycle, week: 1, payload: { one_offs: [] } });
    const first = (await queries.week(cycle, 1)).occurrences.find(o => o.data.scheduled_date === "2028-03-24");
    const activity = crypto.randomUUID();
    await run({ type: "activity.record", entity_id: first.id, payload: { id: activity, local_date: "2028-03-24", value: "1" } });
    await run({ type: "activity.correct", entity_id: activity, expected_revision: 1, payload: { id: activity, local_date: "2028-03-24", value: "2", reason: "Synthetic correction before reconnecting" } });
    await run({ type: "journal.save", entity_id: crypto.randomUUID(), cycle_id: cycle, kind: "morning", day: "2028-03-24", expected_revision: 0, payload: { data: { energy: 4 } } });
    await run({ type: "journal.save", entity_id: crypto.randomUUID(), cycle_id: cycle, kind: "review", week: 1, expected_revision: 0, payload: { data: { wins: "Synthetic initial weekly review" } } });
    return { cycle, vision, queue: (await queries.pending()).map(p => p.intent.operation_id), score: await queries.scores(cycle, 1) };
  });
  await context.setOffline(false);
  assert.equal(offline.score.total, 7); assert.equal(offline.score.completed, 1); assert.equal(offline.score.percent, 100 / 7);
  await page.evaluate(async ids => { await coordinator.enrol(); await coordinator.adopt(ids, "Explicit synthetic offline provenance binding"); }, offline.queue);
  const outcome = await page.evaluate(() => coordinator.run()); assert.equal(outcome, "completed");
  const synced = await page.evaluate(async cycle => ({ queue: (await queries.pending()).map(p => ({ state: p.state, code: p.receipt?.result?.code })), score: await queries.scores(cycle, 1), aliases: await queries.aliases(), state: await coordinator.storage.state() }), offline.cycle);
  assert.ok(synced.queue.every(p => p.state === "acknowledged"), JSON.stringify(synced.queue));
  assert.deepEqual(synced.score, offline.score); assert.ok(synced.aliases.every(a => a.canonical_id)); assert.ok(synced.state.applied_seq >= 8);
  results.passed.push("D07 offline records upload through actual FastAPI/PostgreSQL with aliases and unchanged score");
  // Lose a real response only after the server has committed its transaction.
  let lost = false;
  await context.route("**/api/v1/sync/push", async route => {
    if (!lost) { lost = true; await route.fetch(); await route.abort("failed"); } else await route.continue();
  });
  const operation = await page.evaluate(async vision => {
    const current = (await queries.records("vision")).find(r => r.id === vision);
    const result = await domain.execute({ command_id: crypto.randomUUID(), type: "vision.edit", entity_id: vision, expected_revision: current.local_revision, payload: { vision: "Synthetic response-loss edit" } });
    await coordinator.run(); return result.operation_id;
  }, offline.vision);
  assert.ok(lost);
  await context.close();
  context = await launcher.launchPersistentContext(profile, { headless: true }); await blockExternal();
  page = context.pages()[0] ?? await context.newPage(); await page.goto(origin); await page.waitForFunction(() => !!window.syncTest);
  const recovered = await page.evaluate(async ({ identity, operation }) => {
    const vault = new vaultTest.Vault(identity.id); await vault.unlock(identity.secret);
    const coordinator = new syncTest.SyncCoordinator(vault, undefined, () => Date.now() + 120000);
    const before = (await coordinator.storage.queue()).find(p => p.intent.operation_id === operation);
    const result = await coordinator.run();
    const after = (await coordinator.storage.queue()).find(p => p.intent.operation_id === operation);
    const records = await new domainTest.LocalQueries(vault).records("vision");
    Object.assign(window, { vault, coordinator, secret: identity.secret, domain: new domainTest.LocalDomain(vault, () => "2028-03-24T12:00:00.000Z"), queries: new domainTest.LocalQueries(vault) });
    return { before: before.state, result, after: after.state, records };
  }, { identity, operation });
  assert.equal(recovered.before, "in_flight"); assert.equal(recovered.result, "completed"); assert.equal(recovered.after, "acknowledged"); assert.equal(recovered.records[0].data.vision, "Synthetic response-loss edit");
  results.passed.push("server commit followed by response loss and persistent browser process restart recovers original receipt");
  await advanced({ page, context, origin, identity, results, assert });
  const leak = await page.evaluate(async () => {
    const credentials = await coordinator.storage.credentials();
    const data = JSON.stringify(await vault.db.packets.toArray());
    return data.includes("Synthetic response-loss edit") || data.includes(credentials.device_secret) || localStorage.length > 0;
  });
  assert.equal(leak, false); results.passed.push("actual encrypted IndexedDB and localStorage plaintext inspection");
  assert.deepEqual(await page.evaluate(() => window.violations), []);
  console.log(`${engine}: ${results.passed.length} real sync browser scenarios passed`);
} finally {
  await context.close(); await writeFile(path.join(output, `results-${engine}.json`), JSON.stringify(results, null, 2) + "\n");
}
