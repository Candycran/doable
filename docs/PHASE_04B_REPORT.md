# Phase 04B performance work in progress

Desktop evidence only. The starting point is b011aa9. Instrumentation lives in the
isolated sync test bundle. WebKit processed 64 MiB through the retained query in
259.66 s. Staging took 131.89 s and activation took 49.05 s. The retained read
spent 33.91 s opening encrypted packets, 1.56 s selecting them and 1.85 s planning.
These nested timings cannot be added together across phases.

Twelve synthetic 240 KiB conversions on WebKit took 539/1020 ms encode/decode
before and 3/7 ms after the byte conversion change. The ciphertext representation,
size checks, lowercase alphabet, crypto and KDF are unchanged. String validation
counts Unicode code points once. TypeScript passed, 128 unit tests passed and
the formatter found zero differences.

The single baseline limits case passed including overflow and rollback. Its edit took
42.77 s, including 38.81 s opening 330 packets. The original 03B.4 edit was 118.33 s.
The revised vault reads up to 16 shadow packets at once and opens at most 32 packets
or 512 KiB per worker request. Each packet retains independent AAD and authentication.
The encrypted activation directory selects relevant pages under the writer. Missing
selected packets fail closed and legacy activations use the full scan. A daily
dashboard query shares one projection. No plaintext index or cache persists.

Type checking, 129 unit cases, formatting and both audits passed. Desktop offline
lifecycle passed on three engines. WebKit recording p95 was 1002 ms over 33 samples
with other jobs running. Keep that result and measure separately under isolation.
Earlier 76 vault and 24 offline scenarios passed before worker batching. Final
regressions are in progress. One longer Windows profile path failed to open IndexedDB.
A shorter disposable path passed. All 24 offline cases passed after batching.
Expo Doctor reported two available SDK patches. Expo 58.1.4 and Router 58.1.1
restored compatibility and 20/20 checks. The compiled browser harness and vault
worker had identical SHA-256 hashes before and after. TypeScript, unit tests
and npm audit passed again on the new lock.

Next, finish the browser runs and compare the isolated limits fixtures on all
engines, including selected-page integrity, rollback, edit distributions and memory.
Verify compatibility, builds, secure access, history and references. Keep physical
device, installed launch and deployment requirements open.
