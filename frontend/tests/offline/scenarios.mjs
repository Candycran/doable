// Disposable synthetic records only; all domain operations run with browser networking disabled.
export const tests = [];
import { readFile, writeFile } from "node:fs/promises";
const lifecycle = JSON.parse(await readFile(new URL("../../../shared/contracts/lifecycle.json", import.meta.url), "utf8"));
const test = (name, fn) => tests.push([name, fn]);
const phrase = "synthetic orchard cobalt otter meadow lantern";
test("shared Python/PostgreSQL and TypeScript/browser lifecycle cases", async ({ page, context, assert }) => {
  await setup(page); await context.setOffline(true);
  const results = await page.evaluate(async steps => {
    const results = [];
    for (const step of steps) {
      try { await execute(step.command); results.push(null); } catch (e) { results.push(e.code || e.message); }
    }
    return results;
  }, lifecycle);
  assert.deepEqual(results, lifecycle.map(s => s.error));
});
test("Portable backup validates all chunks and stages fresh keys before activation", async ({page, assert}) => {
  const result = await page.evaluate(async phrase => {
    const {Vault, createBackup, readBackup, restoreBackup} = vaultTest;
    const id = () => crypto.randomUUID();
    const v = new Vault(id()), kit = await v.create(phrase);
    await v.confirmRecovery(kit);
    const storage = new syncTest.SyncStorage(v);
    const credentials = { protocol_version:1, device_id:id(), owner_id:id(), device_secret:"X".repeat(43) };
    await storage.bind(credentials);
    await storage.activate({id:id(),source:"bootstrap",epoch:id(),seq:0,count:0,digest:await domainTest.digest([])}, "start", credentials);
    const command = { type:"vision.create", command_id:id(),entity_id:id(),payload:{vision:"Only inside the vault"} };
    await new domainTest.LocalDomain(v).execute(command);
    const q = new domainTest.LocalQueries(v);
    const intent = (await q.pending())[0];
    await v.transact([],async()=>({writes:Array.from({length:66},()=>({purpose:"drafts",id:id(),expectedRevision:0,value:{text:"synthetic".repeat(1150)}}))}));
    const {file,count,pending}=await createBackup(v,kit);
    const bytes = new Uint8Array(await file.arrayBuffer()), guard=()=>{};
    const text = new TextDecoder().decode(bytes);
    if ([credentials.device_secret,kit.code,phrase,"Only inside the vault"].some(s=>text.includes(s))) throw Error("leak");
    const opened=await readBackup(file,kit,guard);
    if(opened.rows.some(r=>JSON.stringify(r.value).includes(credentials.device_secret)))throw Error("carried credentials");
    const bad = async fn => { try { await fn(); } catch {return;} throw Error("unexpected success"); };
    const wrong = new Vault(id()), other = await wrong.create(phrase,undefined,true);
    await bad(()=>readBackup(file,other,guard));
    await bad(()=>readBackup(file,kit,guard,id()));
    await bad(()=>readBackup(file.slice(0,-8),kit,guard));
    await bad(()=>readBackup(new Blob([file,"extra"]),kit,guard));
    for(const at of [8,Math.floor(bytes.length/2),bytes.length-1]) {
      const changed=bytes.slice();changed[at]^=1;
      await bad(()=>readBackup(new Blob([changed]),kit,guard));
    }
    const start = 4 + new DataView(bytes.buffer).getUint32(0);
    const split = start+4+new DataView(bytes.buffer).getUint32(start);
    const end = split+4+new DataView(bytes.buffer).getUint32(split);
    await bad(()=>readBackup(new Blob([file.slice(0,start),file.slice(split,end),file.slice(start,split),file.slice(end)]),kit,guard));
    const write=wrong.transact.bind(wrong);let batches=0;
    wrong.transact=async (...args)=>{ if(++batches===2)throw Error("interrupted");return write(...args); };
    await bad(()=>restoreBackup(wrong,other,file,kit,guard));
    if(batches!==2 || (await wrong.db.meta.get("restore")).value!=="incomplete")throw Error("activation");
    await wrong.lock();
    // The local discovery hint is untrusted. Removing it cannot publish a partial restore.
    await wrong.db.meta.delete("restore");
    await bad(()=>wrong.unlock(phrase));
    const partial=await wrong.db.header();
    delete partial.staging;
    await wrong.db.meta.put({key:"header",value:partial});
    await bad(()=>wrong.unlock(phrase));
    await wrong.close();
    const target=new Vault(id()), fresh=await target.create(phrase,undefined,true);
    await restoreBackup(target,fresh,file,kit,guard);
    const recovered = new domainTest.LocalQueries(target);
    const p=(await recovered.pending())[0];
    const same=JSON.stringify(p)===JSON.stringify(intent) && (await q.pending()).length===1;
    const device=new syncTest.SyncStorage(target);
    await bad(()=>device.bind({...credentials,owner_id:id(),device_id:id()}));
    if(await device.credentials() || target.vaultId===v.vaultId || fresh.keyId===kit.keyId)throw Error("binding");
    await target.lock(); await target.unlock(phrase);
    const readable=(await recovered.records("vision")).length;
    await bad(()=>createBackup(v,other));
    const interrupted=createBackup(v,kit);await v.lock();await bad(()=>interrupted);
    return {same,readable,count,pending,checked:opened.rows.length};
  },phrase);
  assert.equal(result.pending,1); assert.equal(result.count,result.checked);
  assert.ok(result.same && result.readable===1 && result.count>66);
});

async function setup(page, resume = null) {
  return page.evaluate(async ({ phrase, resume }) => {
    window.v = new vaultTest.Vault(resume?.vaultId ?? crypto.randomUUID());
    if (resume) await v.unlock(phrase); else { const kit = await v.create(phrase); await v.confirmRecovery(kit); }
    window.s = resume?.state ?? { cycle: crypto.randomUUID(), goal: crypto.randomUUID(), daily: crypto.randomUUID(), quota: crypto.randomUUID(), vision: crypto.randomUUID() };
    window.tick = "2028-01-03T12:00:00Z";
    window.d = new domainTest.LocalDomain(v, () => tick); window.q = new domainTest.LocalQueries(v, () => tick);
    window.execute = command => d.execute({ command_id: crypto.randomUUID(), ...command });
    window.row = async id => (await q.records()).find(r => r.id === id);
    window.at = day => { window.tick = `${day}T12:00:00Z`; };
    window.day = (week, offset = 0) => new Date(Date.UTC(2028, 0, 3 + (week - 1) * 7 + offset)).toISOString().slice(0, 10);
    window.mustReject = async (fn, code) => { try { await fn(); } catch (e) { if (e.code === code) return; throw e; } throw Error(`Expected ${code}`); };
    return { vaultId: v.vaultId, state: s };
  }, { phrase, resume });
}
async function seed(page) {
  await page.evaluate(async () => {
    await execute({ type: "vision.create", entity_id: s.vision, payload: { vision: "Synthetic private future canary", annual_direction: "Synthetic annual direction" } });
    await execute({ type: "cycle.create", payload: { id: s.cycle, title: "Synthetic cycle", mission: "Synthetic mission", identity: "explorer", color: "#4CAF50", start_date: day(1), timezone: "Europe/London", vision_id: s.vision } });
    await execute({ type: "goal.create", cycle_id: s.cycle, payload: { id: s.goal, title: "Synthetic goal", baseline: "0", target: "100", target_date: day(12, 6) } });
    for (const kind of ["daily", "quota"]) await execute({ type: "habit.create", cycle_id: s.cycle, payload: { id: s[kind], goal_id: s.goal, title: `Synthetic ${kind}`, schedule: { id: crypto.randomUUID(), effective_week: 1, kind, quota: 2, target_type: kind === "daily" ? "binary" : "count", target: kind === "daily" ? "1" : "2" } } });
    await execute({ type: "cycle.start", entity_id: s.cycle, expected_revision: 1, payload: {} });
  });
}
async function weeks(page, from, to) {
  let result;
  for (let current = from; current <= to; current++) {
    // A real user interacts between weeks; do not disable the production inactivity policy.
    await page.mouse.click(1, 1);
    result = await page.evaluate(async ({ from, to }) => {
    const samples = window.workload ??= { record: [], correct: [], dashboard: [] };
    const timed = async (key, fn) => {
      const phases = {};
      window.measurePhase = (name, ms, count) => {
        const p = phases[name] ??= { ms: 0, count: 0 };
        p.ms += ms; p.count += count;
      };
      const start = performance.now();
      const value = await fn();
      samples[key].push(performance.now() - start);
      delete window.measurePhase;
      if (phases.selection) (samples.phases ??= []).push({ key, phases });
      return value;
    };
    for (let week = from; week <= to; week++) {
      at(day(week));
      await execute({ type: "week.confirm", cycle_id: s.cycle, week, payload: {} });
      let plan = await q.week(s.cycle, week);
      const dated = plan.occurrences.filter(o => o.data.slot === 0).sort((a, b) => a.data.scheduled_date.localeCompare(b.data.scheduled_date));
      const slots = plan.occurrences.filter(o => o.data.slot > 0).sort((a, b) => a.data.slot - b.data.slot);
      if (week === 1) {
        const extra = crypto.randomUUID();
        await execute({ type: "week.revise", cycle_id: s.cycle, week, expected_revision: 1, payload: { reason: "Synthetic future addition", one_offs: [{ id: extra, goal_id: s.goal, title: "Synthetic one-off", scheduled_date: day(1, 6), target_type: "quantity", target: "0.000001" }] } });
        s.oneOff = extra;
      }
      for (let i = 0; i < Math.min(3, dated.length); i++) {
        const o = dated[i]; at(o.data.scheduled_date);
        const id = crypto.randomUUID();
        const payload = { id, local_date: o.data.scheduled_date, value: i === 0 ? "1" : "0", status: i === 2 ? "skipped" : "recorded", reason: i === 2 ? "Synthetic skip" : "" };
        await timed("record", () => execute({ type: "activity.record", entity_id: o.id, payload }));
        if (i !== 1) await timed("correct", () => execute({ type: "activity.correct", entity_id: id, expected_revision: 1,
          payload: { ...payload, note: "Synthetic corrected annotation", reason: "Synthetic annotation correction" } }));
        const dashboard = await timed("dashboard", () => q.dashboard(s.cycle));
        if (!dashboard.today.dated.some(item => item.log?.id === id)) throw Error("Dashboard missed committed activity");
        if (week === 1 && i === 1) { s.correction = id; s.correctedDay = o.data.scheduled_date; }
      }
      at(day(week, 6));
      for (let i = 0; i < slots.length; i++) await execute({ type: "activity.record", entity_id: slots[i].id, payload: { id: crypto.randomUUID(), local_date: day(week, 6), value: i === 0 ? "2" : "1" } });
      if (week === 1) {
        await execute({ type: "activity.correct", entity_id: s.correction, expected_revision: 1, payload: { id: s.correction, local_date: s.correctedDay, value: "1", reason: "Synthetic audited correction" } });
        await execute({ type: "activity.record", entity_id: s.oneOff, payload: { id: crypto.randomUUID(), local_date: day(1, 6), value: "0.000001" } });
        await execute({ type: "activity.extra", payload: { id: crypto.randomUUID(), habit_id: s.daily, local_date: day(1, 6), value: "1" } });
        for (let offset = 0; offset < 7; offset++) await execute({ type: "journal.save", kind: "morning", cycle_id: s.cycle, day: day(1, offset), entity_id: crypto.randomUUID(), expected_revision: 0, payload: { data: { energy: 4, intention: "Synthetic intention" }, reason: "Synthetic backfill" } });
        for (const kind of ["evening", "note"]) await execute({ type: "journal.save", kind, cycle_id: s.cycle, day: day(1, 6), entity_id: crypto.randomUUID(), expected_revision: 0, payload: { data: kind === "note" ? { note: "Synthetic private note canary" } : { reflection: "Synthetic reflection" } } });
        // Appended before future boundaries. Confirmed week one remains untouched.
        for (const [effective_week, enabled, kind, weekdays] of [[3, true, "weekdays", [1, 3, 5]], [5, false, "daily", []], [6, true, "daily", []]]) {
          await execute({ type: "schedule.append", entity_id: s.daily, expected_revision: (await row(s.daily)).local_revision, payload: { id: crypto.randomUUID(), effective_week, enabled, kind, weekdays, target_type: "binary", target: "1" } });
        }
        for (const [effective_week, enabled] of [[5, false], [6, true]]) await execute({ type: "schedule.append", entity_id: s.quota, expected_revision: (await row(s.quota)).local_revision, payload: { id: crypto.randomUUID(), effective_week, enabled, kind: "quota", quota: 2, target_type: "count", target: "2" } });
      }
      if ([1, 12].includes(week)) await execute({ type: "outcome.record", entity_id: s.goal, payload: { id: crypto.randomUUID(), local_date: day(week, 6), value: week === 1 ? "10" : "110" } });
      await execute({ type: "journal.save", kind: "review", cycle_id: s.cycle, week, entity_id: crypto.randomUUID(), expected_revision: 0, payload: { data: { wins: "Synthetic weekly review", confidence: 3 } } });
    }
    return { score: await q.scores(s.cycle), state: s, vaultId: v.vaultId, recordCount: (await q.records()).length, auditCount: (await q.history()).length, pendingCount: (await q.pending()).length };
    }, { from: current, to: current });
  }
  return result;
}

test("D01-D08 complete 12-week offline lifecycle with actual browser process restart", async ({ launcher, origin, output, name, restrictNetwork, assert }) => {
  // Leave room for WebKit's nested IndexedDB filenames on Windows.
  const profile = `${output}/p/${crypto.randomUUID()}`;
  let context, page;
  async function open(resume) {
    context = await launcher.launchPersistentContext(profile, { headless: true }); await restrictNetwork(context);
    page = context.pages()[0]; await page.goto(origin); await page.waitForFunction(() => !!window.domainTest);
    await setup(page, resume); await context.setOffline(true);
  }
  try {
    await open(); await seed(page);
    const midway = await weeks(page, 1, 6);
    console.log(`${name}: offline scenario weeks 1-6 committed; restarting browser process`);
    assert.equal(midway.score.total, 38); assert.equal(midway.score.completed, 12);
    const first = await page.evaluate(() => workload);
    await context.close(); await open({ vaultId: midway.vaultId, state: midway.state });
    const reopened = await page.evaluate(async () => ({ records: (await q.records()).length, history: (await q.history()).length, pending: (await q.pending()).length }));
    assert.deepEqual(reopened, { records: midway.recordCount, history: midway.auditCount, pending: midway.pendingCount });
    const end = await weeks(page, 7, 12);
    console.log(`${name}: offline scenario weeks 7-12 committed; verifying archive and copy`);
    assert.equal(end.score.total, 92); assert.equal(end.score.completed, 24);
    const second = await page.evaluate(() => workload);
    for (const key of Object.keys(first)) first[key].push(...second[key]);
    await writeFile(`${output}/workload-${name}.json`, JSON.stringify(first));
    // Independent expectation: 2*9 + 2*5 + 0 + 7*9 + one future addition = 92.
    const final = await page.evaluate(async () => {
      await execute({ type: "cycle.end", entity_id: s.cycle, expected_revision: 2, payload: { reason: "Synthetic completed cycle" } });
      await execute({ type: "journal.save", kind: "retrospective", cycle_id: s.cycle, entity_id: crypto.randomUUID(), expected_revision: 0, payload: { data: { wins: "Synthetic retrospective", reset_week: true } } });
      await execute({ type: "cycle.archive", entity_id: s.cycle, expected_revision: 3, payload: { reason: "Synthetic archive" } });
      await mustReject(() => execute({ type: "goal.create", cycle_id: s.cycle, payload: { id: crypto.randomUUID(), title: "Forbidden", baseline: "0", target: "1", target_date: day(12, 6) } }), "ARCHIVED");
      const copyCmd = { command_id: crypto.randomUUID(), type: "cycle.copy", entity_id: s.cycle, payload: { id: crypto.randomUUID(), title: "Synthetic copied cycle", mission: "", identity: "builder", color: "#4CAF50", start_date: "2028-04-03", timezone: "Europe/London", habit_ids: [s.daily, s.quota] } };
      const copied = await execute(copyCmd), replay = await execute(copyCmd);
      const pending = await q.pending();
      const raw = JSON.stringify(await v.db.packets.toArray());
      const records = await q.records();
      const history = await q.history();
      const full = (await q.reflection(s.cycle)).report;
      const empty = (await q.reflection(s.cycle, 5)).report;
      return { insights: await q.insights(s.cycle), score: await q.scores(s.cycle), copied, replay,
        archive: { score: full.score, weeks: full.weeks.map(w => w.percent), paired: full.energy_association,
          reset: full.journals.some(j => j.data.kind === "retrospective" && j.data.data.reset_week),
          filtered: empty.habits.every(h => !h.total) && empty.weekdays.every(d => !d.total) && !empty.energy_association.paired_days },
        copyKinds: (await q.records(undefined, copied.entity_id)).map(r => r.kind).sort(), copyScore: await q.scores(copied.entity_id),
        leaks: ["Synthetic", s.cycle, s.goal, s.vision, "2028-01-03"].filter(x => raw.includes(x)),
        packetsUseDomainIds: (await v.db.packets.toArray()).filter(p => p.purpose === "records" && records.some(r => r.id === p.id)).length,
        aliases: await q.aliases(), pending: pending.length, allDigests: (await Promise.all(pending.map(async p => await domainTest.digest(p.intent) === p.digest))).every(Boolean),
        allUnbound: pending.every(p => p.intent.origin_device_id === null && p.receipt === null),
        allMutationsAudited: records.every(r => r.server_revision === null && pending.some(p => p.intent.operation_id === r.last_operation) &&
          (history.some(a => a.entity_id === r.id && a.operation_id === r.last_operation))), violations: window.violations };
    });
    assert.deepEqual(final.copied, final.replay); assert.equal(final.copyScore.total, 0); assert.equal(final.copyScore.percent, null);
    assert.deepEqual(final.copyKinds, ["cycle", "goal", "habit", "habit", "schedule", "schedule"]);
    assert.deepEqual(final.leaks, []); assert.ok(final.allDigests && final.allUnbound && final.allMutationsAudited);
    assert.equal(final.packetsUseDomainIds, 0); assert.equal(final.score.percent, 100 * 24 / 92);
    assert.equal(final.insights.outcomes[0].progress_percent, 110); assert.equal(final.insights.energy_association.paired_days, 7);
    assert.deepEqual(final.archive.score, final.score);
    assert.deepEqual(final.archive.weeks, final.insights.weeks.map(w => w.percent));
    assert.deepEqual(final.archive.paired, final.insights.energy_association);
    assert.ok(final.archive.reset && final.archive.filtered);
    assert.equal(final.insights.weeks[4].percent, null); assert.deepEqual(final.violations, []);
  } finally { await context?.close(); }
});

test("reviewed weekly proposal rejects changes before confirmation", async ({ page, context, assert }) => {
  await setup(page); await context.setOffline(true); await seed(page);
  const result = await page.evaluate(async () => {
    const before = await q.planning(undefined, 2);
    await execute({ type: "habit.edit", entity_id: s.daily, expected_revision: 1, payload: { title: "Changed after review" } });
    const confirm = { type: "week.confirm", command_id: crypto.randomUUID(), cycle_id: s.cycle, week: 2, payload: {} };
    const count = (await q.pending()).length;
    await mustReject(() => d.execute(confirm, before.reviewedProposal), "REVISION_CONFLICT");
    const fresh = await q.planning(undefined, 2);
    if (fresh.week || count !== (await q.pending()).length) throw Error("Stale proposal committed");
    const first = await d.execute(confirm, fresh.reviewedProposal);
    const replay = await d.execute(confirm, fresh.reviewedProposal);
    await mustReject(() => d.execute({ ...confirm, command_id: crypto.randomUUID() }, fresh.reviewedProposal), "REVISION_CONFLICT");
    return [first.entity_id === replay.entity_id, (await q.pending()).length - count, (await q.week(s.cycle, 2)).score.total];
  });
  assert.deepEqual(result, [true, 1, 9]);
});

test("D02-D05 lifecycle restrictions, revisions, uniqueness and immutable late supplements", async ({ page, context, assert }) => {
  await setup(page); await context.setOffline(true); await seed(page);
  const result = await page.evaluate(async () => {
    await execute({ type: "vision.edit", entity_id: s.vision, expected_revision: 1, payload: { vision: "Synthetic edited future" } });
    if ((await row(s.cycle)).data.vision_snapshot.data.vision !== "Synthetic private future canary") throw Error("Mutable vision snapshot");
    for (let i = 0; i < 4; i++) await execute({ type: "goal.create", cycle_id: s.cycle, payload: { id: crypto.randomUUID(), title: "Synthetic", baseline: "0", target: "1", target_date: day(12, 6) } });
    await mustReject(() => execute({ type: "goal.create", cycle_id: s.cycle, payload: { id: crypto.randomUUID(), title: "Sixth", baseline: "0", target: "1", target_date: day(12, 6) } }), "GOAL_LIMIT");
    await mustReject(() => execute({ type: "habit.create", cycle_id: s.cycle, payload: { id: crypto.randomUUID(), goal_id: crypto.randomUUID(), title: "Invalid", schedule: { id: crypto.randomUUID(), effective_week: 2, kind: "daily", target_type: "binary", target: "1" } } }), "NOT_FOUND");
    at(day(2)); await mustReject(() => execute({ type: "week.confirm", cycle_id: s.cycle, week: 1, payload: {} }), "LATE_DECLARATION_REQUIRED");
    const confirmed = await execute({ type: "week.confirm", cycle_id: s.cycle, week: 1, payload: {}, late_reason: "Synthetic late offline planning" });
    const original = (await q.pending()).find(p => p.intent.operation_id === confirmed.operation_id);
    await execute({ type: "late.declare", payload: { operation_id: confirmed.operation_id, reason: "Synthetic supplemental evidence" } });
    const unchanged = (await q.pending()).find(p => p.intent.operation_id === confirmed.operation_id);
    if (domainTest.canonical(original) !== domainTest.canonical(unchanged)) throw Error("Mutated intent");
    await mustReject(() => execute({ type: "schedule.append", entity_id: s.daily, expected_revision: 1, late_reason: "Late", payload: { id: crypto.randomUUID(), effective_week: 1, kind: "daily", target_type: "binary", target: "1" } }), "CONFIRMED_IMMUTABLE");
    const o = (await q.week(s.cycle, 1)).occurrences.find(o => o.data.slot === 0);
    const command = { command_id: crypto.randomUUID(), type: "activity.record", entity_id: o.id, payload: { id: crypto.randomUUID(), local_date: o.data.scheduled_date, value: "0", status: "missed", reason: "Synthetic late record" } };
    const saved = await execute(command), replay = await execute(command);
    await mustReject(() => execute({ ...command, payload: { ...command.payload, value: "1", status: "recorded" } }), "ID_REUSE");
    await mustReject(() => execute({ ...command, command_id: crypto.randomUUID(), payload: { ...command.payload, id: crypto.randomUUID() } }), "DUPLICATE_ALLOCATION");
    const journal = { type: "journal.save", kind: "note", cycle_id: s.cycle, day: day(2), entity_id: crypto.randomUUID(), expected_revision: 0, payload: { data: { note: "Synthetic note" } } };
    const j = await execute(journal);
    await mustReject(() => execute(journal), "REVISION_CONFLICT");
    await mustReject(() => execute({ ...journal, expected_revision: 1 }), "REASON_REQUIRED");
    const corrected = await execute({ ...journal, expected_revision: 1, payload: { data: { note: "Synthetic correction" }, reason: "Synthetic correction reason" } });
    await execute({ type: "habit.archive", entity_id: s.daily, expected_revision: 1, payload: { reason: "Synthetic habit archive" } });
    await mustReject(() => execute({ type: "habit.edit", entity_id: s.daily, expected_revision: 2, payload: { title: "Synthetic archived description correction" } }), "ARCHIVED");
    if ((await q.week(s.cycle, 1)).occurrences.find(r => r.id === o.id).data.title !== o.data.title) throw Error("Historical title changed");
    return { saved, replay, corrected, j, history: await q.history(j.entity_id), aliases: await q.aliases() };
  });
  assert.deepEqual(result.saved, result.replay); assert.equal(result.corrected.entity_id, result.j.entity_id);
  assert.equal(result.history.length, 2); assert.ok(result.aliases.every(a => a.canonical_id === null));
});

test("atomic multi-record rollback, quota fault and lock during preparation", async ({ page, context, assert }) => {
  await setup(page); await context.setOffline(true); await seed(page);
  const result = await page.evaluate(async () => {
    const before = await v.db.packets.count(); const nonces = await v.db.nonces.count(); let writes = 0;
    const hook = function () { if (++writes === 3) throw new DOMException("Synthetic quota failure", "QuotaExceededError"); };
    v.db.packets.hook("creating", hook);
    let failure;
    try { await execute({ type: "week.confirm", cycle_id: s.cycle, week: 1, payload: {} }); } catch (e) { failure = e.code; }
    v.db.packets.hook("creating").unsubscribe(hook);
    const after = await v.db.packets.count(); const consumed = await v.db.nonces.count() > nonces;
    await execute({ type: "week.confirm", cycle_id: s.cycle, week: 1, payload: {} });
    const saved = await v.db.packets.count();
    let began; const started = new Promise(r => { began = r; }); let release; const gate = new Promise(r => { release = r; });
    const stale = v.transact(["records"], async () => { began(); await gate; return { writes: [], result: "must not return" }; }).catch(e => e.code);
    await started; const locked = v.lock(); release(); const staleCode = await stale; await locked;
    return { before, after, consumed, failure, saved, remains: await v.db.packets.count(), staleCode };
  });
  assert.equal(result.before, result.after); assert.ok(result.consumed); assert.equal(result.failure, "STORAGE_FULL_NOT_SAVED");
  assert.equal(result.saved, result.remains); assert.ok(["LOCKED", "STALE_STATE"].includes(result.staleCode));
});

test("cooperating tabs serialize command validation and reject stale revisions", async ({ page, context, origin, assert }) => {
  const info = await setup(page); await seed(page);
  const second = await context.newPage(); await second.goto(origin); await second.waitForFunction(() => !!window.domainTest);
  await setup(second, info);
  await context.setOffline(true);
  const results = await Promise.all([page, second].map(p => p.evaluate(async () => {
    const command = { type: "vision.edit", entity_id: s.vision, expected_revision: 1, payload: { vision: "Synthetic race" } };
    return d.execute({ ...command, command_id: crypto.randomUUID() }).then(() => "saved", e => e.code);
  })));
  assert.deepEqual(results.sort(), ["REVISION_CONFLICT", "saved"].sort());
});

test("D02-D06 exact duration/quantity, limits, goal lifecycle, UTF-8 bounds and query isolation", async ({ page, context, assert }) => {
  await setup(page); await context.setOffline(true); await seed(page);
  const result = await page.evaluate(async () => {
    const before = await v.db.packets.count();
    await mustReject(() => execute({ type: "vision.create", entity_id: crypto.randomUUID(), payload: { vision: "🌱".repeat(4000) } }), "INTENT_TOO_LARGE");
    if (await v.db.packets.count() !== before) throw Error("Oversize input committed");
    const another = crypto.randomUUID();
    await execute({ type: "cycle.create", payload: { id: another, title: "Synthetic second", mission: "", identity: "zen", color: "#4CAF50", start_date: day(1), timezone: "Europe/London" } });
    await execute({ type: "goal.create", cycle_id: another, payload: { id: crypto.randomUUID(), title: "Synthetic second goal", baseline: "0", target: "1", target_date: day(12, 6) } });
    await mustReject(() => execute({ type: "cycle.start", entity_id: another, expected_revision: 1, payload: {} }), "ACTIVE_CYCLE_LIMIT");
    for (const target_type of ["duration", "quantity"]) await execute({ type: "habit.create", cycle_id: s.cycle, payload: { id: crypto.randomUUID(), goal_id: s.goal, title: `Synthetic ${target_type}`, schedule: { id: crypto.randomUUID(), effective_week: 2, kind: "weekdays", weekdays: [1], target_type, target: "0.000003" } } });
    // More than 32 final packets exercises multiple durable nonce-reservation batches.
    await execute({ type: "habit.create", cycle_id: s.cycle, payload: { id: crypto.randomUUID(), goal_id: s.goal, title: "Synthetic batch", schedule: { id: crypto.randomUUID(), effective_week: 2, kind: "daily", target_type: "binary", target: "1" } } });
    await execute({ type: "week.confirm", cycle_id: s.cycle, week: 2, payload: {} });
    const plan = await q.week(s.cycle, 2); at(day(2));
    for (const o of plan.occurrences.filter(o => ["duration", "quantity"].includes(o.data.target_type))) {
      const id = crypto.randomUUID();
      await execute({ type: "activity.record", entity_id: o.id, payload: { id, local_date: day(2), value: "0.000001" } });
      if ((await q.today(s.cycle)).dated.find(r => r.id === o.id).state !== "partial") throw Error("Precision lost");
      await execute({ type: "activity.correct", entity_id: id, expected_revision: 1, payload: { id, local_date: day(2), value: "0.000003", reason: "Synthetic precise correction" } });
    }
    const g = (await row(s.goal)).data;
    await execute({ type: "goal.edit", entity_id: s.goal, expected_revision: 1, payload: { id: s.goal, title: g.title, motivation: g.motivation, baseline: g.baseline, target: g.target, unit: g.unit, target_date: g.target_date, active: false, reason: "Synthetic pause" } });
    const retained = await q.week(s.cycle, 2); const future = await q.week(s.cycle, 3);
    const outcomeId = crypto.randomUUID();
    await execute({ type: "outcome.record", entity_id: s.goal, payload: { id: outcomeId, local_date: day(2), value: "0.000001" } });
    await execute({ type: "outcome.correct", entity_id: outcomeId, expected_revision: 1, payload: { id: outcomeId, local_date: day(2), value: "0.000002", reason: "Synthetic correction" } });
    const packetCount = await v.db.packets.count();
    const retry = { type: "outcome.record", entity_id: s.goal, payload: { id: outcomeId, local_date: day(2), value: "0.000002", reason: "Synthetic correction" } };
    await execute(retry);
    return { total: retained.score.total, completed: retained.score.completed, future: future.occurrences.length,
      aliases: await q.aliases(), insights: await q.insights(s.cycle), retryNoWrites: packetCount === await v.db.packets.count() };
  });
  assert.equal(result.total, 18); assert.equal(result.completed, 2); assert.equal(result.future, 0); assert.ok(result.retryNoWrites);
  assert.equal(result.insights.outcomes[0].value, "0.000002"); assert.equal(result.insights.energy_association.energy_groups.length, 0);
});

test("natural-key uniqueness is transactional across tabs", async ({ page, context, origin, assert }) => {
  const info = await setup(page); await seed(page);
  const second = await context.newPage(); await second.goto(origin); await second.waitForFunction(() => !!window.domainTest); await setup(second, info);
  await context.setOffline(true);
  const results = await Promise.all([page, second].map(p => p.evaluate(async () => execute({ type: "journal.save", kind: "note", cycle_id: s.cycle,
    day: day(1), entity_id: crypto.randomUUID(), expected_revision: 0, payload: { data: { note: "Synthetic concurrent note" } } }).then(() => "saved", e => e.code))));
  assert.deepEqual(results.sort(), ["REVISION_CONFLICT", "saved"].sort());
  assert.equal(await page.evaluate(async () => (await q.records("journal")).length), 1);
});

test("lock fences commands before asynchronous intent hashing", async ({ page, assert }) => {
  await setup(page);
  const result = await page.evaluate(async phrase => {
    const original = crypto.subtle.digest.bind(crypto.subtle);
    let entered, release;
    const started = new Promise(r => { entered = r; }), gate = new Promise(r => { release = r; });
    crypto.subtle.digest = async (...args) => { entered(); await gate; return original(...args); };
    try {
      const pending = execute({ type: "vision.create", entity_id: crypto.randomUUID(), payload: { vision: "Synthetic stale command" } }).then(() => "saved", e => e.code);
      await started;
      const held = (await navigator.locks.query()).held.some(l => l.name === `doable:${v.vaultId}:writer`);
      await v.lock(); const reopening = v.unlock(phrase); release();
      const outcome = await pending; await reopening;
      return { held, outcome, records: (await q.records()).length, pending: (await q.pending()).length };
    } finally { crypto.subtle.digest = original; }
  }, phrase);
  assert.equal(result.held, true); assert.equal(result.outcome, "LOCKED");
  assert.equal(result.records, 0); assert.equal(result.pending, 0);
});
