// Synthetic acceptance only: real independent browser profiles, Python API and PostgreSQL.
import { chromium, firefox, webkit } from "playwright";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
const origin = process.env.DOABLE_BROWSER_ORIGIN, engine = process.env.DOABLE_BROWSER_ENGINE;
delete process.env.DOABLE_BROWSER_COOKIE;
const output = path.resolve("tmp/phase03b4"); await mkdir(output, { recursive: true });
const launcher = { chromium, firefox, webkit }[engine], devices = [];
const suite = path.basename(process.argv[1], ".mjs");
const results = { engine, physicalDevice: false, sourceDigest: process.env.DOABLE_TEST_SOURCE_DIGEST, startedAt: new Date().toISOString(), passed: [], measurements: [], current: "initialising" };
const record = async label => { results.current = label; await writeFile(path.join(output, `${suite}-${engine}.json`), JSON.stringify(results, null, 2)); };
const pass = async label => { results.passed.push(label); await record(label); };
const phrase = "synthetic orchard cobalt otter meadow lantern";
const day = (week, offset = 0) => new Date(Date.UTC(2028, 2, 24 + (week - 1) * 7 + offset)).toISOString().slice(0, 10);
async function interact(d) { await d.page.mouse.click(1, 1); }
async function returnToDevice(d) {
  await interact(d);
  // Another independently enrolled device may have been idle for over five minutes.
  // Returning requires the real passphrase unlock; never extend the production idle policy.
  if (!await d.page.evaluate(() => vault.isUnlocked)) {
    await d.page.evaluate(value => vault.unlock(value), phrase);
    results.measurements.push({ task: "returning-device-passphrase-unlock" });
  }
}
async function login(d, resume = false) {
  await returnToDevice(d);
  await d.page.evaluate(async resume => {
    const challenge = await fetch("/api/v1/auth/challenge").then(r => r.json());
    const credential = await fetch("/synthetic-owner-credential", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nonce: challenge.nonce }) }).then(r => r.json());
    const response = await fetch("/api/v1/auth/google", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": challenge.csrf_token }, body: JSON.stringify(credential) });
    if (!response.ok) throw Error(`Login failed ${response.status}`);
    if (resume) await coordinator.reauthenticate();
  }, resume);
}
async function open(d) {
  d.context = await launcher.launchPersistentContext(d.profile, { headless: true });
  results.browserVersion = d.context.browser()?.version() ?? engine;
  d.context.setDefaultTimeout(120000);
  await d.context.route("**/*", route => route.request().url().startsWith(origin + "/") ? route.continue() : route.abort("blockedbyclient"));
  d.page = d.context.pages()[0] ?? await d.context.newPage();
  await d.page.goto(origin); await d.page.waitForFunction(() => !!window.syncTest);
  await d.page.evaluate(async ({ id, phrase, existing }) => {
    window.vault = new vaultTest.Vault(id);
    if (existing) await vault.unlock(phrase); else { const kit = await vault.create(phrase); await vault.confirmRecovery(kit); }
    window.tick = "2028-03-24T12:00:00.000Z";
    window.domain = new domainTest.LocalDomain(vault, () => tick);
    window.queries = new domainTest.LocalQueries(vault, () => tick);
    window.coordinator = new syncTest.SyncCoordinator(vault);
    window.rows = (kind) => queries.records(kind);
  }, { id: d.id, phrase, existing: d.existing });
  d.existing = true;
}
async function device() {
  const d = { id: crypto.randomUUID(), profile: path.join(output, `profile-${engine}-${crypto.randomUUID()}`), existing: false };
  devices.push(d); await open(d); await login(d);
  await d.page.evaluate(async () => { await coordinator.enrol(); await coordinator.bootstrap(); }); return d;
}
async function command(d, value) {
  await returnToDevice(d);
  return d.page.evaluate(async value => domain.execute({ command_id: crypto.randomUUID(), late_reason: "Synthetic extended offline declaration", ...value }), value);
}
async function sync(d) {
  await returnToDevice(d);
  const started = Date.now();
  for (let i = 0; i < 12; i++) {
    const interaction = setInterval(() => interact(d).catch(() => {}), 10000);
    let result, retrySeconds = 0;
    const observe = response => {
      if (response.status() === 429) retrySeconds = Number(response.headers()["retry-after"]);
    };
    d.page.on("response", observe);
    try { result = await d.page.evaluate(() => coordinator.run()); }
    finally { clearInterval(interaction); d.page.off("response", observe); }
    if (result === "retry_later") {
      // Honour the server's actual window. Polling a persisted backoff once a
      // second can consume all 12 attempts without another network request.
      if (retrySeconds !== 0) {
        assert.ok(Number.isInteger(retrySeconds) && retrySeconds > 0 && retrySeconds <= 60);
        results.measurements.push({ task: "http-429-backoff", seconds: retrySeconds });
      }
      await d.page.waitForTimeout(1000 * (retrySeconds || 1));
      continue;
    }
    assert.equal(result, "completed");
    const queue = await d.page.evaluate(() => coordinator.storage.queue());
    const accepted = new Set(queue.filter(p => p.state === "acknowledged").map(p => p.intent.operation_id));
    if (!queue.some(p => ["queued", "in_flight", "awaiting_auth"].includes(p.state) && p.intent.depends_on.every(id => accepted.has(id)))) {
      results.measurements.push({ task: "sync-pass", milliseconds: Date.now() - started, queue: queue.length }); return;
    }
    await interact(d);
  }
  throw Error("Bounded sync did not settle");
}
async function read(d, kind, id) { await returnToDevice(d); return d.page.evaluate(async ({ kind, id }) => (await queries.records(kind)).find(r => r.id === id), { kind, id }); }
async function edit(d, kind, id, payload) { const row = await read(d, kind, id); return command(d, { type: `${kind}.edit`, entity_id: id, expected_revision: row.local_revision, payload }); }
async function serverDay(d, value) { assert.ok((await d.context.request.post(origin + "/synthetic-clock", { data: { day: value } })).ok()); }
async function scores(d, cycle) {
  await returnToDevice(d);
  const local = await d.page.evaluate(id => queries.scores(id), cycle);
  const response = await d.context.request.get(`${origin}/api/v1/scores?cycle_id=${cycle}`);
  assert.ok(response.ok()); const remote = await response.json();
  for (const key of ["total", "completed", "percent"]) assert.equal(local[key], remote[key], `Score parity: ${key}`);
  return local;
}
if (suite === "acceptance") try {
  const a = await device();
  const vision = crypto.randomUUID(), cycle = crypto.randomUUID(), goal = crypto.randomUUID(), daily = crypto.randomUUID(), quota = crypto.randomUUID();
  await command(a, { type: "vision.create", entity_id: vision, payload: { vision: "Synthetic acceptance vision", annual_direction: "Synthetic annual direction" } });
  await command(a, { type: "cycle.create", payload: { id: cycle, title: "Synthetic twelve weeks", mission: "Synthetic mission", start_date: day(1), timezone: "Europe/London", identity: "builder", color: "#E24A33", vision_id: vision } });
  await command(a, { type: "goal.create", cycle_id: cycle, payload: { id: goal, title: "Synthetic outcome", baseline: "0", target: "100", target_date: day(12, 6) } });
  await command(a, { type: "habit.create", cycle_id: cycle, payload: { id: daily, goal_id: goal, title: "Synthetic scheduled", schedule: { id: crypto.randomUUID(), effective_week: 1, kind: "weekdays", weekdays: [1, 3], target_type: "count", target: "2" } } });
  await command(a, { type: "habit.create", cycle_id: cycle, payload: { id: quota, goal_id: goal, title: "Synthetic flexible", schedule: { id: crypto.randomUUID(), effective_week: 1, kind: "quota", quota: 2, target_type: "duration", target: "10" } } });
  await command(a, { type: "cycle.start", entity_id: cycle, expected_revision: 1, payload: {} });
  for (const id of [daily, quota]) for (const [week, enabled] of [[5, false], [6, true]]) {
    const row = await read(a, "habit", id);
    await command(a, { type: "schedule.append", entity_id: id, expected_revision: row.local_revision, payload: { id: crypto.randomUUID(), effective_week: week, enabled, kind: id === daily ? "weekdays" : "quota", weekdays: id === daily ? [1, 3] : [], quota: 2, target_type: id === daily ? "count" : "duration", target: id === daily ? "2" : "10" } });
  }
  await command(a, { type: "schedule.append", entity_id: daily, expected_revision: (await read(a, "habit", daily)).local_revision, payload: { id: crypto.randomUUID(), effective_week: 7, kind: "weekdays", weekdays: [1], target_type: "count", target: "2" } });
  await sync(a);
  const b = await device();
  const bVision = (await b.page.evaluate(() => queries.records("vision")))[0].id;
  // Same confirmed week, incompatible one-offs. No automatic union or child loss.
  const extraA = crypto.randomUUID(), extraB = crypto.randomUUID();
  for (const [d, id] of [[a, extraA], [b, extraB]]) {
    await d.context.setOffline(true);
    await command(d, { type: "week.confirm", cycle_id: cycle, week: 1, payload: { one_offs: [{ id, goal_id: goal, title: "Synthetic exclusive one-off", scheduled_date: day(1, 6), target_type: "quantity", target: "0.000001" }] } });
  }
  await a.context.setOffline(false); await sync(a);
  await b.context.setOffline(false); await sync(b);
  const planConflict = await b.page.evaluate(async () => (await coordinator.storage.queue()).find(p => p.state === "conflict"));
  assert.ok(planConflict); assert.equal((await scores(a, cycle)).total, 5);
  await b.page.evaluate(async p => {
    const c = await coordinator.storage.credentials();
    const response = await new syncTest.SyncTransport(syncTest.sessionCsrf).request(`/api/v1/sync/conflicts/${p.receipt.result.conflict_id}`, c, undefined, new AbortController().signal);
    await coordinator.prepareResolution(p.intent.operation_id, p.receipt.result.conflict_id, response.versions.server.revision, "keep_server", "Synthetic reviewed confirmed plan", null);
  }, planConflict);
  await sync(b);
  assert.equal((await scores(b, cycle)).total, 5, "Reviewed server plan must not union rejected commitments");
  assert.equal(await b.page.evaluate(id => vault.transact(["records"], async view => ({ writes: [], result: view.some(p => p.value.id === id) }), true), extraB), true, "Rejected local occurrence remains encrypted and recoverable");
  await pass("Competing confirmed plans preserve original denominator and rejected local evidence");
  // Each six-week interval is authored without network; all four reflection kinds and outcomes.
  async function weeks(d, from, to) {
    await d.context.setOffline(true);
    for (let week = from; week <= to; week++) {
      await record(`offline week ${week}`);
      await d.page.evaluate(value => { tick = `${value}T12:00:00.000Z`; }, day(week));
      if (week !== 1) await command(d, { type: "week.confirm", cycle_id: cycle, week, payload: {} });
      const plan = await d.page.evaluate(({ cycle, week }) => queries.week(cycle, week), { cycle, week });
      let scheduled = 0;
      for (const occurrence of plan.occurrences.filter(o => o.id !== extraB)) {
        const o = occurrence.data, flexible = o.slot > 0;
        const completed = occurrence.id === extraA || (flexible ? o.slot === 1 : scheduled++ === 0);
        const date = flexible ? day(week, 6) : o.scheduled_date;
        await d.page.evaluate(value => { tick = `${value}T12:00:00.000Z`; }, date);
        await command(d, { type: "activity.record", entity_id: occurrence.id, payload: { id: crypto.randomUUID(), local_date: date, value: completed ? o.target : flexible ? "5" : "0", status: !completed && !flexible ? "skipped" : "recorded", reason: "Synthetic offline record" } });
      }
      await d.page.evaluate(value => { tick = `${value}T12:00:00.000Z`; }, day(week, 6));
      for (const kind of ["morning", "evening", "note"]) await command(d, { type: "journal.save", entity_id: crypto.randomUUID(), cycle_id: cycle, kind, day: day(week, 6), expected_revision: 0, payload: { data: kind === "morning" ? { energy: 4, intention: "Synthetic intention" } : kind === "evening" ? { reflection: "Synthetic reflection" } : { note: "Synthetic private note" }, reason: "Synthetic offline reflection" } });
      await command(d, { type: "journal.save", entity_id: crypto.randomUUID(), cycle_id: cycle, kind: "review", week, expected_revision: 0, payload: { data: { wins: "Synthetic weekly review", confidence: 3 } } });
      if ([1, 12].includes(week)) await command(d, { type: "outcome.record", entity_id: goal, payload: { id: crypto.randomUUID(), local_date: day(week, 6), value: week === 1 ? "10" : "120", reason: "Synthetic offline measurement" } });
    }
    await d.context.setOffline(false); await serverDay(d, day(to, 6)); await sync(d);
  }
  await weeks(a, 1, 6); await sync(b);
  await a.context.close(); await open(a); await login(a, true);
  await weeks(b, 7, 12); await sync(a);
  for (const d of [a, b]) { const score = await scores(d, cycle); assert.equal(score.total, 39); assert.equal(score.completed, 23); }
  await pass("Two independently enrolled devices complete twelve weeks, extended offline periods and process restart with Python/TypeScript score parity");
  await a.page.evaluate(value => { tick = `${value}T12:00:00.000Z`; }, day(12, 6));
  await command(a, { type: "cycle.end", entity_id: cycle, expected_revision: (await read(a, "cycle", cycle)).local_revision, payload: { reason: "Synthetic complete cycle" } });
  await command(a, { type: "journal.save", entity_id: crypto.randomUUID(), cycle_id: cycle, kind: "retrospective", expected_revision: 0, payload: { data: { wins: "Synthetic retrospective", reset_week: true } } });
  await command(a, { type: "cycle.archive", entity_id: cycle, expected_revision: (await read(a, "cycle", cycle)).local_revision, payload: { reason: "Synthetic archive" } });
  const copied = await command(a, { type: "cycle.copy", entity_id: cycle, payload: { id: crypto.randomUUID(), title: "Synthetic next cycle", mission: "", start_date: day(13), timezone: "Europe/London", identity: "builder", color: "#E24A33", habit_ids: [daily, quota] } });
  await sync(a); await sync(b);
  assert.equal((await scores(b, copied.entity_id)).total, 0);
  assert.deepEqual((await b.page.evaluate(id => queries.records(undefined, id), copied.entity_id)).map(r => r.kind).sort(), ["cycle", "goal", "habit", "habit", "schedule", "schedule"]);
  assert.equal((await scores(b, cycle)).completed, 23);
  await pass("Final retrospective, archive and atomic definition-only copy preserve historical scores");
  assert.deepEqual(await a.page.evaluate(() => window.violations), []);
  assert.deepEqual(await b.page.evaluate(() => window.violations), []);
  results.complete = true;
} catch (error) { results.failure = String(error.stack).slice(0, 2500); throw error; }
finally { for (const d of devices) await d.context?.close(); await record(results.current); }
export { origin, engine, devices, results, record, pass, interact, returnToDevice, login, open, device, command, sync, read, edit, serverDay, scores, day };
