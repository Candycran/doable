// Synthetic data is created through the real domain in a disposable browser.
// Reload removes the seed bundle before any production screen is exercised.
import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

export async function seed({ phrase, owner_id, device_id, device_secret, withReceipt = false }) {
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
  if (withReceipt) {
    const vision = await execute({ type:"vision.create", entity_id:id(), payload:{vision:"Synthetic receipt fixture"} });
    const pending = (await storage.queue()).find(p=>p.intent.operation_id===vision.operation_id);
    await storage.mark(vision.operation_id,"acknowledged",{
      operation_id:vision.operation_id,digest:pending.digest,status:"accepted",result:{server_received_at:date+"T12:00:00Z"}
    });
  }
  await vault.close();
  return kit;
}

export async function daily({ engine, page, context, root, origin, phrase, owner_id, device_id, device_secret,
  unlock, tab, button, click, fill, see, intercept, label }) {
  const dir = path.join(root, "tmp/phase04d/daily");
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
  const keyboard = async (fields, name, primary, height) => {
    await page.setViewportSize({ width: 320, height });
    for (const field of fields) {
      const input = page.getByLabel(field, { exact: true });
      await input.focus();
      await page.waitForFunction(() => {
        const view = document.querySelector('[data-testid="content"]').getBoundingClientRect();
        const field = document.activeElement.getBoundingClientRect();
        return field.top >= view.top - 1 && field.bottom <= view.bottom + 1;
      });
    }
    await capture(name, 320, height);
    const submit = button(primary);
    await submit.scrollIntoViewIfNeeded();
    const box = await submit.boundingBox();
    assert.ok(box && box.y >= 0 && box.y + box.height <= height);
    await page.setViewportSize({ width: 390, height: 844 });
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
  // Warm the real static worker with HTTP caching enabled, as in the access suite.
  if (engine === "firefox") {
    await context.unroute("**/*", intercept);
    await fill("Local passphrase", "unrelated temporary validation input");
    await click("Unlock");
    await page.getByRole("alert").waitFor();
  }
  await context.setOffline(true);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  label("offline dashboard");
  await unlock();
  await see("Build momentum");
  await see("0 of 23 committed");
  await see("Offline");
  await capture("07A");
  await tab("Today");
  await see("0 of 3 complete");
  await see("10 pending sync");
  await page.setViewportSize({ width: 320, height: 568 });
  await capture("08A", 320, 568);
  const brand = await page.getByText("Doable", { exact: true }).boundingBox();
  const pending = await page.getByText("10 pending sync", { exact: true }).boundingBox();
  const lock = await button("Lock").boundingBox();
  assert.ok(pending.x - brand.x - brand.width >= 9 && lock.x - pending.x - pending.width >= 9);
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
  await click("Flexible weekly action");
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

  label("atomic activity failure");
  await activity("Read 20 pages");
  await fill("Actual count", "20");
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (row, ...args) {
      if (this.name === "packets" && row.purpose === "outbox") {
        IDBObjectStore.prototype.add = add;
        throw new DOMException("Synthetic quota", "QuotaExceededError");
      }
      return add.call(this, row, ...args);
    };
  });
  await click("Save activity");
  await see("Storage is full. Nothing saved. Free space without clearing Doable data.");
  assert.equal(await page.getByText("Activity saved on device.").count(), 0);
  assert.equal(await page.getByLabel("Actual count").inputValue(), "20");
  await click("Back to Today");
  await see("2 of 3 complete");

  label("morning");
  await tab("Home");
  await see("3 of 23 committed");
  await click("Morning check-in");
  await click("Mood Good");
  await capture("09A");
  await click("Continue");
  await click("Sleep quality Good");
  await click("Energy level 4");
  await capture("09D");
  await click("Continue");
  await fill("Main intention", "Finish my first task");
  await capture("09C");
  await capture("09C", 360, 412);
  label("morning keyboard");
  await click("Add a note");
  await keyboard(["Main intention", "Possible obstacle (optional)", "Morning note"], "09C", "Save check-in", 360);
  await page.setViewportSize({ width: 390, height: 844 });
  await click("Save check-in");
  await see("Check-in saved");
  await see("Finish my first task");
  await capture("09B");
  await click("Open Today");
  await see("2 of 3 complete");
  await tab("Home");
  await see("Morning check-in saved on device.");
  await see("3 of 23 committed");
  await capture("07B");
  await click("Open Today");

  label("evening");
  await click("Start Evening");
  await see("2 of 3 planned activities complete");
  await click("Productivity 4");
  await capture("10A");
  await fill("What went well?", "Practice went well");
  await click("Mood, energy and reflection");
  await click("Mood Great");
  await click("Energy level 3");
  await fill("Reflection", "Small steps");
  label("evening keyboard");
  await keyboard(["What went well?", "What got in the way?", "What will change tomorrow?", "Reflection"], "10A", "Save reflection", 320);
  await click("Save reflection");
  await see("Your day is recorded.");
  await capture("10B");
  if (engine === "chromium") assert.equal(await page.locator("img").evaluateAll(nodes => nodes.some(i => i.src.endsWith(".gif"))), false);
  await click("Finish");
  await see("3 of 23 committed");
  await tab("Today");
  await click("Edit Evening");
  assert.equal(await page.getByLabel("What went well?").inputValue(), "Practice went well");
  await click("Mood, energy and reflection");
  assert.equal(await page.getByLabel("Reflection", { exact: true }).inputValue(), "Small steps");
  await fill("What will change tomorrow?", "Start earlier");
  await fill("Reason", "Add tomorrow’s plan");
  await click("Save reflection");
  await click("Return to Today");

  label("notes and lock");
  await click("Start Daily note");
  await fill("Daily note", "Synthetic note only");
  await click("Save note");
  await see("Note saved on device.");
  await click("Edit Daily note");
  await fill("Daily note", "Unsaved private draft");
  await fill("Reason", "Interrupted change");
  // Hold a worker request before encryption, then discard the vault during the write.
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (msg, ...args) {
      if (msg.method === "seal") {
        Worker.prototype.postMessage = post;
        window.heldWrite = true;
        return;
      }
      return post.call(this, msg, ...args);
    };
  });
  await click("Save note");
  await page.waitForFunction(() => window.heldWrite);
  assert.equal(await page.getByText("Note saved on device.").count(), 0);
  await click("Lock");
  await see("Unlock Doable");
  assert.equal(await page.locator("textarea").count(), 0);
  assert.equal(await page.getByText("Morning walk").count(), 0);
  await unlock();
  await tab("Today");
  await see("2 of 3 complete");
  await click("Edit Daily note");
  assert.equal(await page.getByLabel("Daily note").inputValue(), "Synthetic note only");
  await click("Cancel");
  await click("Edit Morning");
  assert.equal(await button("Mood Good").getAttribute("aria-pressed"), "true");
  await click("Continue");
  assert.equal(await button("Energy level 4").getAttribute("aria-pressed"), "true");
  await click("Continue");
  assert.equal(await page.getByLabel("Main intention").inputValue(), "Finish my first task");
  await fill("Possible obstacle (optional)", "Late start");
  await click("Save check-in");
  await see("Add a reason for this change.");
  await fill("Reason", "Add context");
  await click("Save check-in");
  await click("Open Today");
  await see("2 of 3 complete");
  await tab("Home");
  await see("3 of 23 committed");
  label("reconnect with expired session");
  if (engine === "firefox") await context.route("**/*", intercept);
  await context.setOffline(false);
  await see("Review paused sync");
  await see("3 of 23 committed");
  await click("Review paused sync");
  await click("Continue offline");
  await tab("Today");
  await see("2 of 3 complete");
  label("paused sync, undo and backdate");
  await activity("Morning walk");
  await click("Undo completion");
  await fill("Reason", "Recorded in error");
  await click("Save correction");
  await see("1 of 3 complete");
  await tab("Home");
  await see("2 of 23 committed");
  await tab("Today");
  label("historical skip");
  await click("Monday 21 December");
  await activity("Read 20 pages");
  await click("Skip this activity");
  await click("Save activity");
  await see("Add a reason for this change.");
  await fill("Reason", "Missed the reading session");
  await click("Save activity");
  await see("0 / 20 pages · skipped");
  await tab("Home");
  await see("2 of 23 committed");
  await see("Sync paused");
}
