// Start with the empty bootstrap from secureAccess. No vault seeding or domain injection.
import assert from "node:assert/strict";
import path from "node:path";
import { mkdir } from "node:fs/promises";

export async function firstUse({ engine, root, page, context, button, click, see, fill, tab, unlock, expire, label }) {
  const planning = process.argv.includes("--planning") ? await import("./planning.mjs") : null;
  const reflection = process.argv.includes("--reflection");
  const dir = path.join(root, reflection ? "tmp/phase05/screens" : planning ? "tmp/phase05a/screens" : "tmp/phase04d/screens");
  await mkdir(dir, { recursive: true });
  const capture = async (name, all = true) => {
    if (engine !== "chromium" || (reflection && !/^(1[567]|2[2345])/.test(name))) return;
    for (const [width, height] of all ? [[320, 568], [360, 800], [430, 932], [390, 844]] : [[390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(async reset => {
        if (reset) document.querySelector('[data-testid="content"]').scrollTop = 0;
        await document.fonts.ready;
        await Promise.all(Array.from(document.images, image => image.decode()));
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }, !!planning);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth ||
        [...document.querySelectorAll('button,[role=button],[role=tab],input,textarea')].some(control => {
          const b = control.getBoundingClientRect();
          return b.width < 43.9 || b.height < 43.9 || b.x < -1 || b.right > innerWidth + 1;
        })), false, name + " " + width);
      await page.screenshot({ path: path.join(dir, name + "-" + width + "x" + height + ".png") });
    }
  };
  const quotaFault = () => page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (row, ...args) {
      if (this.name === "packets" && row.purpose === "outbox") {
        IDBObjectStore.prototype.add = add;
        throw new DOMException("Synthetic fault", "QuotaExceededError");
      }
      return add.call(this, row, ...args);
    };
  });
  const storageWarning = "Storage is full. Nothing saved. Free space without clearing Doable data.";
  const value = name => page.getByLabel(name, { exact: true }).inputValue();
  label("welcome");
  await capture("04A");
  await click("Skip introduction");
  await see("Create a cycle");
  await click("Back");
  await capture("04B");
  await click("Create my cycle");
  await see("Enter your longer-term vision.");
  await click("Finish later");
  await see("No active cycle for today");
  await click("Set up my cycle");
  await click("Get started");
  label("offline vision");
  await context.setOffline(true);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  await fill("Longer-term vision", "Make time to publish my work");
  await fill("Annual direction", "Share a collection");
  await quotaFault();
  await click("Create my cycle");
  await see(storageWarning);
  assert.equal(await value("Longer-term vision"), "Make time to publish my work");
  await click("Create my cycle");
  await see("Create a cycle");
  await click("Lock");
  await see("Unlock Doable");
  expire();
  await context.setOffline(false);
  await unlock();
  await see("What are you working toward?");
  await context.setOffline(true);
  assert.equal(await value("Longer-term vision"), "Make time to publish my work");
  assert.equal(await value("Annual direction"), "Share a collection");
  await click("Create my cycle");
  label("cycle dates and theme");
  await fill("Cycle title", "My studio season");
  await fill("Mission", "Complete my first collection");
  await fill("Start date", "2026-02-30");
  await click("Choose identity");
  await see("Use a real start date in YYYY-MM-DD format.");
  await fill("Start date", "2026-12-07");
  await fill("Time zone", "Europe/London");
  await see("28 February 2027 · 84 days");
  assert.equal(await page.getByRole("alert").count(), 0);
  await click("Green");
  await capture("05A");
  await click("Choose identity");
  for (const identity of ["Explorer", "Athlete", "Zen", "Scholar", "Builder"]) {
    await click(identity);
    assert.equal(await button(identity).getAttribute("aria-pressed"), "true");
  }
  await capture("05B");
  await quotaFault();
  await click("Continue");
  await see(storageWarning);
  await click("Continue");
  label("initial goals");
  await see("0 of 5 active goals");
  assert.ok(await button("Review cycle").isDisabled());
  await click("Add a goal");
  await fill("Goal title", "Finish a series");
  await fill("Starting value", "0");
  await fill("Target value", "0");
  await fill("Unit", "prints");
  await click("Save goal");
  await see("Enter a title, different starting and target values, and a valid date within this cycle.");
  await fill("Target value", "3");
  await click("Save goal");
  await see("1 of 5 active goals");
  await click("Add another goal");
  await fill("Goal title", "Compile a catalogue");
  await fill("Starting value", "0");
  await fill("Target value", "4");
  await fill("Unit", "pages");
  await capture("06A-entry", false);
  await click("Save goal");
  await see("2 of 5 active goals");
  const api = { engine, page, context, see, click, fill, label, quotaFault, storageWarning, tab, unlock, button, capture };
  if (planning) await planning.draft(api);
  await capture("06A");
  await click("Review cycle");
  await see("My studio season");
  await capture("06B");

  label("restart draft and lock");
  expire();
  await context.setOffline(false);
  await page.reload();
  await see("Unlock Doable");
  assert.equal(await page.getByText("My studio season").count(), 0);
  await unlock();
  await see("2 of 5 active goals");
  await see("Finish a series");
  await click("Edit cycle draft");
  assert.equal(await value("Mission"), "Complete my first collection");
  await fill("Cycle title", "Temporary draft");
  await click("Lock");
  await see("Unlock Doable");
  assert.equal(await page.locator("textarea").count(), 0);
  await unlock();
  await see("2 of 5 active goals");
  await click("Review cycle");
  await see("My studio season");
  await context.setOffline(true);
  await quotaFault();
  await click("Start cycle");
  await see(storageWarning);
  assert.equal(await page.getByRole("tab").count(), 0);
  await click("Start cycle");
  label("unscored home and today");
  await see("My studio season");
  await see("builder");
  await see("Not scored");
  await see("0 of 0 committed");
  if (planning) {
    await planning.active(api);
    if (reflection) await (await import("./reflection.mjs")).run(api);
    return;
  }
  await capture("07A", false);
  await tab("Today");
  await see("5 pending sync");
  await see("Make room for your first habit.");
  await capture("08C", false);
  await click("Start Daily note");
  await fill("Daily note", "Collected sketches");
  await click("Save note");
  await see("Note saved on device.");
  await see("6 pending sync");
  await context.setOffline(false);
  await see("Review paused sync");
  await page.reload();
  await see("Unlock Doable");
  await unlock();
  await click("Edit Daily note");
  assert.equal(await value("Daily note"), "Collected sketches");
  await click("Cancel");
  await tab("Home");
  await see("My studio season");
  await see("Not scored");
}
