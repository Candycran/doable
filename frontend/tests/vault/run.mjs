// Real browser acceptance runner. Node serves only disposable test assets, never an app backend.
import { chromium, firefox, webkit } from "playwright";
import { build } from "esbuild";
import { profile } from "../sync/profile.mjs";
import { readFile, mkdir, writeFile, copyFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const domain = process.argv.includes("--domain");
const { tests } = await import(domain ? "../offline/scenarios.mjs" : "./scenarios.mjs");
const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const root = path.resolve(frontend, "..");
const baseOutput = path.join(root, domain ? "tmp/phase03b2" : "tmp/phase03b1");
const output = process.env.VAULT_TEST
  ? path.join(baseOutput, `focused-${process.env.VAULT_TEST.replace(/[^a-z0-9]+/gi, "-").slice(0, 80)}`)
  : baseOutput;
await mkdir(output, { recursive: true });
await import("../../scripts/build-vault.mjs");
await copyFile(path.join(frontend, "public/vault-crypto.js"), path.join(output, "vault-crypto.js"));
await build({ absWorkingDir: frontend, entryPoints: ["tests/vault/entry.ts"], outfile: path.join(output, "client.js"),
  bundle: true, platform: "browser", format: "iife", target: "es2022", plugins: process.env.DOABLE_PROFILE ? [profile] : [] });
const csp = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'";
const server = http.createServer(async (req, res) => {
  res.setHeader("Content-Security-Policy", csp); res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.url === "/") {
    res.setHeader("Content-Type", "text/html");
    res.end('<!doctype html><title>Vault synthetic acceptance</title><script src="/client.js" defer></script>');
  } else if (["/client.js", "/vault-crypto.js"].includes(req.url)) {
    res.setHeader("Content-Type", "application/javascript"); res.end(await readFile(path.join(output, req.url.slice(1))));
  } else { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
async function restrictNetwork(context) {
  await context.route("**/*", route => route.request().url().startsWith(origin + "/") ? route.continue() : route.abort("blockedbyclient"));
}
const environmentInjection = url => { try { return new URL(url).hostname === "ff.kis.v2.scr.kaspersky-labs.com"; } catch { return false; } };
const results = { scope: "Desktop real browser APIs, synthetic data; physical phones not tested", engines: [] };
try {
  for (const [name, launcher] of Object.entries({ chromium, firefox, webkit })) {
    if (process.env.VAULT_ENGINE && process.env.VAULT_ENGINE !== name) continue;
    const browser = await launcher.launch();
    const engine = { name, version: browser.version(), passed: [], failed: [], notApplicable: [], blockedAntivirusRequests: 0 };
    results.engines.push(engine);
    try {
      for (const [title, test] of tests) {
        if (process.env.VAULT_TEST && !title.includes(process.env.VAULT_TEST)) continue;
        const context = await browser.newContext();
        await restrictNetwork(context);
        const page = await context.newPage();
        const external = [];
        page.on("request", req => { if (!req.url().startsWith(origin)) external.push(req.url()); });
        await page.goto(origin); await page.waitForFunction(() => !!window.vaultTest);
        try {
          const outcome = await test({ page, context, browser, launcher, origin, output, name, assert, restrictNetwork });
          if (outcome?.notApplicable) {
            engine.notApplicable.push({ title, reason: outcome.notApplicable });
            console.log(`${name}: NOT APPLICABLE ${title}: ${outcome.notApplicable}`); continue;
          }
          engine.blockedAntivirusRequests += external.filter(environmentInjection).length;
          assert.equal(external.filter(u => !environmentInjection(u)).length, 0, "Unexpected external dependency");
          assert.deepEqual(await page.evaluate(() => window.violations), [], "CSP violation");
          engine.passed.push(title); console.log(`${name}: PASS ${title}`);
        } catch (error) {
          engine.failed.push({ title, error: String(error.message).slice(0, 600) });
          console.error(`${name}: FAIL ${title}: ${String(error.message).slice(0, 600)}`);
          process.exitCode = 1;
        } finally { await context.close(); }
      }
    } finally { await browser.close(); }
  }
} finally {
  await new Promise(resolve => server.close(resolve));
  await writeFile(path.join(output, "results.json"), JSON.stringify(results, null, 2) + "\n");
}
console.log(JSON.stringify(results.engines.map(e => ({ name: e.name, passed: e.passed.length, failed: e.failed.length }))));
