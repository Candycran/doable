// Synthetic data is created through the real domain in a disposable browser.
// Reload removes the seed bundle before any production screen is exercised.
import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

async function seed({ phrase, owner_id, device_id, device_secret }) {
  const id = () => crypto.randomUUID();
  const vault = new vaultTest.Vault(id());
  const kit = await vault.create(phrase);
  await vault.confirmRecovery(kit);
  const storage = new syncTest.SyncStorage(vault);
  const credentials = { protocol_version: 1, owner_id, device_id, device_secret };
  await storage.bind(credentials);
  await storage.activate({ id: id(), source: "bootstrap", epoch: id(), seq: 0, count: 0, digest: await domainTest.digest([]) }, "initial", credentials);
  const cycle = id(), goal = id();
  let date = "2026-12-07";
  const domain = new domainTest.LocalDomain(vault, () => date + "T12:00:00Z");
  const execute = input => domain.execute({ command_id: id(), ...input });
  await execute({ type: "cycle.create", payload: { id: cycle, title: "Build momentum", mission: "Make time for practice", identity: "builder", color: "#4CAF50", start_date: date, timezone: "Europe/London" } });
  await execute({ type: "goal.create", cycle_id: cycle, payload: { id: goal, title: "Finish portfolio", baseline: "0", target: "100", target_date: "2027-02-27" } });
  for (const [title, target_type, target, unit, kind] of [
    ["Portfolio work", "duration", "30", "minutes", "daily"], ["Read 20 pages", "count", "20", "pages", "daily"],
    ["Morning walk", "binary", "1", "", "daily"], ["Practice drawing", "quantity", "2.5", "pages", "quota"]
  ]) {
    await execute({ type: "habit.create", cycle_id: cycle, payload: { id: id(), goal_id: goal, title,
      schedule: { id: id(), effective_week: 1, kind, quota: 2, target_type, target, unit } } });
  }
  await execute({ type: "cycle.start", entity_id: cycle, expected_revision: 1, payload: {} });
  date = "2026-12-14";
  await execute({ type: "week.confirm", cycle_id: cycle, week: 2, payload: {} });
  const prior = await new domainTest.LocalQueries(vault, () => date + "T12:00:00Z").today(cycle);
  await execute({ type: "activity.record", entity_id: prior.dated.find(o => o.data.title === "Morning walk").id,
    payload: { id: id(), value: "1", local_date: date } });
  date = "2026-12-21";
  await execute({ type: "week.confirm", cycle_id: cycle, week: 3, payload: {} });
  await vault.close();
}

export async function daily({ engine, page, context, root, origin, phrase, owner_id, device_id, device_secret,
  unlock, tab, button, click, fill, see, label }) {
  const dir = path.join(root, "tmp/phase04c/screens");
  await mkdir(dir, { recursive: true });
  const capture = async (name, width = 390, height = 844) => {
    if (engine !== "chromium") return;
    await page.setViewportSize({ width, height });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.images, i => i.decode()));
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth ||
      [...document.querySelectorAll('button,[role=button],[role=tab],textarea,input')].some(el => {
        const box = el.getBoundingClientRect();
        return box.width < 43.9 || box.height < 43.9;
      })), false, name + " control size or viewport");
    await page.screenshot({ path: path.join(dir, name + "-" + width + "x" + height + ".png") });
  };
  label("synthetic enrolment");
  await page.clock.setFixedTime(new Date("2026-12-22T12:00:00Z"));
  await page.goto(origin + "/home");
  await see("Turning your plans into habits.");
  const client = await build({ entryPoints: [path.join(root, "frontend/tests/vault/entry.ts")], bundle: true, write: false, platform: "browser" });
  await page.addScriptTag({ content: client.outputFiles[0].text });
  await page.evaluate(seed, { phrase, owner_id, device_id, device_secret });
  await page.reload();
  await see("Unlock Doable");
  assert.equal(await page.evaluate(() => !!window.vaultTest), false);
  await context.setOffline(true);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  label("offline dashboard");
  await unlock();
  await see("Build momentum");
  await see("0 of 23 committed");
  await capture("07A");
  await tab("Today");
  await see("0 of 3 complete");
  await capture("08A", 320, 568);
  await page.setViewportSize({ width: 390, height: 844 });
  label("record and correct");
  await click("Complete Morning walk");
  await see("1 of 3 complete");
  const activity = title => page.getByRole("button", { name: new RegExp("^" + title + ",") }).click();
  await activity("Portfolio work");
  await capture("08B");
  await fill("Actual duration", "15");
  await click("Save activity");
  await see("15 / 30 minutes · partial");
  await see("1 of 3 complete");
  await activity("Portfolio work");
  await fill("Actual duration", "30");
  await click("Save correction");
  await see("Add a reason for this change.");
  await fill("Reason", "Finished practice");
  await click("Save correction");
  await see("2 of 3 complete");
  await capture("08A");
  await activity("Practice drawing · Session 1");
  await fill("Actual quantity", "2.5");
  await click("Save activity");
  await see("2 of 3 complete");
  await tab("Home");
  await see("3 of 23 committed");
  await see("13%");
  label("return and empty day");
  await click("Ready to begin again?");
  await capture("09E");
  await click("Open Today");
  await click("Next week");
  await see("Make room for your first habit.");
  await capture("08C");
  await click("Return to today");
  await see("2 of 3 complete");
}
