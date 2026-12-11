import assert from "node:assert/strict";
import { devices, results, record, pass, device, command, sync, read, day } from "./acceptance.mjs";
try {
  const a = await device(), cycles = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  const goal = async (d, cycle, title) => command(d, { type: "goal.create", cycle_id: cycle, payload: { id: crypto.randomUUID(), title, baseline: "0", target: "10", target_date: day(12, 6) } });
  for (const cycle of cycles) {
    await command(a, { type: "cycle.create", payload: { id: cycle, title: "Synthetic concurrency", mission: "", start_date: day(1), timezone: "Europe/London", identity: "builder", color: "#E24A33", vision_id: null } });
    await goal(a, cycle, "Synthetic first goal");
  }
  for (let i = 0; i < 3; i++) await goal(a, cycles[0], `Synthetic existing goal ${i}`);
  await sync(a); const b = await device();
  await a.context.setOffline(true); await b.context.setOffline(true);
  const additions = [await goal(a, cycles[0], "Synthetic device A fifth"), await goal(b, cycles[0], "Synthetic device B fifth")];
  await a.context.setOffline(false); await b.context.setOffline(false);
  await Promise.all([sync(a), sync(b)]);
  const states = await Promise.all([a, b].map((d, i) => d.page.evaluate(async id => (await coordinator.storage.queue()).find(p => p.intent.operation_id === id).state, additions[i].operation_id)));
  assert.deepEqual([...states].sort(), ["acknowledged", "conflict"]);
  const loser = states.indexOf("conflict");
  assert.ok(await read([a, b][loser], "goal", additions[loser].entity_id));
  const observer = await device();
  assert.equal(await observer.page.evaluate(id => queries.records("goal", id).then(r => r.filter(g => g.data.active).length), cycles[0]), 5);
  await pass("Simultaneous fifth-goal proposals serialize to five authoritative goals and retain the rejected sixth locally");
  await a.context.setOffline(true); await b.context.setOffline(true);
  const starts = [];
  for (const [i, d] of [a, b].entries()) starts.push(await command(d, { type: "cycle.start", entity_id: cycles[i + 1], expected_revision: (await read(d, "cycle", cycles[i + 1])).local_revision, payload: {} }));
  await a.context.setOffline(false); await b.context.setOffline(false);
  await Promise.all([sync(a), sync(b)]);
  const startsStates = await Promise.all([a, b].map((d, i) => d.page.evaluate(async id => (await coordinator.storage.queue()).find(p => p.intent.operation_id === id).state, starts[i].operation_id)));
  assert.deepEqual([...startsStates].sort(), ["acknowledged", "conflict"]);
  await sync(observer);
  assert.equal(await observer.page.evaluate(() => queries.records("cycle").then(r => r.filter(c => c.data.status === "active").length)), 1);
  await pass("Concurrent independently enrolled cycle starts preserve the single-active-cycle constraint and losing intent");
  results.complete = true;
} catch (error) { results.failure = String(error.stack).slice(0, 2500); throw error; }
finally { for (const d of devices) await d.context?.close(); await record(results.current); }
