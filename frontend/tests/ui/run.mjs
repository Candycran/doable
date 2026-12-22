// Run against an isolated Expo export, with no external network or real identity.
import { chromium, firefox, webkit } from "@playwright/test";
import assert from "node:assert/strict";
import { createHash, randomUUID, randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const tmp = path.join(root, "tmp/phase04a");
const build = path.join(tmp, "export");
// Firefox disables its HTTP cache under request interception. Serve the original
// static worker on loopback during the warm offline test. No application API here.
const worker = await readFile(path.join(build, "vault-crypto.js"));
const fixture = createServer((req, res) => {
  if (req.url !== "/vault-crypto.js") { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "private, max-age=600",
    "Content-Security-Policy": "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'" });
  res.end(worker);
});
await new Promise(resolve => fixture.listen(0, "127.0.0.1", resolve));
fixture.unref();
const origin = "http://127.0.0.1:" + fixture.address().port;
const engine = process.argv[2] || "chromium";
const browser = await ({ chromium, firefox, webkit })[engine].launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
const page = await context.newPage();
page.setDefaultTimeout(12000);
const token = randomBytes(32).toString("hex");
const phrase = randomUUID() + randomUUID();
const owner_id = randomUUID(), device_id = randomUUID(), snapshot_id = randomUUID();
const device_secret = randomBytes(32).toString("base64url");
let session = false, denied = true, revoked = false, auth = 0, pulls = 0, hold;
const errors = [], leaks = [];
page.on("pageerror", () => errors.push("browser error"));
function check(value) {
  if ([token, phrase, device_secret, "isolated-credential", "Synthetic note only", "Unsaved private draft", "Finish my first task", "Make time to publish my work", "My studio season", "Print prototypes"].some(v => value.includes(v))) leaks.push("exposure");
}
page.on("console", message => check(message.text()));
const intercept = async route => {
  const req = route.request(), url = new URL(req.url()), p = url.pathname;
  check(req.url());
  if (req.url() === "https://accounts.google.com/gsi/client") {
    return route.fulfill({ contentType: "text/javascript", body: `
      let config;
      window.google={accounts:{id:{
        initialize(settings){config=settings},
        renderButton(host){
          if (!config.nonce || config.client_id !== 'synthetic-ui-test.invalid') throw new Error('bad setup');
          const el=document.createElement('button'); el.textContent='Synthetic owner';
          el.style.cssText='width:100%;min-height:48px;border:1px solid #64748B;background:#FCFCF9;border-radius:4px;font:600 14px "Plus Jakarta Sans"';
          el.onclick=()=>config.callback({credential:'isolated-credential'});
          host.append(el);
        }
      }}};` });
  }
  if (url.origin !== origin) { errors.push("external request"); return route.abort(); }
  const send = (json, status = 200) => route.fulfill({ status, json });
  if (p.startsWith("/api/")) {
    if (req.method() === "POST") assert.equal(req.headers()["x-csrf-token"] === token, true);
    if (p === "/api/v1/auth/challenge") return send({ nonce: randomUUID(), csrf_token: token });
    if (p === "/api/v1/auth/google") {
      assert.equal(req.postDataJSON().credential === "isolated-credential", true);
      auth++;
      if (denied) return send({}, 403);
      session = true;
      return send({ authenticated: true, csrf_token: token });
    }
    if (!session) return send({}, 401);
    if (p === "/api/v1/auth/logout") { session = false; return route.fulfill({ status: 204 }); }
    if (p === "/api/v1/auth/session") return send({ authenticated: true, csrf_token: token });
    if (p === "/api/v1/sync/devices") return send({ protocol_version: 1, owner_id, device_id, device_secret });
    assert.equal(req.headers()["x-doable-device-secret"] === device_secret, true);
    if (revoked) return send({}, 403);
    if (p.endsWith("/resume") || p.endsWith("/cancel")) return send({});
    if (p.endsWith("/bootstrap")) return send({ owner_id, snapshot_id, stream_epoch: randomUUID(), cut_seq: 0,
      count: 0, byte_count: 2, digest: createHash("sha256").update("[]").digest("hex"), cut_cursor: "initial", page_token: "first" });
    if (p.endsWith("/bootstrap/page")) return send({ snapshot_id, items: [], start: 0, next_page: null });
    if (p.endsWith("/pull")) {
      pulls++;
      if (hold) await hold;
      return send({ group: null });
    }
    throw new Error("Unexpected API route");
  }
  const ext = path.extname(p);
  const type = { ".js": "text/javascript", ".webp": "image/webp", ".gif": "image/gif", ".ttf": "font/ttf", ".png": "image/png", ".css": "text/css" }[ext];
  if (!type && ext) return route.fulfill({ status: 404 });
  const file = path.resolve(build, type ? "." + decodeURIComponent(p) : "index.html");
  assert.ok(file.startsWith(build + path.sep));
  return route.fulfill({ path: file, contentType: type || "text/html" });
};
await context.route("**/*", intercept);
const button = name => page.getByRole("button", { name, exact: true });
const click = name => button(name).click();
const fill = (name, value) => page.getByLabel(name, { exact: true }).fill(value);
const see = text => page.getByText(text, { exact: true }).first().waitFor();
const tab = name => page.getByRole("tab", { name, exact: true }).click();
let test = "start";
const images = path.join(tmp, "screens");
await mkdir(images, { recursive: true });
async function shot(name, width = 390, height = 844) {
  if (engine !== "chromium") return;
  await page.setViewportSize({ width, height });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, i => i.decode()));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  assert.ok(await page.locator("input").evaluateAll(fields => fields.every(f => !f.value)));
  const defects = await page.evaluate(() => {
    const controls = [...document.querySelectorAll('[role="button"],button,[role="tab"],input')];
    return controls.filter(c => { const r = c.getBoundingClientRect(); return r.width < 44 || r.height < 44 || r.x < -1 || r.right > innerWidth + 1; }).length;
  });
  assert.equal(defects, 0, "Touch size or horizontal overflow");
  if (name === "02A" && width === 320) {
    const image = await page.locator("img").first().boundingBox();
    assert.ok(image && image.y + image.height < (await button("Synthetic owner").boundingBox()).y);
  }
  await page.screenshot({ path: path.join(images, name + "-" + width + "x" + height + ".png") });
}
async function widths(name) {
  for (const [width, height] of [[320, 568], [360, 800], [430, 932], [390, 844]]) await shot(name, width, height);
}
const unlock = async () => { await fill("Local passphrase", phrase); await click("Unlock"); };
const selectKit = async (label, buffer) => {
  const chooser = page.waitForEvent("filechooser");
  await click(label);
  await (await chooser).setFiles({ name: "kit.json", mimeType: "application/json", buffer });
};
async function secureAccess() {
  const setup = process.argv.includes("--setup") || process.argv.includes("--planning");
  if (setup) await page.clock.setFixedTime(new Date("2026-12-07T12:00:00Z"));
  test = "public entry and owner denial";
  await page.goto(origin + "/today");
  await see("Turning your plans into habits.");
  await button("Synthetic owner").waitFor();
  await widths("02A");
  assert.equal(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches), true);
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
  assert.equal(await page.evaluate(() => ["Fredoka", "Plus Jakarta Sans"].every(name =>
    Array.from(document.fonts).some(face => face.family.replaceAll('"', "") === name && face.status === "loaded"))), true);
  await click("Terms of Service");
  await see("Development information only. Final hosting, retention and release terms are pending.");
  await click("Privacy Policy");
  await click("Back");
  assert.equal(await page.getByRole("tab").count(), 0);
  await click("Synthetic owner");
  await see("This account is not authorised. Use the owner’s Google account.");
  denied = false;
  await click("Retry sign-in");
  await click("Synthetic owner");
  test = "passphrase validation";
  await see("Set offline access");
  await widths("03A");
  if (engine === "chromium") {
    await page.setViewportSize({ width: 320, height: 400 });
    await page.getByLabel("Confirm passphrase", { exact: true }).focus();
    await shot("03A-keyboard", 320, 400);
    const box = await page.getByLabel("Confirm passphrase", { exact: true }).boundingBox();
    const submit = await button("Prepare offline access").boundingBox();
    assert.ok(box && submit && box.y > 0 && box.y + box.height < submit.y && submit.y + submit.height <= 400);
    await page.setViewportSize({ width: 390, height: 844 });
  }
  await click("Prepare offline access");
  await see("Complete each passphrase field.");
  await fill("Passphrase", "short");
  await fill("Confirm passphrase", "short");
  await click("Prepare offline access");
  await page.getByRole("alert").waitFor();
  await fill("Passphrase", phrase);
  await fill("Confirm passphrase", "mismatch");
  await click("Prepare offline access");
  await see("The passphrases do not match.");
  await fill("Passphrase", phrase);
  await fill("Confirm passphrase", phrase);
  await click("Prepare offline access");
  test = "interrupted kit and confirmation";
  await see("Save your recovery kit");
  await widths("03A-kit");
  await click("Lock");
  await see("Unlock Doable");
  await unlock();
  await see("Save your recovery kit");
  await fill("Passphrase", phrase);
  await click("Issue a new kit");
  const download = page.waitForEvent("download");
  await click("Save recovery kit");
  const file = await download;
  const kit = await readFile(await file.path());
  await file.delete();
  await selectKit("Verify saved kit", Buffer.from("{}"));
  await page.getByRole("alert").waitFor();
  await selectKit("Verify saved kit", kit);
  await see("Offline readiness");
  test = "enrol and activate";
  await click("Enrol and download");
  await see("Initial snapshot activated");
  await widths("03B");
  const welcome = process.argv.includes("--reflection") && engine === "chromium";
  if (welcome) await page.emulateMedia({ reducedMotion: "no-preference" });
  await click("Continue in browser");
  test = "first use";
  await see("Meet Do");
  if (welcome) {
    await (await import("./events.mjs")).once(page, "welcome", "wave");
    await page.emulateMedia({ reducedMotion: "reduce" });
  } else await page.getByTestId("pose-wave").waitFor();
  if (setup) {
    const { firstUse } = await import("./setup.mjs");
    await firstUse({ engine, root, page, context, button, click, see, fill, tab, unlock,
      expire: () => { session = false; }, label: value => { test = value; } });
    check(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])));
    assert.equal(leaks.length, 0);
    assert.deepEqual(errors, []);
    console.log(engine + (process.argv.includes("--reflection") ? " planning and reflection passed" : process.argv.includes("--planning") ? " planning passed" : " first use passed"));
    return;
  }
  await click("Get started");
  await click("Finish later");
  await see("Good morning, Miracle.");
  await widths("shell");

  await page.getByRole("tab", { name: "Home" }).press("ArrowRight");
  await page.getByRole("tab", { name: "Today", selected: true }).waitFor();
  test = "tab routes and settings";
  for (const name of ["Today", "Plan", "Insights", "Home", "More"]) {
    await tab(name);
    await page.getByRole("tab", { name, selected: true }).waitFor();
    assert.equal(new URL(page.url()).pathname, "/" + name.toLowerCase());
  }
  await widths("18A");
  await click("Sync and storage");
  await click("Check local status");
  await see("0 in conflict, 0 rejected");
  await see("0");
  await widths("19A");
  test = "expiry and offline continuation";
  session = false;
  await click("Sync now");
  await click("Review paused sync");
  await see("Sync paused");
  await button("Synthetic owner").waitFor();
  await widths("19B");
  await click("Continue offline");
  await see("No active cycle for today");
  await click("Review paused sync");
  test = "revoked device reauthentication";
  revoked = true;
  await click("Synthetic owner");
  await page.getByText(/may have been revoked/).waitFor();
  test = "authorised sign-in retry";
  revoked = false;
  await click("Retry sign-in");
  await click("Synthetic owner");
  test = "return to sync after reauthentication";
  await click("View sync status");
  test = "lock fences delayed sync";
  let release;
  hold = new Promise(resolve => { release = resolve; });
  const pending = page.waitForRequest(r => r.url().includes("/sync/pull?"));
  await click("Sync now");
  await pending;
  await click("Lock");
  release(); hold = undefined;
  await see("Unlock Doable");
  assert.equal(await page.getByRole("tab").count(), 0);
  await widths("02B");
  if (engine === "chromium") {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 });
    assert.equal(await page.evaluate(() => window.visualViewport.scale), 2);
    await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });
    await cdp.detach();
  }
  await click("Show local passphrase");
  assert.equal(await page.locator("input").evaluate(el => el.type), "text");
  await click("Hide local passphrase");
  assert.equal(await page.locator("input").evaluate(el => el.type), "password");
  await shot("landscape", 844, 390);
  test = "unlock keyboard layout";
  await page.setViewportSize({ width: 360, height: 412 });
  await page.getByLabel("Local passphrase", { exact: true }).focus();
  // Non-Chromium runs skip shot(), including its wait for the resized layout.
  await page.waitForFunction(() => {
    const input = document.querySelector("input").getBoundingClientRect();
    const view = document.querySelector('[data-testid="content"]').getBoundingClientRect();
    return innerHeight === 412 && input.top >= view.top && input.bottom <= view.bottom && view.bottom <= innerHeight;
  }, undefined, { timeout: 3000 });
  await shot("02B-keyboard", 360, 412);
  assert.equal(await page.locator("input").evaluate(el => document.activeElement === el), true);
  for (const control of [page.locator("input"), button("Unlock")]) {
    const box = await control.boundingBox();
    assert.ok(box && box.y >= 0 && box.y + box.height <= 412);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  test = "bad unlock, offline unlock and background clearance";
  await context.unroute("**/*", intercept);
  await fill("Local passphrase", "unrelated temporary validation input");
  await click("Unlock");
  await page.getByRole("alert").waitFor();
  test = "offline worker";
  await context.setOffline(true);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  await unlock();
  await see("Sync and storage");
  await tab("More");
  await click("Settings");
  await widths("18B");
  await click("Change passphrase");
  await fill("Current passphrase", phrase);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await see("Unlock Doable");
  assert.equal(await page.locator("input").evaluateAll(nodes => nodes.every(el => el.value === "")), true);
  await context.route("**/*", intercept);
  await context.setOffline(false);
  test = "restart and kit unlock";
  await page.reload();
  await see("Unlock Doable");
  await click("Forgot passphrase?");
  await selectKit("Use saved recovery kit", kit);
  kit.fill(0);
  await see("Change passphrase");
  await widths("18B-passphrase");
  test = "passphrase rewrap and server sign-out";
  const next = randomUUID();
  await fill("Current passphrase", phrase);
  await fill("New passphrase", next);
  await fill("Confirm passphrase", next);
  await click("Change passphrase");
  await see("Passphrase changed on this device.");
  await click("Back to Settings");
  await click("Sign out");
  await click("Sign out and lock");
  await see("Unlock Doable");
  assert.equal(session, false);
  await fill("Local passphrase", next);
  await click("Unlock");
  await page.getByRole("heading", { name: "Settings" }).waitFor();
  test = "five-minute idle lock";
  await page.clock.setFixedTime(new Date(Date.now() + 301000));
  await see("Unlock Doable");
  check(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])));
  assert.ok(auth >= 4 && pulls >= 2);
  assert.equal(leaks.length, 0);
  assert.deepEqual(errors, []);
  console.log(engine + " secure access and shell passed");
}
try {
  if (process.argv.includes("--events")) {
    const { events } = await import("./events.mjs");
    await events({ engine, page, context, root, origin, phrase, owner_id, device_id, device_secret,
      unlock, tab, button, click, fill, see, label: value => { test = value; } });
    assert.equal(leaks.length, 0);
    assert.deepEqual(errors, []);
    console.log(engine + " motion, milestone and conflict review passed");
  } else if (process.argv.includes("--daily")) {
    const { daily } = await import("./daily.mjs");
    await daily({ engine, page, context, root, origin, phrase, owner_id, device_id, device_secret, unlock,
      tab, button, click, fill, see, intercept, label: value => { test = value; } });
    check(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])));
    assert.equal(leaks.length, 0);
    assert.deepEqual(errors, []);
    console.log(engine + " daily execution passed");
  } else await secureAccess();
} catch (e) {
  console.error(engine, test, e.name, e.stack?.match(/(?:daily|run|setup|planning|reflection|events)\.mjs:\d+/g)?.slice(0, 3), errors);
  console.error("Route", new URL(page.url()).pathname);
  process.exitCode = 1;
} finally {
  await browser.close();
  fixture.close();
}
