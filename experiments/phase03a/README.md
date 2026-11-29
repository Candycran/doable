# Isolated Phase 03A browser feasibility evidence

This directory contains a synthetic disposable probe, not a Doable vault or sync implementation.
It tests actual browser APIs through Playwright using a loopback static test server. The server is
test infrastructure only; Doable's application backend remains Python. No account, phone, personal
records or production credentials are used. Application manifests and lockfiles are unchanged.

## Reproduce from the repository root (PowerShell)

Use the repository's locked Node/npm, frontend dependencies and Python environment. The extra
packages and matching browser binaries are installed only under ignored `tmp/phase03a/`:

```powershell
npm install --prefix tmp/phase03a --ignore-scripts --save-exact dexie@4.4.7 hash-wasm@4.13.0
npm --prefix tmp/phase03a audit --audit-level=low
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) 'tmp/phase03a/browsers'
node frontend/node_modules/playwright/cli.js install chromium firefox webkit
node --check experiments/phase03a/browser-feasibility.mjs
node experiments/phase03a/browser-feasibility.mjs
```

The harness writes aggregate timings/check booleans to `results.json`, returns a nonzero exit code
if an engine fails, closes browsers and loopback server, and deletes the synthetic test database
on successful completion. It uses fresh isolated browser contexts, never your existing browser profile.
Failure diagnostics can contain machine paths; inspect/redact failed output before any commit.

Pinned artifacts verified from registry metadata on 28 November 2026:

| Package | License | npm SHA-512 integrity |
| --- | --- | --- |
| dexie 4.4.7 | Apache-2.0 | `sha512-wemFiCl3DTCnfzyqepUTX1ugbYbkTrw3aEZOG7YjAOUoEQB5g5PrEywPzk5JpbX/SxqQ9IvjUpxCDIEjoOWEfA==` |
| hash-wasm 4.13.0 | MIT | `sha512-GrWl7wsV46fKIXQZB5ebskLZLAmKL6d9RS0fspCxDeQyjoNu1AfTJTMLPOJyfzaQm0ldFiwFN21/w+sE/kgEFQ==` |

The ignored experiment lockfile pins these installations; compare integrity values when reproducing.
The experiment dependency audit returned zero vulnerabilities. This is not a cryptographic audit.
Application adoption requires approval, exact lockfile pins and worker/CSP/physical-phone validation.

## Observations

Final run: 28 November 2026, Windows desktop/headless, Playwright 1.65.1. Chromium 159.0.8154.6,
Firefox 159.0 and WebKit 27.2 each passed 16 assertions (48 total). Native Web Crypto PBKDF2-SHA256
at 600k/1m iterations and hash-wasm Argon2id 64 MiB/t3/p1 were timed six times with fresh salts,
discarding one warm-up. `results.json` retains five samples, median and maximum for each engine/profile.
No CPU model/serial/hostname or user identifier is recorded. Results are illustrative local timings,
not a reproducible hardware benchmark or phone recommendation.

Checks cover two KDF known answers, AES-GCM roundtrip/tamper/wrong-key/wrong-AAD behaviour,
nonextractable key export failure, paired IndexedDB transaction and abort, stored-ciphertext decrypt,
connection/page reload persistence, unrelated-await transaction failure, Web Locks/second-tab exclusion
and empty localStorage in the synthetic context. Reusing an already encrypted test packet in two
stores is not generating two encryptions with one nonce; it is not a proposed product packet format.

The Argon2id expected result was independently computed with the locked Python cryptography library:

```powershell
uv run --project backend --frozen python -c "from cryptography.hazmat.primitives.kdf.argon2 import Argon2id; print(Argon2id(salt=bytes([2])*16,length=32,iterations=3,lanes=1,memory_cost=65536).derive(bytes([1])*32).hex())"
```

Expected synthetic result: `577a81cb3dc2546446cda5871efa74c3393a40b1708589be07bd4c95afd1223e`.
PBKDF2 uses the public password/salt/one-iteration SHA-256 vector in the harness. One iteration is
strictly a known-answer test; it is never a proposed password protection setting.

An initial run lacked matching browser binaries; the commands above resolved that. Initial Firefox
timing reused identical KDF inputs and returned implausible near-zero samples. Those timings were
excluded. The checked-in final run uses changing salts and known-answer checks; no caching explanation
is claimed as proven. The final raw results contain no error entries.

Important limits: no real vault key wrapping, passphrase changes, recovery packaging, sync, PostgreSQL
protocol, domain operations, product worker/CSP or UI are exercised. The forced unrelated-await
failure may leave its earlier write committed; that is precisely why crypto must be prepared outside
the real transaction. Persistence means reopen/reload only, not browser-process restart or eviction
survival. Persistence permission was not granted in these contexts. Physical Android/iOS tests remain
required, as specified in [the full plan](../../docs/PHASE_03_TEST_PLAN.md).
