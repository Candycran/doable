# Phase 03B.2 — Independent offline domain operations

Prepared 29 November 2026. Scope: local domain services on the approved encrypted vault, stopping
before Phase 03B.3.

## Repository starting point and scope

Before edits, `phase-03-offline-sync` was clean at approved B.1 checkpoint
`7aa1bd8095acbd9480e18fb58dc60b74875a804a`, with approved architecture checkpoint `1b044d3` in its
ancestry. Local tracking refs and `git ls-remote` agreed. Local/remote main remained at approved
Phase 02 checkpoint `797b72a5c389ddf6bbfb9676897d28599d513657`. No Phase 03 merge is authorised.

Read the required product/design/security/acceptance documents, Phase 02 backend rules, approved
Phase 03 architecture/security/protocol/test plan, B.1 report and vault integration contract. Existing
vault implementation was extended; it was not restarted. Python/FastAPI and Expo/React Native/
React Native Web/TypeScript remain the application stack. Node is used only for development/tests.

No product screens, transport, sync endpoints, change feed, device credentials/enrolment, conflict
engine, service worker, installation, final backup interface, hosting or Google configuration added.
All 54 approved reference views, mascot assets, fonts, icons, animations, palette, tagline and
navigation remain unchanged. Approved integrity hashes were not regenerated.

## Implemented functionality

| Area | Local functionality |
| --- | --- |
| Vision | Create/edit/archive; annual direction; revision/audit history; immutable cycle snapshot |
| Cycles | Exact 84 inclusive dates, validated timezone/approved identity/colour, draft/active/review/archive, one active cycle, explicit end/archive reasons |
| Goals/outcomes | At most five active goals, activation/deactivation, exact decimal baseline/target/value, dated measurements and audited corrections |
| Habits | Binary/count/duration/quantity; daily/selected-day/flexible quota; prospective schedule versions, bounds, pause/resume and archive |
| Weekly plans | Canonical proposals, immutable confirmation, additive future one-offs, original/addition ID sets, fixed historical targets/denominators |
| Activities | Planned/unplanned, completed/partial/skipped/missed, quota slots, one allocation per occurrence, immutable IDs and reasoned corrections |
| Reflection | Morning/evening/daily notes, independent scores, natural-key uniqueness and revision histories |
| Reviews | Weekly reviews, final retrospective and optional unscored reset reflection; lifecycle/correction restrictions |
| Archive/copy | Preserved historical records; archived read-only; fresh definition-only manifests, stable retry receipt, no inherited completion/activity/outcome/review data |
| Queries | Today/slots, proposed/confirmed weeks, weighted weekly/cycle execution, habit/weekday rates, scheduled streaks, exact outcome progress, elapsed time, descriptive energy associations and archives/history |

No commitments means Not scored; the execution target remains 85%. Energy descriptions require
seven observed paired dates. Missing observations are not filled; associations are not causal.

## Architecture and interfaces

`frontend/src/domain/README.md` specifies the integration contract and command list. `LocalDomain`
accepts discriminated typed commands; `LocalQueries` provides read-only snapshots and derived data.
Domain entities, validation, calendar calculations, lifecycle commands, queries, encryption, immutable
intents, audits and alias/dependency handling are separated into modules.

```text
React Native TSX caller (future authorised UI)
  -> LocalDomain.execute(stable command UUID)
  -> Vault writer lock + authenticated fresh encrypted snapshot
  -> local validation and multi-record change set
  -> immutable intents + aliases + before/after audit + retry receipt
  -> durable nonce reservations -> worker encryption
  -> one IndexedDB commit with header/epoch/revision checks
  -> successful receipt / Saved on device
```

The only vault extension is a bounded snapshot/planner transaction, reusing B.1 encryption, worker,
nonce reservation, key budgets, lock fences and CAS logic. All affected packets commit together.
Limits are 5,000 writes, 8 MiB aggregate plaintext and existing 256 KiB per-packet bound. Reservation
batches are at most 32 and all precede encryption. Failed writes preserve old state and consumed
reservations; lock-invalidated preparation cannot commit. Old rotation generations are retained.

Fresh transient indexes inside the writer lock enforce uniqueness and relationships across cooperating
tabs. No stale cache decides a save. Domain IDs—including predictable recurring UUIDs—are encrypted
behind independently random record packet addresses. No plaintext dates, values, natural keys,
relationships, notes, calculations, private identifiers or token storage is introduced.

Local query results live only in memory. Command/index references clear on lock/completion; future
UI must also discard returned values through `onLock`. This is not guaranteed physical memory erasure.
An unlocked malicious script can still access plaintext: CSP/XSS prevention remains essential.

## Identities, revisions, intents and dependencies

The Phase 02 UUIDv5 namespace and exact recurring-occurrence/weekly-plan names are unchanged.
Four shared fixtures compare textual UUIDs and all sixteen bytes. Vision/journal aliases have local
IDs and encrypted natural keys but no fabricated canonical mapping. Local revisions increment
independently; accepted server revisions remain null. Updates reference predecessor operations;
new records use creation base zero.

Every committed mutation has encrypted operation intent(s), before/after audit, and a command
receipt. Command retry uses the original UUID/digest and returns its committed result. Reusing an
UUID with different input fails. Identical activity/outcome retries do not add credit or audit writes.

Each intent includes protocol/record-schema versions, operation UUID, explicitly unbound provenance,
entity reference/type, operation type, predecessor/base, dependencies, untrusted client timestamp,
applicable calendar date, validated payload/context and canonical SHA-256 digest. No fake device
enrolment, acknowledgement or accepted server revision. All unresolved work is retained.

Example dependency chain: cycle create -> goal create -> habit/schedule create -> weekly confirmation
-> activity -> correction -> review. The vault-wide encrypted causal head conservatively includes
all older dependencies, supplemented by explicit predecessors/parent edges. This may block unrelated
later operations behind a conflict; B.3 must resolve explicitly without dropping children. Missing
dependencies are represented as blocked, not accepted.

Cycle copying persists fresh IDs in an immutable manifest. Up to thirty entries per staging intent
keep uploads bounded; final copy references part IDs and the complete digest. Local persistence is
atomic. B.3 must validate/assemble the manifest and create the server copy atomically, with per-entity
accepted revision results. B.2 does not implement or claim that server behaviour.

Late offline declarations require explicit reasons. A declaration added later is a new supplemental
intent linked to the original UUID and digest, never a mutation under its old UUID. Client times are
untrusted and server receipt times null. There is no acceptance claim or denominator deletion.

## Parity and deterministic encoding

All existing 46 golden calculations and expected results are unchanged. New shared contracts cover
60 request-validation cases, four UUID byte vectors, five canonical encoding/digest vectors and a
14-step lifecycle sequence run through both actual PostgreSQL APIs and actual browser services.
Expected validation/lifecycle results are explicitly authored, not copied from either implementation.

The Python wire helper applies strict input types then actual Pydantic validators. Shared request
metadata and timezone names are checked for drift. Decimal strings allow twelve whole/six fractional
digits, reject exponent/leading-plus/leading-zero forms, and normalise negative zero. Calendar dates,
Unicode code-point bounds, field allowlists, null/absence and required correction reasons are checked.

Canonical encoding uses a safe-integer subset of RFC 8785: UTF-16 sorted keys, valid Unicode retained
without NFC, UTF-8 hashing, explicit null distinct from absence, no floats/undefined/sparse arrays/
unpaired surrogates. The 12 KiB whole-intent limit is an additional UTF-8 bound: valid individual
fields can exceed it collectively; rejection is atomic, with no silent truncation.

Disconnected constraints cannot prove cross-device uniqueness, remote revisions, authoritative
receipt time or owner/device access. Existing direct Python APIs retain their coercions and HTTP
errors; local domain errors are explicit codes (for example REVISION_CONFLICT vs HTTP 409).
Browser Intl must support the selected exact IANA name; tzdata/device differences require testing.
One local ID namespace deliberately rejects cross-kind ID reuse. These are documented boundaries,
not a claim that local checks replace server validation.

## Complete offline scenario

Synthetic cycle: 3 January–26 March 2028, 84 inclusive days. Daily binary habit plus two count-quota
slots; daily habit changes prospectively to Monday/Wednesday/Friday in weeks 3–4; both pause week 5
and resume week 6. One future one-off is added in week 1.

Independently specified denominator: `2*9 + 2*5 + 0 + 7*9 + 1 = 92`. Each nonempty week completes
one dated commitment and one quota slot (22); one audited correction and the extra one-off produce
24 completed commitments. Expected cycle result: **24/92 = 26.08695652173913%**. Partial, skipped,
missed/unrecorded and unplanned activities do not add completion credit. Week 5 is Not scored.

After week 6, the actual persistent browser process is closed and reopened. Expected retained result
is 12/38 with unchanged record/audit/pending counts. After unlock and renewed network blocking,
weeks 7–12 finish. Final outcome 110 from baseline 0/target 100 yields 110% progress. Seven real
synthetic morning observations satisfy the energy minimum. Reviews, final retrospective/reset,
archive and retry-stable definition-only copy complete the scenario. The copy has zero commitments,
no completion credit and no inherited logs/outcomes/reviews.

The test harness loads local scripts/worker before disabling browser networking. It does this again
after process restart. This proves persistence and network-independent data operations, **not** cold
offline application launching. No Python API runs in the browser test harness. Node serves test assets
only. All data is synthetic and disposable under ignored `tmp/` profiles.

## Files and dependencies

```text
backend/app/offline_contracts.py
backend/tests/test_offline_contracts.py
backend/tests/test_offline_lifecycle.py
frontend/src/domain/{entities,validation,contracts,planning,commands,queries}.ts
frontend/src/domain/contracts.test.ts
frontend/src/domain/README.md
frontend/src/vault/vault.ts                  # bounded atomic planner extension
frontend/src/vault/README.md
frontend/tests/offline/scenarios.mjs
frontend/tests/vault/{entry.ts,run.mjs}      # shared actual-browser harness
shared/contracts/{domain-inputs,validation,lifecycle,timezones}.json
scripts/create_contract_fixtures.py
scripts/check_typescript_format.mjs
frontend/package.json                       # test:offline command only
docs/{DECISIONS,SYNC_PROTOCOL,PHASE_03_TEST_PLAN,PHASE_03B2_REPORT}.md
```

No runtime or development dependency was added/upgraded. Locked Dexie, hash-wasm, Expo, TypeScript,
Python and PostgreSQL requirements remain those approved in B.1. No database migration is needed
for the encrypted purpose stores already provisioned; domain record/intent schema is version 1.

## Verification

| Command | Observed result |
| --- | --- |
| `uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin` | **209 passed**, zero skips/failures, PostgreSQL 18.7, 101.82 seconds; includes all prior regressions and actual migration checks |
| Same PostgreSQL command followed by `-- -k shared_lifecycle` | Isolated adapter correction: 1 passed, 208 explicitly deselected; not substituted for the full run above |
| `npm --prefix frontend test` | **121 passed**; existing 46 golden calculations retained |
| `npm --prefix frontend run typecheck` | Passed |
| `npm --prefix frontend run build:web` | Expo web export succeeded; local worker/WASM and licences bundled |
| `npm --prefix frontend run check:expo` | Dependencies compatible/up to date |
| `npm --prefix frontend run doctor` | 20/20 checks passed |
| `npm --prefix frontend audit --audit-level=low` | Zero vulnerabilities |
| `uv lock --project backend --check` | 66 packages, locked resolution valid |
| `uv run --project backend --frozen pip-audit --progress-spinner off` | No known vulnerabilities |
| `uv run --project backend --frozen ruff check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts` | All checks passed |
| `uv run --project backend --frozen ruff format --check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts` | 36 files correctly formatted |
| `node scripts/check_typescript_format.mjs` | 16 TypeScript files, zero differences |
| `node --check frontend/tests/offline/scenarios.mjs` and `node --check frontend/tests/vault/run.mjs` | Passed |
| `git diff --check` | Passed |
| `python scripts/check_repository.py` | 265 candidates, zero findings at pre-stage review |
| `python scripts/check_history.py` | 309 reachable historical blobs, zero findings before B.2 commit |
| `python scripts/check_repository.py --staged` | Exact staged candidate set: 265 candidates, zero findings |
| `uv run --project backend --frozen pytest tests/foundation -q` | 12 passed in 0.48 seconds; protected original/font integrity and empty tracked environment templates |

For browser commands, set the existing installed-engine path first:

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) 'tmp/phase03a/browsers'
```

- `npm --prefix frontend run test:vault`: **73 passed**, zero failures: Chromium 25,
  Firefox 24, WebKit 24. Two Chromium-only CDP quota cases are explicitly not applicable on the other
  engines, not counted as successes. All engines test real IndexedDB transaction-failure injection.
- `npm --prefix frontend run test:offline`: **21 passed**, zero failures, seven domain scenario groups
  in each engine, including the complete 12-week process-restart scenario, precision/multi-batch
  nonce persistence and separate-tab races. The subsequently added hash/lock regression below adds
  three distinct passes, giving **24 B.2 browser checks** and **97 including the 73 B.1 regressions**.
- `$env:VAULT_TEST = 'lock fences commands'; npm --prefix frontend run test:offline`: the additional
  hash/lock race passed in **all three engines**. Clear `VAULT_TEST` for a full run. The standard suite
  now includes this test; focused-run output uses its own subdirectory to preserve full-run evidence.
- `$env:VAULT_TEST = 'lifecycle restrictions'; npm --prefix frontend run test:offline`: the final
  B.2 local lifecycle recheck passed in all three engines. That local test then permitted archived-
  habit description corrections. The earlier claim that Python permitted them was incorrect:
  Phase 02 migration 0003 rejects every archived-habit update. On 10 December 2026 the owner explicitly
  resolved this discrepancy: archived habits are entirely read-only, even in editable cycles.
  B.3's TypeScript rejection and existing Python/PostgreSQL restriction implement that decision;
  no new migration or alteration of commitments, activity history or scores is authorised.
  These three repeat checks are not counted again in the 97 distinct checks above.

Browser engines: Chromium 159.0.8154.6, Firefox 159.0, WebKit 27.2. Desktop engines only; no claim of
physical-phone compatibility. Known antivirus injection requests in Firefox are blocked by the test
network policy; no antivirus setting was changed, and no remote dependency is permitted.

Machine-readable results are ignored local artifacts at `tmp/phase03b1/results.json`,
`tmp/phase03b2/results.json` and `tmp/phase03b2/hash-lock-results.json` (the initial focused evidence).
No browser profiles, local databases, populated environments or test credentials are committed.

## Failed checks and corrections

- Restricted sandbox child-process spawning prevented the first Vitest attempt (`EPERM`). The
  authorised development-tool run executed successfully; no skipped tests counted as passed.
- Initial Python test fixture path was one directory too high; corrected before parity passed.
- Partial vision validation accidentally materialised omitted null defaults; corrected to preserve
  absence and reject only explicitly supplied nulls. Negative-zero normalisation and strict date/
  literal/zone rules avoid divergent client/server wire handling.
- Copy manifest intent dependencies shared a mutable array with later final-copy preparation.
  Real-browser pending-order verification detected the cycle; intents now copy dependencies before
  digesting, and replay/digest tests verify immutable results.
- An early concurrency harness attempted to start a worker after network blocking. Workers are now
  loaded/unlocked first; the real separate-tab command race itself runs offline.
- Final source review found intent hashing preceding the vault epoch capture. Hashing now runs
  inside the guarded transaction; a focused real-browser test pauses hashing, locks, queues unlock
  and verifies that no stale command record or intent commits in any engine.
- Shared lifecycle test setup reused a synthetic ID, expected 412 instead of the existing API's 409,
  and used a wrong weekly-plan adapter URL. Corrected test data/adapter after checking Phase 02
  routes; no production endpoint behaviour changed to make a test pass.
- Formatting checks identified new-file style differences; the locked Python/TypeScript formatters
  corrected them. Protected references were never reformatted.

## Outstanding gates and readiness

Physical Android Chrome/iOS Safari (including installed PWA) testing remains outstanding. Desktop
Chromium/Firefox/WebKit do not establish mobile performance, memory behaviour, background retention,
OS eviction, minimum phone models or password-manager/Google/file-save UX. Full-vault snapshots need
large-history profiling before release. Firefox/WebKit genuine storage-pressure tests remain open;
their injected quota faults are labelled as such. Old-generation cleanup remains explicitly deferred.

B.3/B.4 must implement authorised enrolment/adoption, immutable receipt/revision mappings, bounded
manifest assembly, push/pull transport, transactionally ordered server cursors, authentication expiry,
rejected/conflicting parent-child preservation, explicit audited resolution and real D07 reconnection.
No sync success is claimed here. B.4 remains the combined integration/regression approval gate.

Phase 06 retains cold offline launch, service-worker caching, installation and packaged encrypted
backup/restore of pending work. Production credentials/hosting, database and backup encryption,
retention and recovery policy remain their separate approval gates. Local encryption is not E2EE.

Only Phase 03B.2 is prepared for owner review. Do not start B.3 or merge Phase 03 into main without
explicit approval.

## Checkpoint review

Reviewed 27 staged paths: domain services, the minimum vault transaction extension, synthetic tests/
fixtures, test tooling and documentation. No reference files, credentials, private owner identifiers,
personal activity records, populated environment files, local databases or browser profiles staged.
The protected 46-fixture calculation file and calculation implementation are unchanged. Existing
`.githooks` remains configured. Repository/history/staged scans found no known patterns; they are
not a mathematical guarantee that every possible sensitive value is detectable.

GitHub API confirmation before push: `Candycran/doable`, `visibility: public`, `private: false`, as
previously authorised. Live remote main still `797b72a5c389ddf6bbfb9676897d28599d513657`; development
branch still approved B.1 before this checkpoint. Commit after final checks with the requested message:

`Complete Phase 03B.2: Independent offline domain operations`

Push only `phase-03-offline-sync`, then compare local HEAD, tracking ref and `git ls-remote` and verify
a clean working tree. The resulting commit hash and observed push outcome are supplied in the final
handoff; embedding this commit's own hash in its contents is intentionally avoided. No main merge.
