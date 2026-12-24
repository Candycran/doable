// Disposable browser profiles and a static loopback fixture only. Never serve an API or read production credentials.
import { chromium, firefox, webkit } from "@playwright/test";
import { build } from "esbuild";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { seed } from "./daily.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const dir = path.join(root, "tmp/phase06");
const dist = path.join(root, "frontend/dist");
const engine = process.argv[2] ?? "chromium";
await mkdir(dir, { recursive: true });
const profile = await mkdtemp(path.join(tmpdir(), "d6-"));
const results = { engine, passed: [] };
const pass = title => { results.passed.push(title); console.log(engine, title); };
const files = JSON.parse((await readFile(path.join(dist, "sw.js"), "utf8")).split("\n")[0].split("FILES=")[1].slice(0,-1));
const types = { ".webmanifest":"application/manifest+json", ".html":"text/html", ".js":"text/javascript",
  ".ttf":"font/ttf", ".png":"image/png", ".webp":"image/webp", ".gif":"image/gif" };
let version = 1, broken = false, online = true;
const server = createServer(async (req,res) => {
  if (!online) return req.socket.destroy();
  let key = decodeURI(req.url.split("?")[0]);
  if (key.startsWith("/api/")) { res.writeHead(401, { "Cache-Control":"no-store" }); return res.end(); }
  if (!Object.hasOwn(files,key) && key !== "/sw.js") key = "/index.html";
  if (broken && key === "/vault-crypto.js") { res.writeHead(503); return res.end(); }
  let body = await readFile(path.join(dist,key));
  if (version > 1 && key === "/sw.js") body = body.toString().replace(/VERSION="[a-f0-9]+"/, 'VERSION="' + String(version).repeat(64) + '"');
  res.writeHead(200, {"Content-Type":types[path.extname(key)], "Cache-Control":"no-store"});
  res.end(body);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const phrase = randomUUID()+randomUUID();
const app = { manifestId: origin + "/" };
let context, page, installed = false, step;
const launch = async () => {
  context = await ({chromium,firefox,webkit})[engine].launchPersistentContext(profile, {
    ...(engine === "chromium" ? { channel:"chrome" } : {}), headless:true, viewport:{ width:390, height:844 }, reducedMotion:"reduce"
  });
  context.setDefaultTimeout(16000);
  page = context.pages()[0] ?? await context.newPage();
  if (installed) {
    const client = await context.newCDPSession(page);
    const next = context.waitForEvent("page");
    await client.send("PWA.launch",app);
    page = await next;
    await page.waitForLoadState();
    results.standalone = await page.evaluate(() => matchMedia("(display-mode: standalone)").matches);
    assert.equal(results.standalone,true);
  } else await page.goto(origin + "/home");
  await page.clock.setFixedTime(new Date("2026-12-22T12:00:00Z"));
};
const click = text => page.getByRole("button",{name:text,exact:true}).click();
const see = text => page.getByText(text,{exact:true}).first().waitFor();
const tab = name => page.getByRole("tab",{name,exact:true}).click();
const unlock = async () => {
  await see("Unlock Doable");
  await page.getByLabel("Local passphrase",{exact:true}).fill(phrase);
  await click("Unlock");
  await see("Build momentum");
};
async function verify() {
  return page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const channel = new MessageChannel();
    const reply = new Promise(resolve => { channel.port1.onmessage = e => resolve(e.data); });
    navigator.serviceWorker.controller.postMessage("verify-shell",[channel.port2]);
    return reply;
  });
}
const end = setTimeout(() => { console.error("Exceeded bound",step); process.exit(2); },210000);
try {
  step = "first install";
  await launch();
  await see("Turning your plans into habits.");
  results.worker = await page.evaluate(() => ({ secure: isSecureContext, available: !!navigator.serviceWorker }));
  assert.ok(results.worker.available);
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller);
  const first = await verify(); assert.ok(first);
  const manifest = await page.evaluate(async () => (await fetch("/app.webmanifest")).json());
  assert.equal(manifest.display,"standalone");
  assert.deepEqual(manifest.icons.map(i=>i.sizes),["192x192","512x512"]);
  pass("prepared");
  if (engine === "chromium") {
    const client = await context.newCDPSession(page);
    try {
      await client.send("PWA.install",app);
      installed=true;
      await client.send("PWA.changeAppUserSettings",{...app, displayMode:"standalone"});
      pass("CDP installation");
    } catch(e) { results.installError = e.message.slice(0,180); console.log(results.installError); }
  }
  step = "seed";
  const bundle = await build({ entryPoints:[path.join(root,"frontend/tests/vault/entry.ts")], bundle:true, write:false,platform:"browser" });
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(seed,{phrase,owner_id:randomUUID(),device_id:randomUUID(),device_secret:randomBytes(32).toString("base64url")});
  await context.close();
  online=false;
  step="offline cold start";
  await launch();
  await unlock();
  await tab("Today");
  await click("Complete Morning walk");
  await see("1 of 3 complete");
  pass("cold launch and local recording without server");
  step="repair";
  await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys()).find(n=>n.startsWith("doable-public-")));
    await cache.delete("/vault-crypto.js");
    await cache.put("/doable-192.png",new Response("corrupt"));
  });
  assert.equal(await verify(),null);
  online=true; assert.equal(await verify(),first);
  pass("offline corruption detected and online repair verified");
  step="update";
  await tab("More");
  broken=true; version=2;
  await page.evaluate(async () => {
    const reg=await navigator.serviceWorker.ready;
    await reg.update();
  });
  await page.waitForFunction(async () => !(await navigator.serviceWorker.ready).installing);
  assert.equal(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting),false);
  assert.equal(await verify(),first);
  pass("interrupted update preserved active shell");
  broken=false; version=3;
  await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
  await click("App update available");
  await page.getByRole("button",{name:"Lock for update"}).waitFor();
  assert.equal(await verify(),first);
  if (engine==="chromium") for(const [width,height] of [[320,568],[360,800],[430,932],[390,844]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:path.join(dir,"25B-"+width+"x"+height+".png")});
  }
  await click("Lock for update");
  await see("Unlock Doable");
  // Close the installed window before retiring the browser process. Allow the browser to drain its clients.
  const blank = await context.newPage();
  await page.close();
  await blank.waitForTimeout(2000);
  await context.close();
  online=false;
  step="offline restart with update";
  await launch();
  await unlock();
  const active = await verify();
  results.current = active === first ? "old" : active?.slice(0,8);
  assert.equal(active,"3".repeat(64));
  await see("1 of 23 committed");
  await tab("Today"); await see("11 pending sync");
  await page.evaluate(async () => {
    for(const key of await caches.keys()) for(const req of await (await caches.open(key)).keys()){
      const u = new URL(req.url);
      if(u.origin!==location.origin || u.pathname.startsWith("/api/") || u.search) throw Error("Non-public cache");
    }
  });
  pass("version activated on close with pending data preserved");
  step="legal";
  for(const route of ["/privacy","/terms"]) {await page.goto(origin+route);await see(route==="/privacy"?"Privacy Policy":"Terms of Service");}
  pass("offline legal pages");
} catch(e) {
  console.error(engine,step,e.name,e.stack?.match(/pwa\.mjs:\d+/g)?.slice(0,2));
  if (step === "first install") {
    results.registration = await page.evaluate(async () => {
      if (!navigator.serviceWorker) return "API unavailable";
      try { const r = await navigator.serviceWorker.register("/sw.js");
        return [r.active?.state,r.waiting?.state,r.installing?.state]; } catch(e) {return e.name;}
    }).catch(() => "registration failed");
    console.log(results.worker,results.registration);
  }
  results.failed=step; process.exitCode=1;
} finally {
  if(installed && context.pages().length) {
    try { await (await context.newCDPSession(context.pages()[0])).send("PWA.uninstall",app); }
    catch { console.error("Check disposable profile installation"); }
  }
  await context?.close();
  server.close(); clearTimeout(end);
  await writeFile(path.join(dir,engine+"-pwa.json"),JSON.stringify(results));
}
