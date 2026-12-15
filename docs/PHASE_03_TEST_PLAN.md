# Phase 03 test plan and Phase 03A evidence

Current status: B.1/B.2 approved; B.3 implementation and its executed evidence are recorded in the
addendum below and PHASE_03B3_REPORT.md. Earlier status paragraphs describe their historical gates.

Status: architecture review, completed 29 November 2026. This document separates **executed 03A
checks** from **required, unimplemented 03B tests**. No vault, sync endpoint, product screen or
service worker is implemented by the feasibility harness. Companion contracts:
[architecture](PHASE_03_ARCHITECTURE.md), [vault](VAULT_SECURITY_DESIGN.md),
[sync](SYNC_PROTOCOL.md). Owner decisions A1–A8 remain open.

## Executed checkpoint verification

Before committing Phase 02, reviewed its pending implementation against the approved requirements
and reran the following from the repository root. This run is distinct from the earlier Phase 02
report; the database suite took 61.42 seconds here.

| Exact command | Result observed |
| --- | --- |
| `uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin` | 133 passed, no skips/failures, actual PostgreSQL 18.7, 61.42 seconds |
| `uv run --project backend --frozen ruff check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts` | Passed |
| `uv run --project backend --frozen ruff format --check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts` | 32 files formatted correctly |
| `uv lock --project backend --check` | 66-package resolution valid |
| `uv run --project backend --frozen pip-audit --progress-spinner off` | No known vulnerabilities |
| `npm --prefix frontend run typecheck` | Passed |
| `npm --prefix frontend test` | 49 passed |
| `node scripts/check_typescript_format.mjs` | Two domain files passed |
| `npm --prefix frontend run check:expo` | Dependencies compatible |
| `npm --prefix frontend run doctor` | 20/20 passed |
| `npm --prefix frontend run build:web` | Static export succeeded |
| `npm --prefix frontend audit --audit-level=low` | Zero vulnerabilities |
| `python scripts/check_repository.py` | 226 candidates, zero findings before checkpoint |
| `python scripts/check_history.py` | 258 reachable historical blobs, zero findings before checkpoint |
| `git diff --check` | No whitespace errors |

The PostgreSQL run used a disposable local cluster, synthetic fixtures, generated ignored credentials
and restricted runtime role. It exercised migrations and all 63 Phase 00/01 regressions as part of
the 133-test suite. The cluster was stopped after testing. No production database was provisioned.

Created `797b72a5c389ddf6bbfb9676897d28599d513657`, **Complete Phase 02: 12-week execution engine**,
fast-forward merged into main, pushed, and compared remote main to that exact hash. GitHub API
confirmed public visibility as authorised. Created `phase-03-offline-sync` at that checkpoint.
Phase 03 has not been merged. Its documents are proposed changes, not approved implementation.

## Executed isolated browser feasibility

Reproduction commands, pinned package artifacts and raw results are in
[experiments/phase03a/README.md](../experiments/phase03a/README.md) and
[results.json](../experiments/phase03a/results.json). `node experiments/phase03a/browser-feasibility.mjs`
ran against actual browser IndexedDB, Web Crypto and Web Locks APIs using new disposable contexts.
All **16 assertions in each of three engines (48 assertions total)** passed:

- Native PBKDF2 known-answer vector; Argon2id result matched an independently computed locked
  Python cryptography value.
- AES-256-GCM roundtrip, changed ciphertext/AAD/wrong-key rejection, nonextractable key export rejection.
- Paired Dexie writes, forced transaction abort retaining both original stores, connection reopen
  retaining ciphertext and successful decryption from stored bytes.
- An unrelated await caused the expected transaction-expiration failure. A previous write may have
  auto-committed; this negative probe demonstrates why encrypting inside a domain transaction is unsafe.
- Web Locks availability and exclusion of a second tab while the first holds the same lock.
- Page reload retained ciphertext; localStorage was empty in the synthetic context.

Desktop engines: Chromium 159.0.8154.6, Firefox 159.0, WebKit 27.2, Windows, headless, Playwright 1.65.1.
Median/max KDF measurements and limitations are recorded in VAULT_SECURITY_DESIGN.md. Fresh salts
were used for each timed invocation, one warm-up discarded, five samples retained. An initial Firefox
identical-input timing anomaly was excluded; the corrected run and cross-checks are the evidence.
The initial launch also found missing matching browser binaries; installing them under ignored tmp/
resolved this. No unresolved test failure remains in the recorded final browser results.

The persistence probes show connection/page-reload persistence only. They do **not** establish durable
survival of OS/browser termination, storage eviction, physical disk failure, installed-PWA behaviour,
production CSP/worker bundling or mobile memory/latency. `persisted()` was false in all three contexts;
the presence of the persistence API is not a grant. Checking an empty synthetic localStorage does
not prove that a future application never leaks secrets. The harness has no real user records.

## Phase 03B test environments and evidence rules

1. Pure domain tests: preserve current Python/TypeScript golden cases; add shared expected command
   validation/state-transition fixtures with a fixed clock and named IANA zones. Neither language
   generates the other's expected result. Include independent assertions for boundaries and errors.
2. Browser tests: Playwright Chromium/Firefox/WebKit, actual Dexie/IndexedDB/Web Crypto/worker code,
   isolated origins/profiles and synthetic records. Block every API request after initial enrolment;
   count attempted fetches to ensure local commands have no dependency on a responding server.
   Node IndexedDB mocks may assist unit tests but are never persistence/security acceptance evidence.
3. Server tests: existing portable PostgreSQL 18.7 runner with Alembic migrations, a restricted app
   role and separate real connections for concurrent transactions. Never replace PostgreSQL locking,
   constraints, receipt durability or cursor tests with SQLite/mocks.
4. Combined sync tests: actual browser storage/crypto plus FastAPI and real PostgreSQL. Inject network
   faults at explicit boundaries; authentication fixtures use the Phase 01 verifier seam for synthetic
   claims, retaining real owner/session/Origin/CSRF enforcement. No production Google credentials.
5. Physical phones: selected Android Chrome and iOS Safari/browser-installed variants. Real hardware
   is required for memory pressure, suspension, restart, storage persistence and input/recovery UX.
   Mobile viewport emulation and desktop WebKit cannot substitute for this evidence.

Every result records command, revision, dependency/browser/OS versions, synthetic fixture version,
pass/fail/skip counts and failure reason. Screenshots/traces use synthetic data and exclude request
credentials, passphrases and recovery codes. Test artifacts stay ignored. A skipped required case
blocks completion of its gate; do not silently convert it to a mock or count it as passed.

## Required local domain and parity tests (not yet run)

| ID | Scenario and acceptance assertion |
| --- | --- |
| D01 | Create/edit vision and annual direction fully offline; local UUID and audit survive reopen; no network needed |
| D02 | Create/manage cycle, goal, outcome and habits/schedules offline; one-active/five-goal/parent constraints enforced atomically within the vault |
| D03 | Confirm week and add future commitments; frozen denominators/targets remain stable after schedule changes; exact canonical UUIDv5 fixtures match Python byte-for-byte |
| D04 | Log/correct binary/count/duration/quantity and quota activities; one activity/slot, no excess spillover or duplicate credit; reasoned correction history retained |
| D05 | Separate morning/evening/note/review/retrospective creation and editing, unique natural keys, alias assignment and chained revisions without any server IDs yet |
| D06 | Offline insights, historical records, outcome progress, scheduled streaks, seven-pair energy descriptions, Not scored, 85% threshold and aggregate count weighting match Python |
| D07 | Full offline chain cycle → goals → habits → plan → logs → corrections → review, then reconnect; definitions retain IDs, acceptance maps server-assigned journals without duplication |
| D08 | Archive/copy lifecycle, immutable original commitments and copied definitions with fresh IDs; no copied completions or restored archived edits |
| D09 | Shared schema validation: unknown keys, Unicode code points/UTF-8 bounds, decimal six-place precision, enums, nulls, dates/leap/DST/year boundaries and timezone validity |
| D10 | Before/after midnight and past-week upload; approved late-declaration policy only, otherwise preserved blocked intent; malicious client clock cannot claim server-proven timing |

Reuse all 46 existing golden calculation fixtures, preserve their expected results and expand with
validation fixtures. Test expected error codes and state as well as successful values. Contrast local
validity with authoritative concurrency rejection: two disconnected devices may each have one active
cycle, but only one may be accepted globally and neither local subtree may be silently removed.

## Required real-browser storage and vault tests (not yet run)

| ID | Scenario and acceptance assertion |
| --- | --- |
| V01 | Record + outbox + audit + aliases + nonce reservations commit together; abort before/after each write leaves all or none; Saved on device occurs only after transaction completion |
| V02 | Two tabs change same revision; Web Lock and transaction CAS prevent lost updates; stale generation/lock epoch rejects prepared packets; killed lock holder releases ownership safely |
| V03 | Correct/wrong passphrase/recovery key, Unicode NFC and password-manager paste; wrong credentials never produce partial plaintext or a destructive reset |
| V04 | Native/WASM vectors, random salt/key/nonce sizes, bounds, distinct purpose keys and wrappers; inject RNG collision to prove abort/retry, attempt-budget exhaustion to require rotation |
| V05 | Change ciphertext, tag, nonce, AAD, store identity, operation state, schema or wrapper parameters; reject/quarantine safely; oversized KDF parameters rejected before expensive work |
| V06 | Manual, five-minute inactivity, background/pagehide and cross-tab explicit locks; trusted input only resets idle; resumed frozen tab locks before revealing records; stale-epoch work cannot publish locally; already-sent uploads reconcile after unlock |
| V07 | Key handles nonextractable, worker terminated on lock, caches/forms cleared; inspect IndexedDB/localStorage/AsyncStorage/Cache API/logs for synthetic canary plaintext/secrets |
| V08 | Wrong-secret backoff persists/restarts appropriately, no data wipe; demonstrate offline-copy counter bypass rather than claim brute-force prevention |
| V09 | Reopen, reload and real browser-process restart retain ciphertext; locked state after restart, no persisted clear key; unsupported Web Locks/Web Crypto/WASM path fails closed |
| V10 | Quota error before transaction and during writes aborts record and queue together; failed save remains visibly unsaved; actual browser storage pressure tested as well as deterministic fault injection |
| V11 | Persistence grant/denial, private mode, origin changes and cleared storage; no false durability promise; available backup/server recovery and irrecoverable unsynced case distinguished |
| V12 | Structural migration with another tab blocking versionchange; authenticated payload migration interrupted at each chunk; old generation intact until fully verified; unknown future version remains untouched |
| V13 | Passphrase wrapper swap interrupted before/after commit; old/new behaviour matches commit; recovery still valid; old copied wrapper remains a documented risk |
| V14 | Full root rotation with pending/conflicts, crash and quota failure; resume from checkpoint, validate all stores, activate atomically, new nonce domain and new recovery kit |
| V15 | CSP/worker/WASM bundling works offline; no remote fonts/CDN/third-party script introduced; XSS payloads rendered as text and no secrets in traces; malicious trusted code remains outside cryptographic protection |

V06/V07 can demonstrate correct application handling; they cannot prove perfect memory zeroisation
or prevent a malicious OS/browser taking snapshots. Explicitly document those limits in results.

## Required PostgreSQL and end-to-end sync tests (not yet run)

| ID | Scenario and acceptance assertion |
| --- | --- |
| S01 | Enrol explicit authorised owner only; bad issuer/sub/session, missing/wrong CSRF/Origin, revoked device, unbound legacy session and owner mismatch denied without revealing records |
| S02 | Bootstrap includes a consistent complete cut under concurrent writes; page retry/expiry/reorder/corruption never activates partial data; writes after H retrieved after activation |
| S03 | Hold writer A after allocation, start B on another real connection; B cannot publish ahead; rollback A then proceed B; direct Phase 01/02 writers obey the same ordering contract |
| S04 | Receipt, domain, audit and every change event roll back together at each injected failure; use restricted runtime role and query DB invariants after commit/restart |
| S05 | Identical UUID/digest replay before/after response loss and from two devices yields one mutation/credit; same UUID/different body rejected; accepted IDs survive restore/receipt query |
| S06 | Upload accepted then browser crashes before local ACK; replay/query repairs local status without a second log or copied cycle definitions; quota failure on ACK also recovers |
| S07 | Multi-page group interruption, wrong digest/count and out-of-order page; cursor advances only with complete atomic apply; ACK cannot advance past unseen earlier changes |
| S08 | Parent absent/rejected/conflicted, chained local revisions and alias mapping; child remains intact/blocked; cycle in DAG rejected; newly accepted parent unblocks only valid dependencies |
| S09 | Two devices edit same activity/journal/vision; preserve base/local/server, explicit reviewed correction with reason, race during resolution produces another conflict rather than overwrite |
| S10 | Sixth goal, duplicate active cycles, different confirmed plans and archived parent; rejected local subtree retained; no silent LWW, denominator union, resurrection or child deletion |
| S11 | New local edit B while A in flight/ACK/pull; B survives and refers to exact A revision; newer server change produces conflict; older feed group cannot regress an ACKed shadow |
| S12 | Session expiry/offline logout/reauth/device revocation; local unlock still works, upload stops, no pending erasure; revocation removes bound sessions but cannot remotely wipe offline bytes |
| S13 | 16 KiB request, 20-op batch/dependency limits, event/group/snapshot bounds and rate budgets; 429 before acceptance, Retry-After honoured, every mutation charged, no rate-helper partial commit |
| S14 | Interrupted uploads/downloads, retryable 503, terminal 409/422 and schema mismatch; jitter/backoff bounded, no busy loop, state survives restart; upgrade never edits immutable sent intent in place |
| S15 | Multiple browser tabs: one sync leader, continued local edits, leader crash/election; multiple devices serialized by PostgreSQL; browser locks not mistaken for distributed locks |
| S16 | Tombstone/revision and archive after-images; stale edits preserved as conflicts, no resurrection; stale epoch triggers safe resnapshot retaining pending work |
| S17 | Restored backup on new device preserves original UUIDs/digests; fresh enrolment and explicit adoption, accepted receipts reused, old credential excluded, same operation from old/new devices credited once |
| S18 | Migration from populated Phase 02 head to proposed sync schema; rollback/upgrade where supported, correct indexes/FKs/permissions, existing revisions/UUIDs preserved and feed baseline established |

Use barriers/events to control real transactions in S03 rather than probabilistic sleeps. Test a
large multi-event week/copy group at the stated 8 MiB bound and rejects just over it. Capture only
sanitised identifiers/counts. Direct endpoint writes and administrative import paths must have a
publication audit/test; a new bypass is a correctness regression, even if push/pull tests pass.

## Recovery compatibility and Phase 06 boundary

Phase 03B tests internal recovery/migration primitives with synthetic encrypted data: matching kit,
wrong kit, damaged wrapper, corrupt record isolation, unknown schema, fresh-key restore generation,
preservation of every pending/conflicted/rejected dependency, stale receipt reconciliation, and
interruption/quota failure before activation. Do not build the final backup UI to satisfy these tests.

Phase 06 adds complete archive packaging tests: complete manifest/chunk coverage, truncated/reordered/
mixed archives, hostile sizes/KDF headers, matching recovery secret independent of Google, data-only
loss versus key-only loss, old-format adapters, restoring unsynchronised work on another phone and
replaying accepted receipts exactly once. Test backup cut consistency during concurrent local edits.
Old passphrases still opening old copies must be documented honestly.

Phase 06 separately owns **offline application launch**, shell/assets/font/service-worker caching,
installation, update/rollback, recovery after cache eviction and no caching of private API responses.
Phase 03 independent offline operations use an already-loaded application; do not conflate these gates.

## Physical Android/iOS evidence still required

Owner must select minimum supported phones/OS/browser versions (A8). On both Android Chrome and
iOS Safari, measure cold/warm KDF median/p95, peak memory, low-memory failure, battery/thermal effects,
worker suspension, background/foreground locks, browser restart, storage pressure and recovery-code
entry/password-manager use. Include standalone installed mode at Phase 06. No actual phones were
tested in 03A, and no screenshots of implemented security/product screens exist yet.

For later screen approval, capture synthetic 390px-class and narrow supported phone viewports,
keyboard-open states, focus, contrast, 44px targets, reduced motion and long error/recovery text;
compare the exact approved reference IDs listed in the vault design. All 54 protected views and
mascot/icon/font integrity tests remain part of regression checks; do not regenerate their hashes.

## Completion gates

- 03A: required documents and bounded feasibility evidence complete; final candidate/history scans,
  original-asset integrity, syntax and diff checks recorded below. No product code changes.
- 03B: owner approves A1–A8 and device/session/screen policy, then required local/browser/PostgreSQL
  tests run with results, documented failures and physical-device gaps. Maintain all Phase 00–02 tests,
  lint/type/build/dependency audits and repository/history scans. No unexplained skip closes a gate.
- Stop before later phases: no Phase 03 merge or Phase 04 work without the next explicit approval.

### Final 03A repository checks

Final commands/results after documentation review:

| Command/check | Observed result |
| --- | --- |
| `python scripts/check_repository.py` | 233 candidate files, zero findings |
| `python scripts/check_history.py` | 263 reachable historical blobs, zero findings |
| `uv run --project backend --frozen pytest tests/foundation -q` | 12 passed in 0.50s, including approved-original/font hashes and empty environment templates |
| `node --check experiments/phase03a/browser-feasibility.mjs` | JavaScript syntax valid |
| `git diff --check` | No whitespace errors |
| `git diff --name-only 797b72a` and untracked-file review | Only DECISIONS.md append, four design documents and three isolated experiment files |
| `git config --get core.hooksPath` | `.githooks` preserved |
| `git rev-parse main origin/main` | Both match 797b72a5c389ddf6bbfb9676897d28599d513657 |

The initial sandboxed uv attempt could not access its installed cache; the authorised rerun passed.
It was an environment access failure, not a skipped or failing foundation test. Candidate/history
counts increased from Phase 02 because new documents and the approved checkpoint are now included.
No Phase 03 runtime dependency, database migration or application source file should differ from
797b72a. The scanner finds known patterns; manual review and hash checks complement it, not a claim
of absolute absence of every possible secret.


## Phase 03B.1 executed evidence, 29 November 2026

The unimplemented-plan labels above describe the Phase 03A baseline. Owner approved A1-A8 with
conditions and split B.1 vault/persistence, B.2 domain, B.3 sync, B.4 combined testing. Only B.1
is now implemented. See [PHASE_03B1_REPORT.md](PHASE_03B1_REPORT.md) for exact commands/results.

- V01/V02: real IDB paired writes/abort, stale CAS and actual separate-tab races pass.
- V03/V04/V05: passphrase/recovery, independent KDF/AES vectors, parameter bounds, nonce
  collision/attempt limits, ciphertext/AAD/header modification and kit repair pass.
- V06/V07/V08: worker termination, pagehide/clock-driven idle, persistent fence, plaintext
  canary inspection and persistent non-destructive throttling pass. Physical memory erasure,
  mobile app snapshots and real password-manager/auth/file-save UX are not proven.
- V09: connection/page reload and full persistent-browser-process restart pass in all engines.
- V10: injected browser-transaction failures pass in all three engines. Chromium also passes
  real pre-enrolment CDP origin quota rejection; Firefox/WebKit genuine pressure remains pending.
- V11: persistence/estimate query primitive exists; real mobile eviction/clearing/recovery is
  still a device/Phase 06 gate, not completed by the IDB tests.
- V12/V13/V14: structural upgrade, unknown payload schema refusal, header-swap abort, interrupted
  rotation, source retention on quota failure, corrupted target refusal and recovery-kit resumption
  pass. Future payload adapters, large-history profiling and final backup restore remain pending.
- V15: exact local minified worker/WASM passes restricted CSP in actual engines, no CDN or broad
  unsafe-eval. Final product/Google CSP and feature-text XSS rendering are later UI/deployment tests.

Browser final results: Chromium159.0.8154.6 25 passed; Firefox159.0 24 passed; WebKit27.2 24 passed,
zero failures. Chromium-only quota override is explicitly not applicable in the other two, not
counted as passed. Known antivirus injection was isolated with off-origin request blocking; no
security-tool setting changed. All 133 Python/PostgreSQL and 49 frontend regressions pass.

No D-series independent domain or S-series synchronisation completion is claimed. Physical phones
and installed-PWA evidence remain absent. Current UI stays blank; original visual assets unchanged.

## Phase 03B.2 executed coverage, 29 November 2026

Owner approved B.1 and authorised independent local domain operations only. Exact final commands
and results are recorded in [PHASE_03B2_REPORT.md](PHASE_03B2_REPORT.md). No S-series completion
is asserted. Tests use the actual Dexie/IndexedDB/Web Crypto worker, not mocked persistence.

| Plan case | B.2 coverage |
| --- | --- |
| D01 | Vision/annual direction creation and edit, immutable cycle snapshot, retained revisions and process restart |
| D02 | Cycle/goal/habit/schedule commands, one-active and five-goal limits, relationship/ID checks, goal deactivation, duration/quantity precision and prospective pause/resume |
| D03 | UUID byte fixtures; immutable confirmation, future one-off addition, preserved denominator, multi-record nonce batches and schedule rejection for confirmed periods |
| D04 | Binary/count/duration/quantity, partial/skipped/missed, flexible allocation, duplicate prevention, unplanned exclusion and audited corrections |
| D05 | Separate morning/evening/note/review/retrospective/reset fields, correction reasons, encrypted unresolved aliases and transactional cross-tab natural-key uniqueness |
| D06 | Independent 12-week expected scores, zero-commitment week, unchanged 85% calculations, local today/slots, exact outcome progress and seven-pair energy threshold |
| D07 | Complete offline preparation survives an actual browser-process restart; real upload/reconciliation/alias acknowledgements remain B.3/B.4 |
| D08 | Archive read-only behaviour; fresh copy manifest/definitions, retry stability and no inherited activity/outcome/review/completion data |
| D09 | 60 shared input cases, Unicode/decimal/date/zone/type allowlists, canonical encoding, byte-level UUIDs and 14 shared PostgreSQL/browser lifecycle steps |
| D10 | Past-week confirmation needs explicit late reason; supplementary intent preserves original UUID/digest; client time untrusted and no server receipt invented |

Additional real-browser groups cover multi-record transaction rollback, injected quota failure,
consumed nonces after failure, stale command rejection on lock, cooperating tab revision conflicts,
private-value/domain-ID leakage inspection and UTF-8 intent bounds. The full synthetic scenario
disables browser networking after loading/unlocking. It deliberately reloads test assets before
disabling networking after process restart: this proves data persistence and independent operations,
**not** cold offline application launch or service-worker caching.

All V-series B.1 tests are rerun. The real Chromium CDP quota test remains Chromium-only; Firefox/
WebKit injected errors are not presented as genuine storage pressure. Physical Android/iOS devices,
OS/browser baseline confirmation, installed-PWA modes, large-history latency/memory, suspension,
eviction, Google/password-manager/file-save interactions and final backup restore remain open gates.
No feature-screen, visual screenshot or phone-viewport implementation is part of B.2.

Final B.2 evidence: 209 Python/PostgreSQL, 121 TypeScript, 21 full-run browser domain scenarios
plus 3 focused hash/lock race checks, and 73 B.1 browser regression scenarios passed. The later
archived-habit lifecycle focused rerun passed in all three engines and is not counted twice.
Two Chromium-specific quota cases remain explicitly not applicable on Firefox/WebKit. Foundation
integrity, lint/format, Expo build/compatibility, dependency audits and staged/history scans pass.

## Phase 03B.3 test mapping, 3 December 2026

The B.3 report gives final complete-run commands/counts and failures corrected. Tests use actual
PostgreSQL 18.7, independent database connections for controlled commit-order barriers, and actual
Chromium/Firefox/WebKit IndexedDB/Web Crypto. Browser transport connects to Python FastAPI and
PostgreSQL. Synthetic Google certificates replace only public-certificate retrieval. Test fixture
setup can use the direct HTTP API; that is distinct from browser upload/pull and local persistence.

| Plan case | Executable B.3 evidence |
| --- | --- |
| S01 | test_sync enrolment secret/session/Origin/CSRF; test_sync_security recent authentication, restored provenance; test_sync_edges owner/device boundaries |
| S02 | Snapshot cut precedes later direct write; device-bound page tokens; real-browser corrupt multi-page snapshot fails without activation; retry activates complete data |
| S03 | test_sync_ordering independent connections/barriers, both commit and rollback; pending writer cannot overtake owner lock; uncommitted counter invisible |
| S04 | Failure after dispatch, publication or receipt rolls back domain/audit/feed/watermark; publication hook rejects unreported ORM writes; immutable runtime permissions |
| S05 | Original terminal receipts replay exactly; changed body under same UUID rejected; restored transport uses authorised original receipt; D07 activity score unchanged |
| S06 | Real server commit/response loss, full browser-process restart and receipt recovery; injected IDB quota ACK rollback; interrupted copied-cycle receipt pages |
| S07 | Multi-page snapshot/group digest/count/ordinal validation and complete activation; large-copy interruption preserves applied cursor; ACK is not a cursor |
| S08 | Missing/rejected parent and cycle handling; local aliases, imported canonical edits, 205 accepted predecessors, 350 encrypted queued intents, 1000-node pure scheduling test |
| S09 | Retained base/local/server conflict, explicit keep-local and keep-server, original receipts and blocked children retained; cross-device journal conflict/alias resolution |
| S10 | Existing Phase 02 domain/PG constraints rerun through shared dispatch; cross-device journal uniqueness; invalid copy identifiers/parts rollback; broader combined cross-device limits remain B.4 |
| S11 | Real upload A paused after acceptance while local B commits; A ACK/pull retains B; B later uploads against exact A receipt revision |
| S12 | Actual server session expiry/resumption and revocation; browser injected 401 and actual revocation retain local access; locking after server acceptance prevents stale local ACK |
| S13 | 16 KiB request, schema/dependency bounds, rate accounting before any batch commit; exact 8 MiB PostgreSQL group and one-byte-over rollback; real browser Retry-After/no immediate retry |
| S14 | Injected network response loss and HTTP 429/401, actual 503 rollback, immutable rejected receipts, schema mismatch refusal; encrypted retry/recovery state |
| S15 | Two actual browser tabs elect one Web Locks leader and hand off; simultaneous PostgreSQL writers use database locks; isolated 350-intent encrypted queue preserves digests |
| S16 | Existing archive restrictions plus stale-epoch resnapshot response; local inactive staging retains prior data. Combined epoch replacement with long pending subtrees remains B.4 |
| S17 | Explicit adoption on another enrolled device, including formerly unbound intents; original receipts survive source-device revocation. Final encrypted backup packaging/restore UI remains Phase 06 |
| S18 | Populated 0003->0004->0003->0004 migration preserves Phase 02 revisions/records; schema metadata/index/FK checks and runtime-role permissions |
| D07 | Actual network-disabled local creation, definition dependencies, confirmation, activity/correction and reflection; real re-enrolment/adoption/reconnection with canonical aliases and unchanged 1/7 score |

Quota hooks and injected HTTP faults are fault-injection tests over real persistence/transport, not
claims of physical storage pressure or real Google account expiry. PostgreSQL session-expiry tests
are separate. Pure Vitest transport/scheduler tests use stubs and make no browser-persistence claim.
The 350-intent browser queue is an isolated synthetic lower-layer fixture, not 350 complete domain
commands uploaded; the 205-command predecessor chain is actual server execution. Record these
distinctions when citing coverage.

### Combined and release requirements at the B.3 checkpoint

- Combine the full 12-week B.2 scenario with multi-device sync, all daily/reflection/outcome kinds,
  competing sixth goals/active cycles, different confirmed plans, archived parents and descendants.
  B.3 separately verifies the existing domain regressions and targeted real D07 path.
- Expand long-running reconnect/crash/election/reauthentication interleavings, retry budgets over
  multiple clock windows, explicit per-child supersession and resnapshot with unresolved subtrees.
- Profile actual maximum 8 MiB client groups and 64 MiB snapshots, retained staging growth, peak
  browser memory and long-history command cost. The exact 8 MiB server boundary is tested; it does
  not prove acceptable phone memory/latency or maximum-size browser performance.
- Physically test Android Chrome/iOS Safari, low-memory suspension, persistent storage/eviction,
  genuine Firefox/WebKit quota pressure, password-manager/Google/recovery-kit interactions and the
  owner-confirmed minimum phones. Desktop WebKit is not proof of iOS Safari compatibility.
- Phase 06 owns packaged encrypted backup/restore, credential exclusion, offline cold launch,
  service-worker caching/updates and installation. Production TLS/Google/deployment security,
  database and backup encryption, retention/access and spend controls remain release gates.

All V-series vault and D-series local domain regression suites must be rerun after final source
corrections. Original 54 views/assets/hash manifests and all approved visual constraints remain
protected. No screenshot or phone-viewport UI implementation is claimed by this logic-only phase.

### Evidence reconciled 10 December 2026

The final 4 December run completed: 254 PostgreSQL/Python tests, 125 TypeScript tests, 73 vault,
24 offline-domain and 45 sync browser scenarios passed. The 45 scenarios execute inside three
pytest cases, not 45 additional pytest tests. Machine-readable summaries and unchanged source hashes
are in `docs/verification/PHASE_03B3_RESULTS.json`. Fresh foundation checks: 12 passed. The owner resolved
the archived-habit discrepancy on 10 December: retain the Phase 02/B.3 entirely read-only rule. No
application source changed. Supplement the unchanged full suites with a focused PostgreSQL regression
covering direct/sync rejection, durable replay and preserved records, history, scores and watermark.

## Phase 03B.4 desktop acceptance, 15 December 2026

All three desktop engines passed the integrated cases below against FastAPI,
PostgreSQL, encrypted IndexedDB and Web Crypto. See the
[acceptance matrix and commands](PHASE_03B4_REPORT.md) and
[versioned evidence](verification/PHASE_03B4_RESULTS.json).

- `test_sync_acceptance.py` runs `acceptance.mjs` for D07, the 12-week cycle,
  competing plans, score parity, archive and definition-only copy.
- `conflicts.mjs` and `recovery.mjs` cover S09/S10/S12/S16 including contested
  limits, blocked children, supersession, expiry, revocation and epoch replacement
  with 110 pending commands. Chromium `credit.mjs` combines receipt throttling
  and repeated activity replay across two process restarts.
- `test_sync_limits.py`, existing server group tests and `limits.mjs` verify exact
  and over-limit 8 MiB groups and 64 MiB snapshots, atomic fault handling,
  retained history and bounded staging. The vault suite rejects corruption in a
  later batch before the transaction planner runs.
- `test_sync_browser.py` rechecks interrupted ACK, bootstrap and copy, queued
  intent preservation and leader handoff. Its 45 scenarios and the 55 combined
  scenarios are embedded in 16 of 269 distinct pytest cases. Separately,
  127 TypeScript tests, 76 vault and 24 offline-domain scenarios passed.

Owner review is next. Physical phones, installed PWA and deployment checks
remain at the gates listed above.
