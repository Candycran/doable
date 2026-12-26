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
const policy = process.env.DOABLE_TEST_CSP;
const dir = path.join(root, policy ? "tmp/phase07" : "tmp/phase06");
const dist = path.join(root, "frontend/dist");
const engine = process.argv[2] ?? "chromium";
await mkdir(dir, { recursive: true });
const profile = await mkdtemp(path.join(tmpdir(), "d6-"));
const results = { engine, passed: [] };
const accountMarker = "private-fixture-" + randomUUID();
const gaps = {};
async function sample(task) {
  await page.exposeFunction("measure"+task, ms => {
    const result=gaps[task] ??= {ticks:0, maxIntervalMs:0};
    result.ticks++;
    result.maxIntervalMs=Math.max(result.maxIntervalMs,Math.round(ms));
  });
  await page.evaluate(name=>{
    let last=performance.now();
    window.sampling=setInterval(()=>{
      const now=performance.now();
      if(!document.hidden) void window["measure"+name](now-last);
      last=now;
    },50);
  },task);
}
const pass = title => { results.passed.push(title); console.log(engine, title); };
const files = JSON.parse((await readFile(path.join(dist, "sw.js"), "utf8")).split("\n")[0].split("FILES=")[1].slice(0,-1));
const types = { ".webmanifest":"application/manifest+json", ".html":"text/html", ".js":"text/javascript",
  ".ttf":"font/ttf", ".png":"image/png", ".webp":"image/webp", ".gif":"image/gif" };
let version = 1, failedWorkerRequests = 0, online = true;
const server = createServer(async (req,res) => {
  if (!online) return req.socket.destroy();
  let key = decodeURI(req.url.split("?")[0]);
  if (key === "/api/v1/release-probe" && req.headers.cookie?.includes("synthetic-session=present")) {
    res.writeHead(200, {"Content-Type":"application/json","Cache-Control":"no-store"});
    return res.end(JSON.stringify({accountMarker}));
  }
  if (key.startsWith("/api/")) { res.writeHead(401, { "Cache-Control":"no-store" }); return res.end(); }
  // Each candidate has an immutable asset list. Publishing v3 must never
  // repair v2 if a browser automatically retries that failed install.
  if (key === "/v2-vault-crypto.js") { failedWorkerRequests++; res.writeHead(503); return res.end(); }
  if (!Object.hasOwn(files,key) && key !== "/sw.js") key = "/index.html";
  let body = await readFile(path.join(dist,key));
  if (version > 1 && key === "/sw.js") body = body.toString().replace(/VERSION="[a-f0-9]+"/, 'VERSION="' + String(version).repeat(64) + '"');
  if (version === 2 && key === "/sw.js") body = body.replace('"/vault-crypto.js":','"/v2-vault-crypto.js":');
  if (policy) res.setHeader("Content-Security-Policy",policy);
  res.writeHead(200, {"Content-Type":types[path.extname(key)], "Cache-Control":"no-cache, must-revalidate","X-Content-Type-Options":"nosniff"});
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
async function checkControls(label) {
  const target = page.getByRole("button",{name:label,exact:true});
  await target.focus();
  assert.ok(await target.evaluate(el => document.activeElement === el));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
    [...document.querySelectorAll('[role="button"],button,[role="tab"]')].every(el=>{
      const r=el.getBoundingClientRect();
      return r.width>=44 && r.height>=44 && r.left>=-1 && r.right<=innerWidth+1;
    })));
  await target.blur();
}
async function verify(waiting=false) {
  return page.evaluate(async waiting => {
    const reg=await navigator.serviceWorker.ready;
    const channel = new MessageChannel();
    const reply = new Promise(resolve => { channel.port1.onmessage = e => resolve(e.data); });
    (waiting ? reg.waiting : navigator.serviceWorker.controller).postMessage("verify-shell",[channel.port2]);
    return reply;
  },waiting);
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
  await context.addCookies([{name:"synthetic-session",value:"present",url:origin,httpOnly:true,sameSite:"Strict"}]);
  assert.equal(await page.evaluate(async()=> (await (await fetch("/api/v1/release-probe")).json()).accountMarker),accountMarker);
  assert.equal(await page.evaluate(async()=>!!await caches.match("/api/v1/release-probe")),false);
  if (engine === "chromium") {
    const client = await context.newCDPSession(page);
    try {
      await client.send("PWA.install",app);
      installed=true;
      await client.send("PWA.changeAppUserSettings",{...app, displayMode:"standalone"});
      pass("CDP installation");
    } catch { throw Error("Chrome installation required"); }
  }
  step = "seed";
  const bundle = await build({ entryPoints:[path.join(root,"frontend/tests/vault/entry.ts")], bundle:true, write:false,platform:"browser" });
  // Inject only the isolated seed through the test driver, without a CSP exception.
  await page.evaluate(bundle.outputFiles[0].text);
  const sourceKit = await page.evaluate(seed,{phrase,withReceipt:true,owner_id:randomUUID(),device_id:randomUUID(),device_secret:randomBytes(32).toString("base64url")});
  await context.close();
  online=false;
  step="offline cold start";
  await launch();
  await unlock();
  assert.equal(await page.evaluate(async()=>{
    try { await fetch("/api/v1/release-probe"); return false; } catch { return true; }
  }),true);
  pass("authenticated probe absent from Cache Storage and unavailable offline");
  await tab("Today");
  await click("Complete Morning walk");
  await see("1 of 3 complete");
  pass("cold launch and local recording without server");
  const outbox = () => page.evaluate(id => new Promise((resolve,reject) => {
    const req = indexedDB.open("doable-vault-"+id);
    req.onerror = () => reject(Error("Database unavailable"));
    req.onsuccess = () => {
      const db=req.result;
      const packets=db.transaction("packets").objectStore("packets").getAll();
      packets.onsuccess=async()=>{
        db.close();
        const rows=packets.result.filter(p=>p.purpose==="outbox");
        resolve([rows.length,Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(rows)))))]);
      };
      packets.onerror=()=>reject(Error("Queue unavailable"));
    };
  }),sourceKit.vaultId);
  assert.equal((await outbox())[0],12);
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
  await sample("update");
  version=2;
  assert.equal(await page.evaluate(async () => {
    const reg=await navigator.serviceWorker.ready;
    const outcome=new Promise(resolve=>{
      const timeout=setTimeout(()=>resolve("timeout"),15000);
      reg.addEventListener("updatefound",()=>{
        const candidate=reg.installing;
        if (!candidate) return;
        const check=()=>{
          if(candidate.state==="installing") return;
          clearTimeout(timeout); resolve(candidate.state);
        };
        candidate.addEventListener("statechange",check);
        check();
      },{once:true});
    });
    await reg.update();
    return outcome;
  }),"redundant");
  assert.equal(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting),false);
  assert.equal(await verify(),first);
  pass("interrupted update preserved active shell");
  assert.ok(failedWorkerRequests > 0);
  version=3;
  await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
  await click("App update available");
  await page.getByRole("button",{name:"Lock for update"}).waitFor();
  assert.equal(await verify(),first);
  assert.equal(await verify(true),"3".repeat(64));
  await page.evaluate(()=>clearInterval(window.sampling));
  await page.getByText(/11 pending · Local changes retained/).waitFor();
  if (engine==="chromium") for(const [width,height] of [[320,568],[360,800],[430,932],[390,844]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>document.fonts.ready);
    await checkControls("Lock for update");
    await page.screenshot({path:path.join(dir,"25B-"+width+"x"+height+".png")});
  }
  await click("Lock for update");
  await see("Unlock Doable");
  // Freeze after the coordinator's in-flight transition and durable lock, before activation.
  const before=await outbox();
  assert.equal(before[0],12);
  // Close the installed window before retiring the browser process. Allow the browser to drain its clients.
  const blank = await context.newPage();
  await page.close();
  await blank.waitForTimeout(2000);
  await context.close();
  online=false;
  step="offline restart with update";
  await launch();
  await see("Unlock Doable");
  assert.deepEqual(await outbox(),before);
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
  assert.deepEqual(await outbox(),before);
  pass("version activated on close with 11 pending packets and synthetic receipt unchanged");
  step="backup";
  await tab("More"); await click("Settings"); await click("Preferences");
  const morning=page.getByLabel("Morning check-in time",{exact:true});
  await morning.fill("33:00"); await click("Save preferences");
  await page.getByText(/Check your name/).waitFor();
  await morning.fill("07:30"); await click("Motion · Follow device");
  await click("Auto-lock · 5 minutes"); await click("Save preferences");
  await see("Preferences saved on this device.");
  await click("Back to Settings"); await click("Backup and restore");
  await see("Create encrypted backup");
  for(const [width,height] of [[320,568],[360,800],[430,932],[390,844]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>document.fonts.ready);
    await checkControls("Create encrypted backup");
    if(engine==="chromium") await page.screenshot({path:path.join(dir,"24A-"+width+"x"+height+".png")});
  }
  const choose = async (label,buffer,name="kit.json") => {
    const [picker]=await Promise.all([page.waitForEvent("filechooser"),click(label)]);
    await picker.setFiles({name,mimeType:name.endsWith(".json")?"application/json":"application/octet-stream",buffer});
  };
  const download = async label => {
    const [file]=await Promise.all([page.waitForEvent("download"),click(label)]);
    const chunks=[];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk);
    return Buffer.concat(chunks);
  };
  const key=Buffer.from(JSON.stringify(sourceKit));
  await click("Create encrypted backup");
  await choose("Choose recovery kit",key);
  const encrypted=await download("Download encrypted backup");
  assert.ok(!encrypted.includes("Build momentum")&&!encrypted.includes(sourceKit.code));
  await click("Cancel");
  await click("Import backup");
  await choose("Choose encrypted file",encrypted.subarray(0,-1),"bad.doable");
  await choose("Choose recovery kit",key);
  await page.getByText(/Could not verify the file/).waitFor();
  pass("24A encrypted export and truncated import rejection");
  step="staged restore";
  await click("Import backup");
  await choose("Choose encrypted file",encrypted,"copy.doable");
  await choose("Choose recovery kit",key);
  const replacement=randomUUID()+randomUUID();
  await page.getByLabel("New local passphrase",{exact:true}).fill(replacement);
  await page.getByLabel("Confirm passphrase",{exact:true}).fill(replacement);
  await click("Prepare separate vault");
  const newKit=await download("Save new recovery kit");
  assert.notEqual(JSON.parse(newKit).vaultId,sourceKit.vaultId);
  await sample("restore");
  const started=Date.now();
  await choose("Confirm restore with new kit",newKit);
  await see("Unlock Doable");
  results.restoreToLockMs=Date.now()-started;
  results.foreground=gaps;
  results.releasePolicy=!!policy;
  await page.getByLabel("Local passphrase",{exact:true}).fill(replacement);
  await click("Unlock"); await see("1 of 23 committed");
  await tab("Today"); await see("11 pending sync");
  await tab("More"); await click("Settings"); await click("Preferences");
  assert.equal(await morning.inputValue(),"07:30");
  await see("Auto-lock · 1 minute"); await see("Motion · Always reduced");
  pass("preferences validated, saved and restored");
  await tab("More"); await click("Authorise restored sync"); await click("Continue offline");
  await tab("More"); await click("Lock Doable"); await click("Switch local vault");
  await page.getByText(/Local vault 2 of 2/).waitFor();
  await page.getByLabel("Local passphrase",{exact:true}).fill(phrase); await click("Unlock");
  await tab("Home"); await see("Build momentum"); await see("1 of 23 committed");
  await tab("Today"); await see("11 pending sync");
  pass("offline restore with fresh keys, separate original and intact queue");
  step="legal";
  for(const route of ["/privacy","/terms"]) {await page.goto(origin+route);await see(route==="/privacy"?"Privacy Policy":"Terms of Service");}
  pass("offline legal pages");
  if (engine === "chromium" && process.argv.includes("--eviction")) {
    step="disposable site-data loss";
    // Only this test's random loopback origin inside the newly created temporary profile.
    assert.equal(new URL(origin).hostname,"127.0.0.1");
    assert.ok(installed && profile.startsWith(path.join(tmpdir(),"d6-")));
    const client=await context.newCDPSession(page);
    await page.goto("about:blank");
    await client.send("Storage.clearDataForOrigin",{origin,storageTypes:"all"});
    online=true;
    await page.goto(origin+"/home");
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.equal(await page.evaluate(async()=> (await indexedDB.databases()).filter(d=>d.name.startsWith("doable-vault-")).length),0);
    assert.ok(await verify());
    online=false;
    await click("Restore encrypted backup");
    await choose("Choose encrypted file",encrypted,"copy.doable");
    await choose("Choose recovery kit",key);
    const fresh=randomUUID()+randomUUID();
    await page.getByLabel("New local passphrase",{exact:true}).fill(fresh);
    await page.getByLabel("Confirm passphrase",{exact:true}).fill(fresh);
    await click("Prepare separate vault");
    const freshKit=await download("Save new recovery kit");
    assert.notEqual(JSON.parse(freshKit).vaultId,JSON.parse(newKit).vaultId);
    await choose("Confirm restore with new kit",freshKit);
    await see("Unlock Doable");
    await page.getByLabel("Local passphrase",{exact:true}).fill(fresh);
    await click("Unlock"); await see("1 of 23 committed");
    await tab("Today"); await see("11 pending sync");
    pass("synthetic origin clearing, online re-preparation and fresh offline import");
  }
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
