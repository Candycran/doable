# Phase 02 completion report

Prepared 28 November 2026 for owner review. Phase 02 implementation and its required
automated checks are complete. This is not a production release or an offline-readiness claim.
Phase 03 has not begun and requires explicit approval.

## Checkpoint review and scope

Approved Phase 01 commit `313b5ae` was verified, merged into main and pushed before Phase 02.
GitHub confirmed public visibility, as expressly authorised; local and remote main hashes
matched. The owner subsequently committed and pushed unfinished Phase 02 as `39d1493` on
`phase-02-execution-engine`. This continuation began with that clean checkpoint, reviewed the
original Phase 02 request and existing code, and ran its complete 120-test PostgreSQL suite
successfully. It did not restart Phase 02 or replace the architecture.

The checkpoint already contained ten domain tables, migration 0002, protected routes, Python
and TypeScript calculations, 42 shared fixtures and 14 integration tests. Outstanding work
identified during review: habit date bounds and individual archiving, stricter database
cross-record checks, stable retries after a local-day change, decimal-string previews,
dedicated journal reads, additional regression evidence and the required documentation.
These are now implemented. Migration 0002 is preserved; follow-up migration 0003 upgrades it.

All continuation changes remain on the dedicated Phase 02 branch for review. No Phase 02
merge into main or further push was performed during this continuation. No production
hosting, paid service, live Google configuration, vault, sync transport or feature UI was added.

## Delivered functionality

| Requirement | Implementation and evidence |
| --- | --- |
| Vision integration | Immutable vision-content snapshot on cycle creation; later vision edits preserve the original context |
| Cycle lifecycle | Draft → active → review → archive; exactly 84 inclusive calendar days; explicit early-end reason; no reset-week score extension |
| One active cycle | PostgreSQL partial unique index plus concurrent HTTP start test: one accepted, one conflict |
| Five active goals | Parent-cycle transaction lock, service validation and database trigger; HTTP and direct concurrent DB tests |
| Theme and measurements | Five approved identities and palette markers; measurable baseline/target/unit/date/motivation; separate outcome history |
| Habits | Binary/count/duration/quantity, daily/ISO weekday/quota schedules, optional date bounds, prospective immutable versions, pause/resume and archive |
| Commitments | Stable UUIDs and canonical recurrence keys; confirmation snapshots; explicit additive future revisions; immutable originals |
| Logs and scoring | One current log per occurrence, UUID replay protection, exact decimal threshold comparisons, audited corrections; missed/partial/skipped retained |
| Daily reflection | Separate morning/evening typed contracts, one of each per owner/local date; notes, edits, reasons and history; no execution credit |
| Reviews | Unique weekly review and cycle retrospective records, including optional reset reflection; read/write/history routes |
| Archive and copy | Read-only archive preserves definitions, logs, outcomes, reviews and score counts; selected-habit copying creates fresh definitions only |
| Insights | Confirmed weekly, habit and weekday execution, scheduled-occurrence streaks, outcome progress, elapsed cycle time and guarded descriptive energy groups |
| Independent calculation preparation | Pure Python authority plus pure TypeScript calendar/recurrence/completion/scoring functions; 46 common synthetic fixtures |

An actual PostgreSQL scenario traverses all twelve weeks, with successful weeks, entirely
missed weeks, partial/skipped actions, duplicate submissions, revised quotas, a paused empty
week, unplanned extras, morning check-ins, twelve weekly reviews, a goal outcome, final
retrospective and archive. The exact final aggregate is **12/30 = 40%**; reset reflection and
unplanned activity do not alter it. The empty week is Not scored. Original records survive archive.

## Data and API structure

Migration 0002 adds `cycles`, `goals`, `outcomes`, `habits`, `schedules`, `weekly_plans`,
`occurrences`, `activities`, `journals` and `domain_audit`. These extend the six Phase 01 tables.
Journals store distinct rows for morning, evening, note, weekly review and retrospective;
separate Pydantic payloads, kind/shape checks and unique indexes enforce their different contracts.
Audit rows contain complete prior/current revision snapshots and reasons and cannot be changed.

Migration 0003 adds habit archival timestamps and schedule date bounds, corrects the nullable
review-week constraint, and strengthens date, weekday, integral-count, allocation, relationship
and lifecycle checks. Composite foreign keys enforce ownership and cycle relationships. DB
triggers prohibit erasing/rebinding historical records and modifying archived cycles. The runtime
role still cannot create/drop schema. Both migrations are explicit; startup does not call create_all.

The API covers cycle lifecycle/copy/archive; goal and outcome creation/correction; habits,
schedules and archive; week proposal/confirmation/revision; planned/unplanned activity and
correction; both check-ins; notes; reviews; retrospective; paginated records/history; Today;
scores and insights. Exact paths, payload rules, ETags, limits and status codes are in
[PHASE_02_BACKEND.md](PHASE_02_BACKEND.md). Existing Phase 01 routes remain supported.

Resulting additions and extensions:

```text
backend/app/
  calculations.py           pure calendar, recurrence and score authority
  domain_models.py          owned execution entities and constraints
  domain_schemas.py         bounded, allowlisted request contracts
  domain_service.py         transaction services, audits, calculations and insights
  domain_api.py             owner-protected execution routes
backend/migrations/versions/
  0002_execution_engine.py   preserved checkpoint migration
  0003_execution_integrity.py
backend/tests/
  test_calculations.py
  test_execution.py
  test_execution_integrity.py
  test_migrations.py        extended upgrade/downgrade and preservation evidence
frontend/src/domain/calculations.ts
frontend/tests/domain.test.ts
shared/fixtures/execution.json
scripts/
  run_postgres_tests.py      disposable PostgreSQL runner, extended table grants
  check_typescript_format.mjs
  check_history.py
docs/
  PHASE_02_BACKEND.md
  PHASE_02_REPORT.md
```

Existing configuration, environment examples, safeguards, approved assets and dependency
versions remain in place. The test plan, decision register, setup guide and fixture notes are updated.

## Rules and parity evidence

Execution uses `100 × completed / confirmed`, with a default target of 85. It aggregates
counts across weeks: 1/1 plus 1/9 is 2/10 = 20%, not the mean of weekly percentages. 34/40
is 85%. 1/3 remains unrounded until presentation. Zero denominator produces null percentage
and Not scored. Outcome progress, check-in participation and elapsed time are separate metrics.

Confirmed occurrences retain target/type/date/identity snapshots. Quota commitments are
numbered weekly slots with no forced day; a single activity UUID can occupy only one slot.
Excess quantity never spills into another slot. A partial date-window week retains the explicitly
selected quota, without implicit prorating. Actual dates must fall inside its valid range.
Versions apply at future cycle-week boundaries and cannot rewrite confirmed weeks. A plan
revision can add future one-offs with a reason, but cannot remove originals from the denominator.

The 46 shared fixtures cover leap days, year/month boundaries, both London DST transitions,
east/west timezone date boundaries, all recurrence kinds, date windows, pause/resume,
schedule versions, quota identities, binary/count/duration/quantity thresholds, six-place
decimal precision, duplicate events/occurrences, correction precedence, skipped/missed/partial/
unplanned states, 85%, unrounded thirds, aggregate scores and Not scored. Both languages
assert the same independently specified expected JSON. Each also rejects week 13.
Python uses Decimal; TypeScript compares six-place measurements using BigInt. Neither
requires storage, network access or a backend process to perform these pure calculations.

## Verification performed

Commands were run from the project root unless `frontend/` is specified. Final PostgreSQL
execution used the existing local portable PostgreSQL **18.7**, bound only to loopback,
with generated disposable SCRAM credentials and a restricted runtime role. It stopped cleanly.

| Command | Observed result |
| --- | --- |
| `uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin` | **133 passed**, zero failures/skips; final run 54.32 seconds |
| `uv run --project backend --frozen ruff check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts` | All checks passed |
| `uv run --project backend --frozen ruff format --check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts` | Formatting passed |
| `uv lock --project backend --check` | Frozen 66-package resolution valid |
| `uv run --project backend --frozen pip-audit --progress-spinner off` | No known vulnerabilities |
| `npm --prefix frontend run typecheck` | TypeScript passed |
| `npm --prefix frontend test` | **49 passed**: 46 golden cases, reset-week rejection and two original foundation tests |
| `node scripts/check_typescript_format.mjs` | Both domain TypeScript files conform to the locked TypeScript formatter |
| `npm run check:expo` in frontend | Dependencies up to date |
| `npm run doctor` in frontend | **20/20 checks passed** |
| `npm run build:web` in frontend | Expo static web export succeeded; output remains ignored |
| `npm audit --audit-level=low` in frontend | Zero vulnerabilities |
| `python scripts/check_repository.py` | 226 candidate files and ignore/template protections checked; zero findings |
| `python scripts/check_history.py` | 237 reachable historical file blobs scanned; zero findings |
| `git diff --check` | No whitespace errors |

The 133 Python tests include all **63** previously passing Phase 00/01 tests, **47** pure
calculation tests, **22** execution integration tests and one additional checkpoint-migration
preservation test. Migrations were exercised base → head → base → head and specifically
0002 → 0003 → 0002 → 0003 with synthetic existing cycle/goal/habit/schedule records.
Schema comparison passes. Tests cover direct constraints, concurrency, owner isolation,
unauthenticated access to every domain route, PUT CSRF, rollback, historical correction,
date bounds, archived commitments, duplicate journals, precise previews and delayed retries.

Approved-file and font hashes pass within the foundation suite. Comparison against Phase 01
shows no changes to protected design, mascot/icon/font assets, approved originals or their
integrity manifest. The original reference hashes were not regenerated. Hook configuration
remains `.githooks`; empty example environments and ignored local database/test paths remain.
The scanner detects known patterns rather than proving the absence of every conceivable
secret; source/fixture review found only synthetic data and no populated configurations.

## Failures found and corrected

- Before the interrupted checkpoint, strict integer validation rejected week numbers supplied
  in URL paths. This caused six integration failures. The bounded path type was corrected;
  the clean checkpoint rerun passed all 120 then-existing tests.
- Review found a SQL CHECK null-semantics gap for review records without a week. Migration
  0003 now explicitly requires non-null review weeks; direct PostgreSQL tests reject invalid rows.
- Week previews used FastAPI's default Decimal conversion, potentially losing measurement
  precision. Preview serialization now uses decimal strings and has a large-value regression test.
- Identical activity replays after midnight could unnecessarily require a new backdate reason.
  Existing-content comparison now precedes calendar validation; changes still conflict and
  genuine corrections still require reasons and revisions.
- New cross-module test fixture imports initially produced Ruff shadowing warnings. Shared
  domain fixtures now live in conftest.py. Lint and formatting issues were corrected, not suppressed.
- Habit date ranges/archive and journal read contracts were missing from the checkpoint and
  completed with tests. No failing PostgreSQL check was replaced with a mock or deselected.

## Security and remaining approval gates

Phase 01 server-side Google signature/audience/issuer/expiry/nonce verification, explicit
owner allowlist, hashed opaque sessions, rotation/revocation, HTTPS/origin restrictions,
security headers, request bounds and rate limits remain. The only HTTP-method extension is
PUT for journals: it is included in both CORS and the existing CSRF/mutation-limit enforcement.
Integrity conflicts are sanitised within the domain dependency; Phase 01 error behaviour remains.
No personal activity data or credentials are embedded in fixtures, reports or application code.

No Phase 02 requirement is intentionally deferred. The following implementation boundaries
and later gates remain explicit:

- Schedule revisions are at cycle-week granularity; arbitrary daily revision boundaries and
  cancellation of already confirmed commitments are not offered. Date windows are supported.
- Copy uses the latest selected habit definition, not prior outcomes or completion history.
  Draft dates are immutable in this contract; replace a draft rather than shifting its records.
- The direct API rejects stale revisions and duplicate identities; it does not yet implement
  queued operation acknowledgements, sync cursors, device reconciliation or conflict UI.
- Descriptive energy associations require seven paired dates. They are not causal analysis.
  No live-data, physical-device performance or installed-phone tests were claimed.
- The frontend remains the approved blank build foundation plus pure calculation modules.
  There are no changed screens to compare; mobile visual evidence belongs to the UI phases.
- Actual offline storage/unlock/data-operation tests belong to Phase 03. Vault KDF, key wrapping,
  encryption/recovery and rejected-edit handling must be reviewed before that implementation.
- Offline launch, service-worker caching, installation and update testing remain Phase 06.
  Production Google credentials, hosting, backups/retention, deployment TLS/proxy and target
  phone/browser choices remain their existing approval gates. No paid resources were provisioned.

The execution schema, immutable commitment contract, UUID/revision history and pure calculation
parity are ready to support Phase 03 after owner approval and its security decisions. Work stops
at this Phase 02 review gate.
