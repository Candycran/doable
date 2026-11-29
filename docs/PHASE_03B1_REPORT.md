# Phase 03B.1: encrypted vault and local persistence

Completed for owner review, 29 November 2026. **Only Phase 03B.1 is implemented.** No Phase 03B.2
domain commands, B.3 sync endpoints/conflict engine, B.4 combined sync acceptance, product feature
screens, service workers or final backup interface were started. No production configuration or
hosting changed. All data used here was synthetic.

## Repository checkpoints and approvals

Reviewed approved Phase 03A documents/evidence, reran 12 foundation tests (0.41 seconds), candidate
scan (233 files, zero findings), history scan (266 blobs, zero findings) and whitespace checks.
Confirmed GitHub `Candycran/doable` public, as authorised. Created and pushed **1b044d3**,
`Complete Phase 03A: Offline architecture and security design`, to `phase-03-offline-sync`.

Appended the owner's exact mandatory-stack clarification to AGENTS.md. The integrity test now permits
only appended AGENTS content, checking the original approved byte prefix against its original hash.
No approved manifest/hash was regenerated. Recorded A1–A8 conditions and the eight approved security
screen adjustments in V1.5_OVERRIDES.md. Original HTML/screens/assets remain unchanged.

This implementation is checkpointed on the same development branch with the message
`Complete Phase 03B.1: Encrypted vault and local persistence`. No Phase 03 merge into main is authorised
or performed. Main/origin-main remain at approved Phase 02 commit 797b72a. Review the checkpoint's Git
hash in the accompanying completion message/history; a report cannot embed its own commit hash.

## Implemented functionality

- Dexie-backed browser database with explicit structural versions 1/2 and versioned authenticated
  encrypted packets. It stores opaque metadata, wrapped keys and ciphertext only.
- Dedicated locally bundled crypto worker. Random 256-bit root, nonextractable HKDF material,
  purpose-specific AES-256-GCM keys, 96-bit nonces, 128-bit tags, authenticated routing metadata and
  an HMAC-authenticated header. No root key crosses the worker boundary.
- Argon2id 64 MiB/t3/p1 default; explicit PBKDF2-SHA256 compatibility profile (1m default, 600k floor).
  Bounded CPU/memory settings, NFC encoding, minimum 16 Unicode code points, maximum 256 UTF-8
  bytes, no silent fallback or weakening. Recommend six independently random words.
- Independent random 256-bit recovery secret, grouped Base32/checksum, authenticated recovery
  envelope, transient separately saved kit and verification gate. A saved matching kit can repair a
  corrupted local recovery wrapper when the original header authentication still verifies.
- Vault create/unlock/lock, atomic passphrase rewrap, kit reissue for interrupted onboarding and
  non-destructive persisted wrong-secret throttling: after five failures, 30 seconds doubling to
  five minutes. Cooperative tabs serialize KDF work. This does not stop offline copies being guessed.
- Five-minute trusted-activity idle lock, immediate visibility-background/pagehide and manual lock,
  BroadcastChannel lock signals, local asynchronous epoch cancellation and durable transaction fences.
  Lock terminates the worker and invokes cleanup listeners; committed data/outbox are never erased.
- Atomic encrypted record + audit + immutable queued operation writes, expected-revision checks,
  encrypted draft primitives, persisted operation identity and explicit encrypted `queued` state.
  Values remain caller-validated generic records; domain validation arrives in B.2.
- Durable nonce reservations and encryption budgets **before encryption**. Unused/abandoned
  reservations remain consumed; collision handling occurs before crypto. Cooperative Web Locks and
  transaction CAS prevent concurrent lost updates. A failed write never reports Saved on device.
- Quota/transaction failure handling, actual persistence/usage queries, structural migration,
  resumable generation staging and root-key rotation foundations. Rotation preserves old data and
  pending intents, verifies complete decrypted equivalence before activation, then locks.

The [vault integration contract](../frontend/src/vault/README.md) documents methods, errors, exact
stores, metadata leakage, lock cleanup duties, CSP/build requirements and recovery limits.

## Files and dependencies

```text
frontend/
  src/vault/
    format.ts          versioned schemas, bounds, encoding and authenticated metadata
    crypto.ts          worker-owned KDF, wrapping, recovery and packet crypto
    worker.ts          serial, bounded-method RPC dispatch and sanitised failures
    worker-client.ts   same-origin worker lifecycle and cancelled pending calls
    database.ts        Dexie versions, pre-encryption reservations and storage errors
    vault.ts           lifecycle, transaction orchestration, draft and rotation primitives
    README.md          integration/security contract
  scripts/build-vault.mjs
  tests/vault/
    entry.ts           synthetic-only browser entry, excluded from product export
    run.mjs            disposable real-browser runner with restricted network and CSP
    scenarios.mjs      acceptance cases and deterministic fault injections
  public/licenses/     Dexie and hash-wasm notices
  package.json / package-lock.json
docs/PHASE_03B1_REPORT.md
docs/DECISIONS.md / PHASE_03_TEST_PLAN.md
scripts/check_typescript_format.mjs
.gitignore
```

Runtime additions pinned exactly: **dexie 4.4.7** (Apache-2.0), **hash-wasm 4.13.0** (MIT).
Development-only **esbuild 0.28.2** bundles the worker; it is not an application backend. Lockfile
integrities match the Phase 03A artifacts. Installation used `--ignore-scripts`; no package lifecycle
script was required. npm audit reports zero known vulnerabilities. Exact hashes remain in the lockfile.
Package auditing and known-answer tests are not an independent cryptographic implementation audit.

`build:vault` emits ignored `frontend/public/vault-crypto.js`; `start`/`build:web` invoke it. WASM is
inside the local bundle, with no CDN or runtime WASM download. Expo's exported worker was compared
byte-for-byte to the tested local bundle; licenses are present in the export. No existing backend,
domain calculation, feature route, mascot/font/icon or design-reference source was changed by B.1.

## Storage and crypto decisions implemented

The Phase 03A separate-purpose store sketch is consolidated into one `packets` table with
`[generation+purpose+id]` primary key and generation/purpose indexes. This makes atomic multi-purpose
writes straightforward and reduces schema duplication. Domain types, natural keys, timestamps,
payloads, relationships and outbox state stay encrypted. Opaque packet IDs, storage purpose, local
revision, generation/key ID, sizes, KDF settings, lock/throttle hints and reservation counts are
plaintext metadata. This is documented leakage, not an anonymity claim.

The save sequence is: obtain writer lock; verify authenticated header/prior packet/revision; reserve
nonce/budget in a completed metadata transaction; encrypt in worker; commit encrypted record/audit/
outbox in one transaction after header/generation/epoch/revision checks; only then return committed.
Reservation success is never a saved-record acknowledgement. Failed packets do not recycle nonces.
Headers bind generation, schema, wrappers and recovery-confirmation state. The lock epoch is a
cooperative safety fence; it is not cryptographic authority against someone editing browser storage.

Passphrase changes rewrap the root. Old copies of wrappers remain usable with old secrets; rewrap
cannot revoke them. Rotation creates a fresh root and generation, freezes normal writes, copies in
bounded batches and verifies every target against the source. Interruption or quota failure keeps
source data readable. The owner can resume with the new kit or abandon an unactivated job without
erasure. Old generations/wrappers are retained intentionally; destructive cleanup is not implemented.
There is no claim of full compromise remediation while old copies remain accessible.

Structural version 1 → 2 only adds an index; no crypto inside a versionchange transaction. Unknown
payload schemas fail closed. This is a migration foundation, not a library of future payload adapters.
Large-dataset scans during final rotation verification still require physical-device memory profiling.

## Verification commands and results

Commands below ran from repository root. Browser tests used the existing downloaded Playwright
binaries under ignored tmp/. Each browser context/profile is synthetic and disposable; no production
credentials or user browser profiles were used. PostgreSQL used the established loopback-only,
disposable 18.7 cluster with generated ignored credentials and restricted runtime role, then stopped.

| Exact command/check | Observed final result |
| --- | --- |
| `uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin` | **133 passed**, no skips/failures, 90.79 seconds; all Phase 00–02 regressions and migrations |
| `npm --prefix frontend test` | **49 passed**, including shared Python/TypeScript golden parity cases |
| `$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) 'tmp/phase03a/browsers'` followed by `npm --prefix frontend run test:vault` | **73 passed**, zero failed; 2 explicitly not-applicable engine-specific cases below |
| `npm --prefix frontend run typecheck` | Passed |
| `node scripts/check_typescript_format.mjs` | 9 TypeScript files, zero formatting differences |
| `npm --prefix frontend run build:web` | Expo static export succeeded, bundled worker/licenses included |
| `npm --prefix frontend run check:expo` | Dependencies compatible |
| `npm --prefix frontend run doctor` | 20/20 checks passed |
| `npm --prefix frontend audit --audit-level=low` | Zero vulnerabilities |
| `uv run --project backend --frozen ruff check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts` | Passed |
| `uv run --project backend --frozen ruff format --check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts` | 32 files formatted correctly |
| `uv lock --project backend --check` | 66 packages, valid locked resolution |
| `uv run --project backend --frozen pip-audit --progress-spinner off` | No known vulnerabilities |
| `python scripts/check_repository.py` | 247 candidates, zero findings |
| `python scripts/check_history.py` | 289 reachable historical blobs before B.1 commit, zero findings |
| `python scripts/check_repository.py --staged` | Exact staged candidate set reviewed; zero findings |
| `git diff --cached --check` | Clean after removing an extra trailing blank line in the copied new dependency license |
| `uv run --project backend --frozen pytest tests/foundation -q` | Final preservation rerun: 12 passed in 1.40 seconds |

Browser acceptance results:

| Actual desktop engine | Passed | Failed | Explicitly not applicable |
| --- | --- | --- | --- |
| Chromium 159.0.8154.6 | 25 | 0 | 0 |
| Firefox 159.0 | 24 | 0 | 1: Chromium CDP quota override |
| WebKit 27.2 | 24 | 0 | 1: Chromium CDP quota override |

These are scenario counts, each with multiple assertions. Raw sanitised results are generated in
ignored `tmp/phase03b1/results.json`. The earlier 03A timing probe remains unchanged as historical
evidence; its timings are not physical-phone measurements or a production latency certification.

Cases exercise native PBKDF2 and AES-256-GCM known answers, an Argon2id expected result independently
computed with locked Python cryptography, KDF bounds, actual worker RPC/termination, passphrase and
recovery errors, recovery-envelope repair, wrong-secret throttling, authenticated-header/AAD/ciphertext
tampering, real IDB atomic abort, durable nonce collisions/budgets, concurrent separate tabs, missed
lock signals, pagehide/idle timers, reload and complete persistent-browser-process restart, structural
migration, interrupted/corrupt/quota-failed rotation, immutable queued UUIDs and plaintext canary scans.

The exact minified worker ran under a restrictive CSP allowing `wasm-unsafe-eval`, **not** broad
`unsafe-eval`, with only same-origin network access. No CSP violations remained. In Firefox, 27 requests
from antivirus-injected scripts were blocked in the final test contexts. This environmental interference
is not a Doable dependency; antivirus settings were not changed. Unexpected other off-origin requests
still fail the runner. No real secrets were used in these contexts.

Quota evidence is distinguished carefully: all three engines execute actual IndexedDB transactions
with deterministic AbortError/QuotaExceededError injection, proving application rollback handling.
Chromium additionally enforced a real 50,000-byte origin quota using CDP **before database creation**;
oversized writes failed without hooks and the previously committed draft remained intact. Its browser
reported an abort in this case, correctly surfaced as not saved. Equivalent genuine quota pressure
on Firefox/WebKit and physical storage exhaustion remain unverified, not passed by the injections.

## Failed checks and corrections

- Sandbox initially denied esbuild child-process spawning. Authorised build/test execution succeeded;
  no security protection or dependency check was removed.
- First idle-timer test installed Playwright's clock after the constructor started its timer. Moved
  clock installation before construction; idle/background/stale-work tests now pass in all engines.
- Firefox antivirus injected external scripts into clean test contexts. The runner now aborts every
  off-origin request and records the known environment interference separately. This was not fixed
  by disabling antivirus or allowing a remote dependency.
- A quota override applied after IndexedDB was open did not enforce the requested bound on existing
  allocation. Setting it before database creation produced actual rejection. The test accepts the
  browser's truthful generic storage-abort result rather than requiring an invented quota diagnosis.
- Review added authenticated generation/wrapper metadata, persistent missed-broadcast fencing,
  recovery-envelope repair, corrupted-staging refusal and explicit onboarding resumption tests.
- TypeScript's formatter required a second pass on two new files; final formatting check is clean.
  No final failing product regression was skipped or replaced with a mock.

## Security assumptions, outstanding tests and limits

This is **local at-rest encryption, not end-to-end encryption**. The future Python sync service and
PostgreSQL can read accepted domain records. Existing Phase 01 Google verification, explicit owner,
session/CSRF model and rate limits are unchanged. Enrolment/device-session integration remains B.3.
Production database/backup encryption, server access controls and retention remain deployment gates.

Encryption does not defend against malicious same-origin code, active XSS, compromised browser/OS,
extensions or an attacker already using an unlocked vault. Nonextractable keys and worker termination
do not guarantee physical RAM erasure. Browser storage may be evicted/cleared/lost; a recovery key
recovers keys, not absent records. Google can recover access to synced server copies after approved
sign-in but cannot decrypt an existing local vault. A server cannot wipe an unlocked offline device.

Physical Android Chrome/iOS Safari, including installed PWA, **have not been tested**. Candidate QA
floor is Android 14+ with current/previous stable Chrome and iOS 18+ Safari on vendor-maintained OS
versions, subject to owner phone-model confirmation and real capabilities/performance. Required checks:
secure context, IndexedDB, Web Crypto, Worker, Web Locks and BroadcastChannel; Argon additionally
requires executable local WASM. Version strings alone do not prove suitability.

Outstanding before release: low-end phone KDF latency/p95/peak memory/thermal impact, real OS app
switching/snapshots/suspension, storage pressure/eviction, installed mode, physical restart and real
password-manager/save-file/Google interactions. Primitive onboarding/rotation resumption passes now;
there is no security UI to verify yet. No screenshots of feature screens are supplied because none
were implemented. Later UI must clear plaintext via onLock, autosave drafts only when committed and
never promise preservation of uncommitted keystrokes.

Final backup packaging/restore UI, arbitrary damaged-header salvage, future payload migrations,
large-history rotation profiling and explicit old-generation cleanup remain later work. Phase 06
separately tests service-worker caching, installation and cold offline app launch. Current tests load
the test application normally then exercise local persistence without a Python API; they do not
prove service-worker offline launch.

## Readiness and next approval gate

The vault/local persistence API is ready for review as the foundation for B.2's offline domain command
layer. B.2 must add validated domain commands, canonical UUID/alias/dependency rules, late-declaration
supersession and validation parity; none is implied complete by generic encrypted storage. B.3 owns
server sync/conflicts, B.4 their combined acceptance. All 54 references, custom SVGs, poses/animations,
fonts/colours, exact tagline and five tabs remain protected. Stop for owner approval before B.2.
