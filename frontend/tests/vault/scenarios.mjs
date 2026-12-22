// All values here are synthetic. Passphrases/recovery material stay in disposable browser memory.
export const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const setup = async page => page.evaluate(async () => {
  const { Vault } = window.vaultTest;
  window.testPhrase = ["synthetic", "orchard", "cobalt", "otter", "meadow", "lantern"].join(" ");
  window.v = new Vault(crypto.randomUUID());
  window.kit = await window.v.create(window.testPhrase);
  await window.v.confirmRecovery(window.kit);
  window.recordId = crypto.randomUUID();
  window.operation = () => ({ operationId: crypto.randomUUID(), deviceId: crypto.randomUUID(), entityId: window.recordId,
    type: "synthetic.save", baseRevision: null, schemaVersion: 1, dependencies: [], payload: { value: "synthetic private canary" } });
});

test("independent crypto known answers and bounded KDF", async ({ page, assert }) => {
  const r = await page.evaluate(async () => {
    const { hex, argon2id, CryptoWorker, ARGON } = window.vaultTest;
    const argon = await argon2id({ password: new Uint8Array(32).fill(1), salt: new Uint8Array(16).fill(2),
      parallelism: 1, iterations: 3, memorySize: 65536, hashLength: 32, outputType: "binary" });
    const key = await crypto.subtle.importKey("raw", new Uint8Array(32), "AES-GCM", false, ["encrypt"]);
    const aes = await crypto.subtle.encrypt({ name: "AES-GCM", iv: new Uint8Array(12), tagLength: 128 }, key, new Uint8Array());
    const material = await crypto.subtle.importKey("raw", new TextEncoder().encode("password"), "PBKDF2", false, ["deriveBits"]);
    const pbkdf = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", iterations: 1,
      salt: new TextEncoder().encode("salt") }, material, 256);
    const worker = new CryptoWorker();
    let bounded;
    try { await worker.call("create", crypto.randomUUID(), "synthetic long phrase for vector", { ...ARGON, memory: 99999999 }); }
    catch (e) { bounded = e.code; } finally { worker.terminate(); }
    return { argon: hex(argon), aes: hex(new Uint8Array(aes)), pbkdf: hex(new Uint8Array(pbkdf)), bounded };
  });
  assert.equal(r.argon, "577a81cb3dc2546446cda5871efa74c3393a40b1708589be07bd4c95afd1223e");
  assert.equal(r.aes, "530f8afbc74536b9a963b4f1c4cb738b");
  assert.equal(r.pbkdf, "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b");
  assert.equal(r.bounded, "UNSUPPORTED_KDF");
});

test("create, recovery verification, atomic save and encrypted draft", async ({ page, assert }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    const result = await v.saveRecord(recordId, 0, { text: "synthetic private canary" }, { reason: "synthetic audit" }, operation());
    const draft = crypto.randomUUID(); await v.saveDraft(draft, 0, { text: "synthetic draft" });
    return { result, record: await v.read("records", recordId), draft: await v.read("drafts", draft),
      counts: (await v.db.packets.toArray()).reduce((a, p) => ({ ...a, [p.purpose]: (a[p.purpose] || 0) + 1 }), {}) };
  });
  assert.deepEqual(r.result, { committed: true, revision: 1 });
  assert.equal(r.record.text, "synthetic private canary"); assert.equal(r.draft.text, "synthetic draft");
  assert.deepEqual(r.counts, { drafts: 1, history: 1, outbox: 1, records: 1 });
});

test("wrong passphrase, wrong recovery and persisted throttle", async ({ page, assert }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    const codes = []; await v.lock();
    for (let i = 0; i < 5; i++) { try { await v.unlock("incorrect synthetic phrase long enough"); } catch (e) { codes.push(e.code); } }
    try { await v.unlock(testPhrase); } catch (e) { codes.push(e.code); }
    const h = await v.db.header(); return { codes, vaultId: h.vaultId, count: await v.db.packets.count() };
  });
  assert.deepEqual(r.codes, [...Array(5).fill("WRONG_SECRET_OR_CORRUPT"), "THROTTLED"]);
  await page.reload(); await page.waitForFunction(() => !!window.vaultTest);
  assert.equal(await page.evaluate(async id => {
    const v = new vaultTest.Vault(id); try { await v.unlock("incorrect synthetic phrase long enough"); } catch (e) { return e.code; }
  }, r.vaultId), "THROTTLED");
});

test("passphrase change, recovery unlock and onboarding resume", async ({ page, assert }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    const second = "another synthetic orchard willow beacon phrase";
    await v.saveDraft(recordId, 0, { text: "preserved" });
    await v.changePassphrase(testPhrase, second);
    await v.lock(); let old;
    try { await v.unlock(testPhrase); } catch (e) { old = e.code; }
    await v.unlock(second); await v.lock(); await v.unlock(kit.code, true);
    const preserved = await v.read("drafts", recordId);
    await v.lock(); await v.unlock(second);
    const replacement = await v.reissueRecovery(second);
    let wrong;
    try { await v.confirmRecovery({ ...replacement, code: kit.code }); } catch (e) { wrong = e.code; }
    await v.confirmRecovery(replacement);
    return { old, wrong, preserved, verified: (await v.db.header()).recoveryVerified };
  });
  assert.equal(r.old, "WRONG_SECRET_OR_CORRUPT"); assert.equal(r.wrong, "WRONG_SECRET_OR_CORRUPT");
  assert.deepEqual(r.preserved, { text: "preserved" }); assert.equal(r.verified, true);
});

test("explicit PBKDF2 compatibility and passphrase policy", async ({ page, assert }) => {
  const r = await page.evaluate(async () => {
    const { Vault, PBKDF2, normalizePassphrase } = vaultTest;
    const v = new Vault(crypto.randomUUID()); const phrase = "synthetic compatibility profile phrase";
    const kit = await v.create(phrase, PBKDF2); await v.confirmRecovery(kit); await v.lock(); await v.unlock(phrase);
    const weak = [];
    for (const p of ["1234567890123456", "aaaaaaaaaaaaaaaa", "short", "😀".repeat(15)]) {
      try { normalizePassphrase(p); } catch (e) { weak.push(e.code); }
    }
    return { profile: (await v.db.header()).passphrase.profile.name, weak, unlocked: v.isUnlocked };
  });
  assert.equal(r.profile, "pbkdf2"); assert.equal(r.unlocked, true); assert.equal(r.weak.length, 4);
});

test("ciphertext, AAD and header tampering preserve damaged data", async ({ page, assert }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    await v.saveDraft(recordId, 0, { text: "synthetic canary" });
    const p = (await v.db.packets.toArray())[0]; const failures = [];
    for (const change of [{ ciphertext: (p.ciphertext[0] === "0" ? "1" : "0") + p.ciphertext.slice(1) }, { revision: 9 }]) {
      await v.db.packets.put({ ...p, ...change });
      try { await v.read("drafts", recordId); } catch (e) { failures.push(e.code); }
    }
    await v.db.packets.put(p); const h = await v.db.header();
    await v.db.meta.put({ key: "header", value: { ...h, generation: crypto.randomUUID() } });
    try { await v.read("drafts", recordId); } catch (e) { failures.push(e.code); }
    return { failures, count: await v.db.packets.count() };
  });
  assert.deepEqual(r.failures, ["CORRUPT_RECORD", "CORRUPT_RECORD", "CORRUPT_HEADER"]); assert.equal(r.count, 1);
});

test("a damaged packet in a later read batch prevents planning and retains every packet", async ({ page, assert }) => {
  await setup(page);
  const result = await page.evaluate(async () => {
    const writes = Array.from({ length: 40 }, (_, n) => ({ purpose: "drafts", id: crypto.randomUUID(), expectedRevision: 0, value: { n } }));
    await v.transact([], async () => ({ writes, result: undefined }));
    const packets = await v.db.packets.toArray(), damaged = packets[35];
    const ciphertext = (damaged.ciphertext[0] === "0" ? "1" : "0") + damaged.ciphertext.slice(1);
    await v.db.packets.put({ ...damaged, ciphertext });
    let planned = false, code;
    try { await v.transact(["drafts"], async () => { planned = true; return { writes: [], result: undefined }; }); }
    catch (e) { code = e.code; }
    const retained = await v.db.packets.toArray();
    return { planned, code, count: retained.length, unchanged: retained.every((p, i) => p.ciphertext === (i === 35 ? ciphertext : packets[i].ciphertext)) };
  });
  assert.deepEqual(result, { planned: false, code: "CORRUPT_RECORD", count: 40, unchanged: true });
});

test("real transaction abort and quota-error fault injection are atomic", async ({ page, assert }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    const outcomes = [];
    for (const name of ["AbortError", "QuotaExceededError"]) {
      const hook = function (_key, p) { if (p.purpose === "outbox") throw new DOMException("Synthetic storage fault", name); };
      v.db.packets.hook("creating", hook);
      try { await v.saveRecord(recordId, 0, { text: "not saved" }, { reason: "synthetic" }, operation()); }
      catch (e) { outcomes.push(e.code); }
      v.db.packets.hook("creating").unsubscribe(hook);
      outcomes.push(await v.db.packets.count());
    }
    return { outcomes, reservations: await v.db.nonces.count() };
  });
  assert.deepEqual(r.outcomes, ["STORAGE_FAILED_NOT_SAVED", 0, "STORAGE_FULL_NOT_SAVED", 0]);
  assert.equal(r.reservations, 6);
});

test("batch collisions, repeated key budgets and late write failures are atomic", async ({ page, assert }) => {
  await setup(page);
  const results = await page.evaluate(async () => {
    const { reserveNonces, ATTEMPT_LIMIT } = vaultTest;
    const key = (await v.db.header()).keyId + ":drafts";
    let collision, budget, abort;
    try { await reserveNonces(v.db, [key, key], () => "11".repeat(12)); } catch (e) { collision = e.code; }
    const collisionRows = await v.db.nonces.count();
    const writes = Array.from({ length: 18 }, (_, index) => ({
      purpose: "drafts", id: crypto.randomUUID(), expectedRevision: 0, value: { index }
    }));
    const reject = (_key, packet) => {
      if (packet.id === writes[17].id) throw new DOMException("Synthetic last write", "QuotaExceededError");
    };
    v.db.packets.hook("creating", reject);
    try { await v.transact([], async () => ({ writes, result: null })); } catch (e) { abort = e.code; }
    finally { v.db.packets.hook("creating").unsubscribe(reject); }
    const charged = (await v.db.budgets.get(key)).count;
    await v.db.budgets.put({ keyId: key, count: ATTEMPT_LIMIT - 1 });
    try { await reserveNonces(v.db, [key, key]); } catch (e) { budget = e.code; }
    return { collision, collisionRows, abort, charged, budget, reservations: await v.db.nonces.count(),
      remaining: ATTEMPT_LIMIT - (await v.db.budgets.get(key)).count, packets: await v.db.packets.count() };
  });
  const duplicate = await page.evaluate(async () => {
    const id = crypto.randomUUID(), other = crypto.randomUUID();
    const put = key => ({ purpose: "records", id: key, expectedRevision: 0, value: { synthetic: true } });
    await v.transact([], async () => ({ writes: [put(id)], result: null }));
    let code;
    try { await v.transact([], async () => ({ writes: [put(other), put(id)], result: null })); }
    catch (e) { code = e.code; }
    return { code, original: await v.read("records", id), packets: await v.db.packets.count() };
  });
  assert.deepEqual(duplicate, { code: "REVISION_CONFLICT", original: { synthetic: true }, packets: 1 });
  assert.deepEqual(results, { collision: "NONCE_COLLISION", collisionRows: 0, abort: "STORAGE_FULL_NOT_SAVED",
    charged: 18, budget: "KEY_ROTATION_REQUIRED", reservations: 18, remaining: 1, packets: 0 });
});

test("nonce reservations precede encryption, survive failure and enforce budget", async ({ page, assert }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    const { reserveNonces, ATTEMPT_LIMIT } = vaultTest;
    const key = `${(await v.db.header()).keyId}:drafts`;
    const nonce = "01".repeat(12); await reserveNonces(v.db, [key], () => nonce);
    let collision, budget;
    try { await reserveNonces(v.db, [key], () => nonce); } catch (e) { collision = e.code; }
    const both = await Promise.all([reserveNonces(v.db, [key]), reserveNonces(v.db, [key])]);
    await v.db.budgets.put({ keyId: key, count: ATTEMPT_LIMIT });
    try { await v.saveDraft(recordId, 0, { text: "must not encrypt" }); } catch (e) { budget = e.code; }
    return { collision, budget, distinct: both[0][0] !== both[1][0], records: await v.db.packets.count(), nonces: await v.db.nonces.count() };
  });
  assert.deepEqual(r, { collision: "NONCE_COLLISION", budget: "KEY_ROTATION_REQUIRED", distinct: true, records: 0, nonces: 3 });
});

test("same-revision concurrent writes reject stale work", async ({ page, assert }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    const other = new vaultTest.Vault(v.vaultId); await other.unlock(testPhrase);
    const r = await Promise.allSettled([v.saveDraft(recordId, 0, { value: 1 }), other.saveDraft(recordId, 0, { value: 2 })]);
    return { fulfilled: r.filter(x => x.status === "fulfilled").length,
      rejected: r.filter(x => x.status === "rejected").map(x => x.reason.code), count: await v.db.packets.count() };
  });
  assert.deepEqual(r, { fulfilled: 1, rejected: ["REVISION_CONFLICT"], count: 1 });
});

test("cross-tab lock terminates workers and retains committed records", async ({ page, context, origin, assert }) => {
  await setup(page);
  const info = await page.evaluate(async () => {
    await v.saveDraft(recordId, 0, { text: "keep" }); return { id: v.vaultId, phrase: testPhrase };
  });
  const second = await context.newPage(); await second.goto(origin);
  await second.evaluate(async ({ id, phrase }) => { window.v2 = new vaultTest.Vault(id); await v2.unlock(phrase); }, info);
  await second.evaluate(() => v2.lock());
  await page.waitForFunction(() => !v.isUnlocked);
  assert.equal(await page.evaluate(() => v.db.packets.count()), 1);
});

test("background event and idle expiry invalidate in-flight work", async ({ page, assert }) => {
  await page.clock.install();
  await setup(page);
  const r = await page.evaluate(async () => {
    const job = v.saveDraft(recordId, 0, { text: "race" });
    window.dispatchEvent(new Event("pagehide"));
    let failure; try { await job; } catch (e) { failure = e.code; }
    return { locked: !v.isUnlocked, failure, count: await v.db.packets.count() };
  });
  assert.equal(r.locked, true); assert.equal(r.failure, "LOCKED"); assert.equal(r.count, 0);
  await page.evaluate(() => v.unlock(testPhrase));
  await page.clock.fastForward(300001);
  assert.equal(await page.evaluate(() => v.isUnlocked), false);
});

test("reload starts locked and preserves encrypted records", async ({ page, assert }) => {
  await setup(page);
  const info = await page.evaluate(async () => {
    await v.saveDraft(recordId, 0, { text: "survives reload" });
    return { vaultId: v.vaultId, id: recordId, phrase: testPhrase };
  });
  await page.reload(); await page.waitForFunction(() => !!window.vaultTest);
  const r = await page.evaluate(async info => {
    const v = new vaultTest.Vault(info.vaultId); const initiallyLocked = !v.isUnlocked;
    await v.unlock(info.phrase); return { initiallyLocked, value: await v.read("drafts", info.id) };
  }, info);
  assert.deepEqual(r, { initiallyLocked: true, value: { text: "survives reload" } });
});

test("structural database upgrade preserves ciphertext", async ({ page, assert }) => {
  const r = await page.evaluate(async () => {
    const { Dexie, VaultDB } = vaultTest; const id = crypto.randomUUID();
    const legacy = new Dexie(`doable-vault-${id}`);
    legacy.version(1).stores({ meta: "&key", packets: "&[generation+purpose+id],generation", nonces: "&[keyId+nonce]", budgets: "&keyId" });
    const row = { generation: crypto.randomUUID(), purpose: "drafts", id: crypto.randomUUID(), ciphertext: "001122" };
    await legacy.table("packets").put(row); legacy.close();
    const next = new VaultDB(id); await next.open();
    return { version: next.verno, rows: await next.packets.toArray(), expected: row };
  });
  assert.equal(r.version, 2); assert.deepEqual(r.rows, [r.expected]);
});

test("interrupted rotation preserves source, resumes and retains pending intents", async ({ page, assert }) => {
  await setup(page);
  const info = await page.evaluate(async () => {
    await v.saveRecord(recordId, 0, { text: "rotate me" }, { reason: "synthetic" }, operation());
    window.rotationKit = await v.beginRotation(testPhrase);
    const first = await v.resumeRotation(testPhrase, rotationKit, 1);
    return { vaultId: v.vaultId, id: recordId, phrase: testPhrase, kit: rotationKit, first,
      source: (await v.db.header()).generation };
  });
  assert.equal(info.first.complete, false);
  await page.reload(); await page.waitForFunction(() => !!window.vaultTest);
  const r = await page.evaluate(async info => {
    const v = new vaultTest.Vault(info.vaultId); await v.unlock(info.phrase);
    const before = await v.read("records", info.id);
    let progress;
    do { progress = await v.resumeRotation(info.phrase, info.kit, 1); } while (!progress.complete);
    await v.unlock(info.phrase);
    const h = await v.db.header();
    return { before, after: await v.read("records", info.id), changed: h.generation !== info.source,
      sourceCount: await v.db.packets.where("generation").equals(info.source).count(),
      targetCount: await v.db.packets.where("generation").equals(h.generation).count() };
  }, info);
  assert.deepEqual(r, { before: { text: "rotate me" }, after: { text: "rotate me" }, changed: true, sourceCount: 3, targetCount: 3 });
});

test("rotation quota failure and lost kit do not erase source", async ({ page, assert }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    await v.saveDraft(recordId, 0, { text: "preserved source" });
    const kit = await v.beginRotation(testPhrase);
    const hook = function () { throw new DOMException("Synthetic quota", "QuotaExceededError"); };
    v.db.packets.hook("creating", hook); let error;
    try { await v.resumeRotation(testPhrase, kit); } catch (e) { error = e.code; }
    v.db.packets.hook("creating").unsubscribe(hook);
    const before = await v.read("drafts", recordId); await v.abandonRotation();
    await v.saveDraft(recordId, 1, { text: "source still writable" });
    return { error, before, after: await v.read("drafts", recordId), retained: (await v.db.meta.toArray()).some(r => r.key.startsWith("abandoned:")) };
  });
  assert.equal(r.error, "STORAGE_FULL_NOT_SAVED"); assert.deepEqual(r.before, { text: "preserved source" });
  assert.deepEqual(r.after, { text: "source still writable" }); assert.equal(r.retained, true);
});

test("plaintext inspection and worker termination", async ({ page, assert }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    await v.saveRecord(recordId, 0, { text: "synthetic private canary" }, { reason: "synthetic audit canary" }, operation());
    const snapshot = JSON.stringify(await Promise.all(v.db.tables.map(t => t.toArray())));
    const leaked = ["synthetic private canary", "synthetic audit canary", testPhrase, kit.code].some(s => snapshot.includes(s));
    const worker = new vaultTest.CryptoWorker(); const work = worker.call("create", crypto.randomUUID(), testPhrase);
    worker.terminate(); let terminated; try { await work; } catch (e) { terminated = e.code; }
    return { leaked, terminated, local: localStorage.length, session: sessionStorage.length, caches: await caches.keys() };
  });
  assert.deepEqual(r, { leaked: false, terminated: "LOCKED", local: 0, session: 0, caches: [] });
});

test("browser process restart retains ciphertext and requires unlock", async ({ launcher, origin, output, name, assert, restrictNetwork }) => {
  const directory = `${output}/profiles/${name}-${crypto.randomUUID()}`;
  let context = await launcher.launchPersistentContext(directory, { headless: true });
  await restrictNetwork(context);
  let page = await context.newPage(); await page.goto(origin); await setup(page);
  const info = await page.evaluate(async () => {
    await v.saveDraft(recordId, 0, { text: "process restart canary" });
    return { vaultId: v.vaultId, id: recordId, phrase: testPhrase };
  });
  await context.close(); // Terminates this persistent browser process, not just its tab.
  context = await launcher.launchPersistentContext(directory, { headless: true });
  await restrictNetwork(context);
  try {
    page = await context.newPage(); await page.goto(origin); await page.waitForFunction(() => !!window.vaultTest);
    const r = await page.evaluate(async info => {
      const v = new vaultTest.Vault(info.vaultId); const locked = !v.isUnlocked;
      await v.unlock(info.phrase); return { locked, record: await v.read("drafts", info.id) };
    }, info);
    assert.deepEqual(r, { locked: true, record: { text: "process restart canary" } });
  } finally { await context.close(); }
});

test("pending operation identity is immutable and future schema is preserved", async ({ page, assert }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    const op = operation(); await v.saveRecord(recordId, 0, { value: "first" }, {}, op);
    let replay, future;
    try { await v.saveRecord(recordId, 1, { value: "changed" }, {}, { ...op, payload: { value: "modified intent" } }); }
    catch (e) { replay = e.code; }
    const retained = await v.read("records", recordId);
    const h = await v.db.header(); await v.db.meta.put({ key: "header", value: { ...h, schema: 999 } });
    try { await v.read("records", recordId); } catch (e) { future = e.code; }
    return { replay, future, retained, count: await v.db.packets.count(), schema: (await v.db.meta.get("header")).value.schema };
  });
  assert.deepEqual(r, { replay: "REVISION_CONFLICT", future: "UNSUPPORTED_FORMAT", retained: { value: "first" }, count: 3, schema: 999 });
});

test("header swap abort preserves old passphrase", async ({ page, assert }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    const hook = () => { throw new DOMException("Synthetic header abort", "AbortError"); };
    v.db.meta.hook("updating", hook); let failure;
    try { await v.changePassphrase(testPhrase, "different synthetic phrase after change"); } catch (e) { failure = e.code; }
    v.db.meta.hook("updating").unsubscribe(hook);
    await v.lock(); await v.unlock(testPhrase);
    return { failure, unlocked: v.isUnlocked };
  });
  assert.deepEqual(r, { failure: "STORAGE_FAILED_NOT_SAVED", unlocked: true });
});

test("recovery confirmation gates writes; interrupted onboarding resumes", async ({ page, assert }) => {
  const r = await page.evaluate(async () => {
    const v = new vaultTest.Vault(crypto.randomUUID()); const phrase = "synthetic onboarding interrupted phrase";
    await v.create(phrase); let first;
    try { await v.saveDraft(crypto.randomUUID(), 0, { text: "not recoverable yet" }); } catch (e) { first = e.code; }
    await v.lock(); await v.unlock(phrase);
    const next = await v.reissueRecovery(phrase); await v.confirmRecovery(next);
    const result = await v.saveDraft(crypto.randomUUID(), 0, { text: "recoverable" });
    return { first, committed: result.committed };
  });
  assert.deepEqual(r, { first: "RECOVERY_NOT_CONFIRMED", committed: true });
});

test("Chromium enforced origin quota rejects storage without hooks", async ({ launcher, origin, output, name, assert, restrictNetwork }) => {
  if (name !== "chromium") return { notApplicable: "CDP quota override is Chromium-only; injected transaction failures run separately in every engine" };
  const context = await launcher.launchPersistentContext(`${output}/profiles/quota-${crypto.randomUUID()}`, { headless: true });
  await restrictNetwork(context);
  const page = await context.newPage(); await page.goto(origin);
  const session = await context.newCDPSession(page);
  await session.send("Storage.overrideQuotaForOrigin", { origin, quotaSize: 50000 });
  try {
    await setup(page);
    const quota = await session.send("Storage.getUsageAndQuota", { origin });
    await page.evaluate(() => v.saveDraft(recordId, 0, { text: "keep before quota failure" }));
    const r = await page.evaluate(async () => {
      let failure, committed = 0;
      // Chromium can reserve quota in chunks; exhaust the bounded reservation as well.
      for (let i = 0; i < 128; i++) {
        try { await v.saveDraft(crypto.randomUUID(), 0, { text: "x".repeat(100000) }); committed++; }
        catch (e) { failure = e.code || e.name; break; }
      }
      return { failure, committed, count: await v.db.packets.count(), before: await v.read("drafts", recordId) };
    });
    assert.ok(["STORAGE_FULL_NOT_SAVED", "STORAGE_FAILED_NOT_SAVED"].includes(r.failure), JSON.stringify({ quota, r }));
    assert.equal(r.count, r.committed + 1); assert.deepEqual(r.before, { text: "keep before quota failure" });
  } finally { await session.send("Storage.overrideQuotaForOrigin", { origin }); await session.detach(); await context.close(); }
});

test("saved recovery kit repairs matching damaged wrapper", async ({ page, assert }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    await v.saveDraft(recordId, 0, { text: "recover from kit" }); await v.lock();
    const row = await v.db.meta.get("header");
    row.value.recovery.ciphertext = "00".repeat(48); await v.db.meta.put(row);
    let wrong; try { await v.unlock(kit.code, true); } catch (e) { wrong = e.code; }
    await v.unlockWithKit(kit);
    return { wrong, value: await v.read("drafts", recordId) };
  });
  assert.deepEqual(r, { wrong: "WRONG_SECRET_OR_CORRUPT", value: { text: "recover from kit" } });
});

test("durable lock fence rejects a missed cross-tab signal", async ({ page, assert }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    const h = await v.db.header();
    // Model the sender's committed epoch when the receiving tab missed BroadcastChannel delivery.
    await v.db.meta.put({ key: "header", value: { ...h, lockEpoch: h.lockEpoch + 1 } });
    let code; try { await v.saveDraft(recordId, 0, { text: "stale" }); } catch (e) { code = e.code; }
    return { code, locked: !v.isUnlocked, count: await v.db.packets.count() };
  });
  assert.deepEqual(r, { code: "LOCKED", locked: true, count: 0 });
});

test("separate tabs contend for one revision without lost updates", async ({ page, context, origin, assert }) => {
  await setup(page);
  const info = await page.evaluate(() => ({ vaultId: v.vaultId, id: recordId, phrase: testPhrase }));
  const second = await context.newPage(); await second.goto(origin);
  await second.evaluate(async info => {
    window.v2 = new vaultTest.Vault(info.vaultId); window.id2 = info.id; await v2.unlock(info.phrase);
  }, info);
  const results = await Promise.all([
    page.evaluate(async () => { try { await v.saveDraft(recordId, 0, { value: 1 }); return "saved"; } catch (e) { return e.code; } }),
    second.evaluate(async () => { try { await v2.saveDraft(id2, 0, { value: 2 }); return "saved"; } catch (e) { return e.code; } }),
  ]);
  assert.deepEqual(results.sort(), ["REVISION_CONFLICT", "saved"]);
});

test("corrupt rotation staging cannot activate over the source", async ({ page, assert }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    await v.saveDraft(recordId, 0, { text: "source preserved" });
    const source = (await v.db.header()).generation;
    const kit = await v.beginRotation(testPhrase); await v.resumeRotation(testPhrase, kit);
    const job = await v.db.rotation(); const p = (await v.db.packets.where("generation").equals(job.target.generation).toArray())[0];
    p.ciphertext = "00".repeat(p.ciphertext.length / 2); await v.db.packets.put(p);
    let failure; try { await v.resumeRotation(testPhrase, kit); } catch (e) { failure = e.code; }
    return { failure, same: (await v.db.header()).generation === source, value: await v.read("drafts", recordId) };
  });
  assert.deepEqual(r, { failure: "CORRUPT_RECORD", same: true, value: { text: "source preserved" } });
});
