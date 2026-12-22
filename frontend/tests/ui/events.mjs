import assert from "node:assert/strict";
import { build } from "esbuild";
import path from "node:path";
import { mkdir } from "node:fs/promises";

export async function once(page, name, pose) {
  const anim = page.getByTestId("motion-" + name);
  await anim.waitFor({ timeout: 5000 });
  await anim.locator("img").evaluate(i => i.decode());
  await page.getByTestId("pose-" + pose).waitFor({ timeout: 3500 });
  assert.equal(await anim.count(), 0);
}

async function seed({ phrase, owner_id, device_id, device_secret }) {
  const id = () => crypto.randomUUID();
  const vault = new vaultTest.Vault(id());
  await vault.confirmRecovery(await vault.create(phrase));
  const storage = new syncTest.SyncStorage(vault);
  const credentials = { protocol_version: 1, owner_id, device_id, device_secret };
  await storage.bind(credentials);
  await storage.activate({ id: id(), source: "bootstrap", epoch: id(), seq: 0, count: 0, digest: await domainTest.digest([]) }, "initial", credentials);
  let date = "2026-12-07";
  const clock = () => date + "T12:00:00Z";
  const domain = new domainTest.LocalDomain(vault, clock);
  const execute = input => domain.execute({ command_id: id(), ...input });
  const cycle = id(), goal = id(), habit = id();
  await execute({ type: "cycle.create", payload: { id: cycle, title: "Practice", mission: "Make prints", identity: "builder",
    color: "#4CAF50", start_date: date, timezone: "Europe/London" } });
  await execute({ type: "goal.create", cycle_id: cycle, payload: { id: goal, title: "New series", baseline: "0", target: "10", target_date: "2027-02-27" } });
  for (const title of ["Cut", "Print"]) await execute({ type: "habit.create", cycle_id: cycle,
    payload: { id: title === "Cut" ? habit : id(), goal_id: goal, title, schedule: {
      id: id(), effective_week: 1, kind: "weekdays", weekdays: [1], target_type: "binary", target: "1" } } });
  await execute({ type: "cycle.start", entity_id: cycle, expected_revision: 1, payload: {} });
  for (const [i, day] of ["2026-12-07", "2026-12-14", "2026-12-21"].entries()) {
    date = day;
    await execute({ type: "week.confirm", cycle_id: cycle, week: i + 1, payload: {} });
    if (!i) {
      const plan = await new domainTest.LocalQueries(vault, clock).today(cycle);
      await execute({ type: "activity.record", entity_id: plan.dated[0].id, payload: { id: id(), local_date: date, value: "1" } });
    }
  }
  const edit = await execute({ type: "habit.edit", entity_id: habit, expected_revision: 1, payload: { title: "Cut blocks" } });
  const p = (await storage.queue()).find(i => i.intent.operation_id === edit.operation_id);
  await storage.acknowledge({ operation_id: edit.operation_id, digest: p.digest, status: "conflict",
    result: { conflict_id: id(), server_received_at: clock() } }, undefined,
    { versions: { server: { revision: 2, data: { title: "Cut paper", note: "Measure first" } } } });
  await vault.close();
}

export async function events({ engine, page, root, origin, phrase, owner_id, device_id, device_secret,
  unlock, tab, button, click, fill, see, label }) {
  label("isolated motion setup");
  await page.clock.setFixedTime(new Date("2026-12-21T12:00:00Z"));
  await page.goto(origin + "/home");
  await see("Turning your plans into habits.");
  const client = await build({ entryPoints: [path.join(root, "frontend/tests/vault/entry.ts")], bundle: true, write: false, platform: "browser" });
  await page.addScriptTag({ content: client.outputFiles[0].text });
  await page.evaluate(seed, { phrase, owner_id, device_id, device_secret });
  await page.reload();
  await see("Unlock Doable");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await unlock();
  label("idle and recovery");
  await once(page, "idle", "sit");
  await click("Ready to begin again?");
  await once(page, "recovery", "encourage");
  await click("Open Today");
  label("completion and milestone");
  await click("Complete Print");
  await once(page, "habit", "sit");
  await see("1 of 2 complete");
  await click("Complete Cut");
  await once(page, "milestone", "sit");
  await see("2 of 2 complete");
  await tab("Home");
  await page.getByTestId("motion-idle").waitFor();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByTestId("pose-sit").waitFor();
  label("weekly planner and morning motion");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await tab("Plan");
  await click("Week 4");
  await click("Open weekly plan");
  await once(page, "planning", "planner");
  await tab("Home");
  await click("Morning check-in");
  await click("Mood Good");
  await click("Continue");
  await click("Sleep quality Good");
  await click("Energy level 4");
  await click("Continue");
  await fill("Main intention", "Prepare ink");
  await click("Save check-in");
  await once(page, "morning", "celebrate");
  await click("Open Today");
  label("conflict review");
  await tab("More");
  await click("Sync and storage");
  await click("Check local status");
  await click("Review conflicts");
  await see("Review conflicting edit");
  assert.ok(await button("Confirm resolution").isDisabled());
  await click("Resolve Keep server");
  assert.ok(await button("Confirm resolution").isDisabled());
  await fill("Reason", "Reviewed both titles");
  if (engine === "chromium") {
    const dir = path.join(root, "tmp/phase05/screens");
    await mkdir(dir, { recursive: true });
    for (const [width, height] of [[320,568],[360,800],[430,932],[390,844]]) {
      await page.setViewportSize({ width, height });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: path.join(dir, "24B-" + width + "x" + height + ".png") });
    }
  }
  await click("Confirm resolution");
  await see("Resolution saved on this device. Check sync for the server result.");
  await see("Resolution already queued.");
  assert.equal(await button("Confirm resolution").count(), 0);
}
