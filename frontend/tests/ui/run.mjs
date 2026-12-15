// Run against an isolated Expo export, with no external network or real identity.
import { chromium, firefox, webkit } from "@playwright/test";
import assert from "node:assert/strict";
import { createHash, randomUUID, randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const tmp = path.join(root, "tmp/phase04a");
const build = path.join(tmp, "export");
const origin = "http://127.0.0.1:4173";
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
page.on("pageerror", e => errors.push(e.name));
function check(value) {
  if ([token, phrase, device_secret, "isolated-credential"].some(v => value.includes(v))) leaks.push("exposure");
}
page.on("console", message => check(message.text()));
await context.route("**/*", async route => {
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
  const type = { ".js": "text/javascript", ".webp": "image/webp", ".ttf": "font/ttf", ".png": "image/png", ".css": "text/css" }[ext];
  if (!type && ext) return route.fulfill({ status: 404 });
  const file = path.resolve(build, type ? "." + decodeURIComponent(p) : "index.html");
  assert.ok(file.startsWith(build + path.sep));
  return route.fulfill({ path: file, contentType: type || "text/html" });
});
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
try {
  test = "public entry and owner denial";
  await page.goto(origin + "/today");
  await see("Turning your plans into habits.");
  await button("Synthetic owner").waitFor();
  await widths("02A");
  assert.equal(await page.getByRole("tab").count(), 0);
  await click("Synthetic owner");
  await see("This account is not authorised. Use the owner’s Google account.");
  denied = false;
  await click("Retry sign-in");
  await click("Synthetic owner");
  test = "passphrase validation";
  await see("Set offline access");
  await widths("03A");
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
  await shot("03A-kit");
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
  await shot("03B");
  await click("Continue in browser");
  await see("Good morning, Miracle.");
  await shot("shell");
  test = "tab routes and settings";
  for (const name of ["Today", "Plan", "Insights", "Home", "More"]) {
    await tab(name);
    await page.getByRole("tab", { name, selected: true }).waitFor();
    assert.equal(new URL(page.url()).pathname, "/" + name.toLowerCase());
  }
  await shot("18A");
  await click("Sync and storage");
  await click("Check local status");
  await see("0 pending, 0 in conflict, 0 rejected");
  await shot("19A");
  test = "expiry and offline continuation";
  session = false;
  await click("Sync now");
  await click("Review paused sync");
  await see("Sync paused");
  await button("Synthetic owner").waitFor();
  await shot("19B");
  await click("Continue offline");
  await see("Home is in development.");
  await click("Review paused sync");
  revoked = true;
  await click("Synthetic owner");
  await page.getByText(/may have been revoked/).waitFor();
  revoked = false;
  await click("Retry sign-in");
  await click("Synthetic owner");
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
  await shot("landscape", 844, 390);
  await page.setViewportSize({ width: 360, height: 412 });
  await page.getByLabel("Local passphrase", { exact: true }).focus();
  await shot("02B-keyboard", 360, 412);
  await page.setViewportSize({ width: 390, height: 844 });
  test = "bad unlock, offline unlock and background clearance";
  await fill("Local passphrase", "unrelated temporary validation input");
  await click("Unlock");
  await page.getByRole("alert").waitFor();
  await context.setOffline(true);
  await unlock();
  await see("Sync and storage");
  await tab("More");
  await click("Change passphrase");
  await fill("Current passphrase", phrase);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await see("Unlock Doable");
  assert.equal(await page.locator("input").evaluateAll(nodes => nodes.every(el => el.value === "")), true);
  await context.setOffline(false);
  await page.reload();
  await see("Unlock Doable");
  await click("Forgot passphrase?");
  await selectKit("Use saved recovery kit", kit);
  kit.fill(0);
  await see("Change passphrase");
  check(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])));
  assert.ok(auth >= 4 && pulls >= 2);
  assert.equal(leaks.length, 0);
  assert.deepEqual(errors, []);
  console.log(engine + " secure access and shell passed");
} catch (e) {
  console.error(engine, test, e.name, e.message.split("\n")[0].slice(0, 100), errors);
  console.error("Route", new URL(page.url()).pathname, "UI", (await page.locator("body").innerText()).slice(-210));
  process.exitCode = 1;
} finally {
  await browser.close();
}
