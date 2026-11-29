// ISOLATED PROBE ONLY: no Doable vault, domain command, sync endpoint or product UI.
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "../../frontend/node_modules/playwright/index.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const routes = new Map([
  ["/dexie.js", "tmp/phase03a/node_modules/dexie/dist/dexie.min.js"],
  ["/argon.js", "tmp/phase03a/node_modules/hash-wasm/dist/argon2.umd.min.js"],
]);
const server = http.createServer(async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  if (request.url === "/") {
    response.setHeader("Content-Type", "text/html");
    response.end('<!doctype html><title>Synthetic feasibility probe</title><script src="/dexie.js"></script><script src="/argon.js"></script>');
  } else if (routes.has(request.url)) {
    response.setHeader("Content-Type", "application/javascript");
    response.end(await fs.readFile(path.join(root, routes.get(request.url))));
  } else { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const results = { scope: "Synthetic desktop Windows headless probes; NOT physical-phone evidence", engines: [] };
try {
  for (const [name, launcher] of Object.entries({ chromium, firefox, webkit })) {
    let browser;
    try {
      browser = await launcher.launch({ headless: true });
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(origin);
      const evidence = await page.evaluate(async () => {
        const checks = {};
        const check = (name, value) => { if (!value) throw new Error(name); checks[name] = true; };
        const bytes = text => new TextEncoder().encode(text);
        const samplePass = bytes("synthetic benchmark phrase with no private data");
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const material = await crypto.subtle.importKey("raw", samplePass, "PBKDF2", false, ["deriveBits"]);
        const hex = buffer => Array.from(new Uint8Array(buffer), value => value.toString(16).padStart(2, "0")).join("");
        const vectorMaterial = await crypto.subtle.importKey("raw", bytes("password"), "PBKDF2", false, ["deriveBits"]);
        check("pbkdf2_known_answer", hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256",
          salt: bytes("salt"), iterations: 1 }, vectorMaterial, 256)) ===
          "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b");
        check("argon2id_python_crosscheck", hex(await hashwasm.argon2id({
          password: new Uint8Array(32).fill(1), salt: new Uint8Array(16).fill(2),
          parallelism: 1, iterations: 3, memorySize: 65536, hashLength: 32, outputType: "binary",
        })) === "577a81cb3dc2546446cda5871efa74c3393a40b1708589be07bd4c95afd1223e");
        const stats = async fn => {
          const times = [];
          for (let i = 0; i < 6; i++) {
            const start = performance.now();
            await fn();
            const elapsed = performance.now() - start;
            if (i) times.push(Math.round(elapsed * 10) / 10);
          }
          const sorted = [...times].sort((a, b) => a - b);
          return { samples_ms: times, median_ms: sorted[2], max_ms: sorted[4] };
        };
        const timings = {};
        for (const iterations of [600000, 1000000]) {
          timings[`pbkdf2_sha256_${iterations}`] = await stats(() => crypto.subtle.deriveBits(
            { name: "PBKDF2", hash: "SHA-256", salt: crypto.getRandomValues(new Uint8Array(16)), iterations }, material, 256));
        }
        timings.argon2id_64MiB_t3_p1 = await stats(() => hashwasm.argon2id({
          password: samplePass, salt: crypto.getRandomValues(new Uint8Array(16)), parallelism: 1, iterations: 3, memorySize: 65536,
          hashLength: 32, outputType: "binary",
        }));
        const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
        const nonce = crypto.getRandomValues(new Uint8Array(12));
        const aad = bytes("synthetic:record:1");
        const plain = bytes("synthetic private record");
        const params = { name: "AES-GCM", iv: nonce, additionalData: aad, tagLength: 128 };
        const ciphertext = await crypto.subtle.encrypt(params, key, plain);
        const roundtrip = await crypto.subtle.decrypt(params, key, ciphertext);
        check("aes_gcm_roundtrip", new TextDecoder().decode(roundtrip) === new TextDecoder().decode(plain));
        const reject = async fn => { try { await fn(); return false; } catch { return true; } };
        const corrupt = new Uint8Array(ciphertext.slice(0)); corrupt[0] ^= 1;
        check("tampered_ciphertext_rejected", await reject(() => crypto.subtle.decrypt(params, key, corrupt)));
        check("wrong_aad_rejected", await reject(() => crypto.subtle.decrypt({ ...params, additionalData: bytes("different") }, key, ciphertext)));
        const wrong = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
        check("wrong_key_rejected", await reject(() => crypto.subtle.decrypt(params, wrong, ciphertext)));
        check("nonextractable_key_export_rejected", await reject(() => crypto.subtle.exportKey("raw", key)));
        const dbName = "phase03a-synthetic-probe";
        const db = new Dexie(dbName);
        db.version(1).stores({ records: "id", pending: "id" });
        await db.open();
        await db.transaction("rw", db.records, db.pending, async () => {
          await db.records.put({ id: "synthetic", ciphertext, nonce, aad });
          await db.pending.put({ id: "synthetic", ciphertext, nonce, aad });
        });
        check("paired_write_committed", await db.records.count() === 1 && await db.pending.count() === 1);
        await reject(() => db.transaction("rw", db.records, db.pending, async () => {
          await db.records.put({ id: "aborted", ciphertext });
          throw new Error("Synthetic abort");
        }));
        check("abort_keeps_both_stores_unchanged", await db.records.count() === 1 && await db.pending.count() === 1);
        db.close();
        const reopened = new Dexie(dbName);
        reopened.version(1).stores({ records: "id", pending: "id" });
        await reopened.open();
        check("connection_reopen_retains_ciphertext", (await reopened.records.get("synthetic")).ciphertext.byteLength === ciphertext.byteLength);
        const stored = await reopened.records.get("synthetic");
        check("stored_ciphertext_decrypts", new TextDecoder().decode(await crypto.subtle.decrypt(params, key, stored.ciphertext)) === "synthetic private record");
        check("unrelated_await_expires_transaction", await reject(() => reopened.transaction("rw", reopened.records, async () => {
          await reopened.records.put({ id: "auto-commit-probe", ciphertext });
          await new Promise(resolve => setTimeout(resolve, 30));
          await reopened.records.put({ id: "too-late", ciphertext });
        })));
        check("web_locks_available", Boolean(navigator.locks));
        check("no_localstorage_secrets", localStorage.length === 0);
        const capabilities = { secure_context: isSecureContext, indexedDB: Boolean(indexedDB),
          webCrypto: Boolean(crypto.subtle), webAssembly: typeof WebAssembly !== "undefined",
          persist_api: Boolean(navigator.storage?.persist), persisted: await navigator.storage?.persisted() };
        reopened.close();
        return { checks, timings, capabilities };
      });
      const second = await context.newPage();
      await second.goto(origin);
      await page.evaluate(() => {
        window.probeHeld = false;
        navigator.locks.request("phase03a-probe", () => new Promise(resolve => {
          window.releaseProbe = resolve; window.probeHeld = true;
        }));
      });
      await page.waitForFunction(() => window.probeHeld);
      evidence.checks.second_tab_excluded = await second.evaluate(() => navigator.locks.request(
        "phase03a-probe", { ifAvailable: true }, lock => lock === null));
      if (!evidence.checks.second_tab_excluded) throw new Error("Second tab exclusion failed");
      await page.evaluate(() => window.releaseProbe());
      await page.reload();
      evidence.checks.page_reload_retains_ciphertext = await page.evaluate(async () => {
        const db = new Dexie("phase03a-synthetic-probe");
        db.version(1).stores({ records: "id", pending: "id" });
        await db.open(); const result = Boolean(await db.records.get("synthetic"));
        await db.delete(); return result;
      });
      if (!evidence.checks.page_reload_retains_ciphertext) throw new Error("Reload persistence failed");
      results.engines.push({ engine: name, version: browser.version(), ...evidence });
      console.log(name, browser.version(), JSON.stringify(evidence.timings), Object.keys(evidence.checks).length, "checks passed");
      await context.close();
    } catch (error) {
      results.engines.push({ engine: name, error: error.message });
      console.error(name, error.message); process.exitCode = 1;
    } finally { await browser?.close(); }
  }
  await fs.writeFile(path.join(root, "experiments/phase03a/results.json"), JSON.stringify(results, null, 2) + "\n");
} finally { await new Promise(resolve => server.close(resolve)); }
