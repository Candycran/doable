# Phase 03B.4: Combined integration and acceptance

## Continuation at checkpoint 6, 15 December

After 45f8eae the server reuses the bounded, validated canonical event bytes
for the sorted SHA-256 digest and exact array length. This removes repeated
full-payload encoding. It retains all event checks, delimiters, streaming cleanup,
limits and the existing owner lock and DB transaction.

The 43 sync PostgreSQL tests passed in 188.60 s. WebKit's previously failing
maximum case passed in 1,059.64 s with its original 2,400 s bound. The Chromium
and Firefox workload scenario files also completed. Ruff and format passed on
both changed server modules. No change to clients, tests, dependencies or timeouts.

Next action is to collect single-pass-browsers, single-pass-cycle-webkit and
single-pass-cycle results in tmp/phase03b4. Every browser suite uses bootstrap.
The final selection replaces the previous 43 sync server and 16 browser pytest
results and retains only the 210 unaffected non-sync cases. Run the ignored
tmp/phase03b4/collect.py after the remaining processes exit successfully.
It validates all source digests, counts and logs before writing the final report
and evidence. Update the plan, decisions and scans before final commit.

## Continuation at checkpoint 5, 15 December

Implementation 5d6fdb0 has 268 of 269 distinct pytest cases verified. Reuse 253
non-browser cases from final-postgres, 3 conflicts from finish-recovery-conflicts,
2 bounded-webkit, 5 bounded-cycle-recovery, 4 bounded-sync-limits, 1 isolated-reconnection.
The 12-week cycle, chain recovery, concurrent edits, credit replay, and all 45 existing
embedded sync scenarios passed. Chromium reconnection passed in 102.69 s in isolation
after a psycopg cleanup warning invalidated its earlier pytest run. All 24 offline
and 76 vault cases passed, along with the frontend checks listed below. Foundation
recheck passed 12/12 and history had zero findings across 418 reachable blobs.

Outstanding case is WebKit maximum workload. Two real bootstrap requests failed
with WebKit Load failed at limits.mjs:52, one under concurrent load and one isolated.
A separate isolated run activated 64 MiB in 20.13 s (219.027 s including download
and query) and reconciled 8 MiB in 67.913 s before interruption. No complete pass
claimed. Next action is to address repeated server-side snapshot encoding, then
verify affected paths and finalise the report, plan and decisions. Preserve ignored
tmp/phase03b4 logs including interrupted-isolated-webkit.json, final-isolated-webkit.log,
isolated-reconnection.log and the draft report and collector. Do not restart completed suites.

## Continuation at checkpoint 4, 14 December

Checkpoint 2733d40 preserved the previous results. WebKit's twelve-week workload
had exceeded the 40-minute case limit. An isolated 128-packet measurement found
that queueing 32 opens to the serial worker took 78 ms versus 1,950–1,962 ms
waiting after each one. The vault now queues at most 32 packets or 512 KiB of
ciphertext while retaining all authentication, ordering and locking checks.

The earlier WebKit cycle and recovery drivers were deliberately stopped once this
change replaced their runtime. Their nonzero exits are recorded in finish-cycle.log
and finish-recovery-conflicts.log. The latter runner continued with three passing
conflict cases using the new runtime. Only completed cases matching the new source
digest beginning `5686954c` count as final browser evidence. All 76 vault cases,
including rejection of a damaged packet in the second batch, passed. Typecheck,
127 unit tests, formatting and web export passed. No Python or dependency change.

Next action is to collect `tmp/phase03b4/bounded-*.log` and matching JSON files,
then finalise the matrix, sanitised results and scans. Retain 253 unaffected cases
from final-postgres.log and replace the three browser tests with the rerun.
The following runner selections supersede earlier pending lists.

| Log | Selection |
| --- | --- |
| bounded-webkit | `--timeout 4900 -- -q --tb=short -k 'combined_acceptance and (acceptance-webkit or recovery-webkit)'` |
| bounded-cycle-recovery | `--timeout 3600 -- -q --tb=short -k 'activity_receipt_restarts or (combined_acceptance and not webkit and not limits and not conflicts)'` |
| bounded-sync-limits | `--timeout 5400 -- -q --tb=short -k 'real_browser_reconnection or (combined_acceptance and limits)'` |
| bounded-browsers | `npm --prefix frontend run test:vault` and `npm --prefix frontend run test:offline` |

## Continuation at checkpoint 3, 14 December

The 256-case PostgreSQL run passed in 1,662.36 s, including 45 sync scenarios,
archived-habit rejection and both server boundaries. All 24 offline-domain scenarios
passed. All three limits cases passed in 2,028.12 s with 21 embedded checks. Both
one-byte overflows failed safely. Chromium/Firefox completed the twelve-week cycle
and Chromium completed recovery before the combined runner stopped. Per-case JSON
is available for these three cases. No aggregate pass is claimed for that runner.
WebKit stopped at week 12 at the case timeout. Firefox recovery stopped after
resnapshot. No conflict case from the interrupted run is counted.

One focused Chromium case passed in 12.16 s. After a lost activity response, two
browser restarts, two throttled receipt windows and three replays, both devices
and Python reported exactly one completion out of one. Receipt and activity ID
were unchanged. No application source changed in this checkpoint.

Next action is to inspect the two focused runs in ignored `tmp/phase03b4/` and
their per-engine JSON. Use the PostgreSQL command below with these suffixes.

| Log | Suffix after the PostgreSQL bin path |
| --- | --- |
| finish-cycle.log | `--timeout 2550 -- -q --tb=short -k 'combined_acceptance and acceptance-webkit'` |
| finish-recovery-conflicts.log | `--timeout 4200 -- -q --tb=short -k 'combined_acceptance and (conflicts or (recovery and not chromium))'` |
| finish-credit.log | `--timeout 360 -- -q --tb=short -k 'activity_receipt_restarts'` |

Only rerun incomplete or failed cases. The current evidence JSON records the pending
case names. The earlier diagnostic snapshot is preserved at Git checkpoint 64b7a81.

In progress, resumed 14 December 2026. Owner approved B.3 `def9621` and authorised B.4 only.
Branch: `phase-03-offline-sync`; main remains `797b72a`. No merge, deployment,
feature screens or Phase 06 functionality. Existing framework dependencies receive only
the compatibility updates documented below; no new direct dependency is added.

## Incremental checkpoint 1

Started at `def9621` with existing uncommitted B.4 tests and projection/snapshot fixes.
Preserved and reviewed them rather than overwriting them. Live remote hashes matched
the approved development and main checkpoints. The sandbox network/cache/process
restrictions required authorised elevated execution of the existing local harness.

Changes under acceptance:

- Project only the selected confirmed week's occurrence membership; retain rejected
  packets without unioning competing denominators. Explicitly superseded, unaccepted
  definitions remain encrypted but leave the active projection.
- Reconcile/register an original locally blocked child before sending explicit
  supersession. Original UUID, digest, dependencies and server validation remain intact.
- Count canonical snapshot delimiters exactly and close streamed query results on overflow.
- Enforce cumulative encrypted staging size before writing another page, retaining the
  complete activation validation and previous records/cursor.
- A 386-second baseline limits process had not completed the 64 MiB snapshot when
  stopped; its disposable runner retains cleanup responsibility. Repeated full shadow
  decryption per page is the observed algorithmic bottleneck. A narrow encrypted stage
  ledger plus optional opaque-address vault reads now avoids that repeated work. These
  reads retain authenticated decryption, writer lock, epoch/header fences and commit
  validation; old random-address stages are discovered once. This improvement still
  requires the focused limits and full vault regressions before acceptance.
- Extend the existing isolated FastAPI/PostgreSQL/browser harness with twelve-week,
  recovery, concurrency and exact-limit workloads. Synthetic fixture controls exist only
  in test code. No authentication bypass is added to the application.

Executed at this checkpoint:

| Command | Result |
| --- | --- |
| `uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin -- -q --tb=short -k 'combined_acceptance and recovery and chromium'` | 1 passed, 264 deselected, 254.83 s; six embedded browser scenarios, not six extra pytest tests |
| `npm --prefix frontend test` | 127 passed in 5 files; initial sandbox worker-spawn failure rerun with authorised process access |
| `npm --prefix frontend run typecheck` | Passed |
| `uv run --project backend --frozen pytest tests/foundation -q` | 12 passed, 0.87 s |
| `uv run --project backend --frozen ruff check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts` | Passed |
| `node scripts/check_typescript_format.mjs --write` | 22 files, zero differences |
| `node --check frontend/tests/sync/{acceptance,recovery,limits,conflicts}.mjs` (each file separately) | Passed |

Recovery coverage: conflicting parent/blocked child and independent branch; explicit
child supersession; archived parent retaining a rejected child correction; 110 real
pending domain commands through session expiry/reauthentication/epoch resnapshot;
repeated lost post-commit responses and process restart; revocation with explicit
fresh-device adoption retaining the recovered revision conflict. Resnapshot measured
1,130 ms in this Chromium run. This run preceded the cumulative staging guard; final
regression against final sources is still required.

Failures corrected: child supersession originally received `ORIGINAL_REQUIRED` because
the locally blocked original had never reached the server; the coordinator now registers
it after receipt reconciliation. A subsequent harness failure omitted the required ID
in a goal-edit payload; corrected the synthetic input without changing validation.
The initial working tree contained an earlier Chromium twelve-week pass and recovery
failure without a matching source manifest; treat those as diagnostic evidence only.

## Pending work and evidence

- Three-engine combined twelve-week acceptance and concurrency/recovery runs.
- Complete exact 8 MiB/64 MiB client/server boundaries, rejected overflows, retained-history
  and storage-failure measurements. First current Chromium 1 MiB snapshot: 3,888 ms
  overall, 346.9 ms activation, five pages, maximum response 250,263 bytes. Concurrent
  local test processes were running; this is an observation, not a controlled benchmark.
- Investigate maximum-size/WebKit results before choosing a narrow performance correction.
- Final Python/PostgreSQL, TypeScript, vault/domain/sync regressions and source hashes;
  dependency, build, formatting, repository/history and protected-reference checks.
- Final acceptance matrix, limitations, staged review, commit/push and matching hashes.

Incremental repository scans: 298 candidate files and 383 reachable historical blobs,
zero findings; `git diff --check` passed. Subsequent staged additions must be rescanned.

No completion claim. Physical Android/iOS, minimum hardware, genuine mobile storage
pressure/eviction, production TLS/Google, deployment DB/backup encryption and retention,
feature-screen screenshots, and Phase 06 cold offline launch/install/backup packaging
remain at their approved gates. Desktop engines are not physical-device evidence.
Archived habits remain wholly read-only, including title/note corrections in editable cycles.

## Resumption and diagnostic evidence, 14 December

Incremental checkpoint `e13f1c51b468ece41c41b4c4b2b0dd3251ee915a` was pushed and its
remote hash verified. Main remains `797b72a5c389ddf6bbfb9676897d28599d513657`.
Automatic approval review reached a usage limit on 11 December before the intended
final-regression command group executed. The owner resumed on 14 December; preserve
the completed diagnostic files under ignored `tmp/phase03b4/diagnostic-2026-12-11/`.

Additional completed diagnostic runs (not final-source regression claims):

- Concurrent fifth-goal proposals and independent cycle starts: 3 pytest cases passed,
  six embedded scenarios, 172.57 s, across Chromium/Firefox/WebKit.
- Twelve-week runs: Chromium/Firefox passed. WebKit correctly locked the second device
  while it was idle during the first device's six-week workload. The harness now explicitly
  passphrase-unlocks returning devices through the real vault. Production lock policy is
  unchanged; expectations are not weakened to accept a locked or incomplete sync.
- Exact 64 MiB PostgreSQL snapshot and one-byte overflow test passed. The combined
  baseline limits invocation recorded one intentionally stopped browser failure plus that
  one server pass in 523.20 s; do not report the invocation as wholly passing.
- Improved Chromium limits run passed in 573.55 s. Its 64 MiB download contained 8,058
  visions across 269 pages, maximum response 253,256 bytes. Total measured snapshot/query
  duration 253,357 ms; activation 39,900.1 ms; retained encrypted storage 140,029,915 bytes.
  An 8 MiB group over retained snapshots took 66,641 ms. Sampled browser process-tree
  working-set high-water mark was 869,052,416 bytes across 57 ten-second samples.
  RSS includes shared pages and sampling can miss peaks; it is not exclusive physical
  memory or a phone measurement. Concurrent local tests were active.
- Final limits harness additionally checks concurrent/replayed pages, descriptor changes,
  overlapping pages, atomic page/ledger quota rollback and legacy random-address packets.
  The maximum activation fault now targets the applied-state record specifically and
  reuses the complete staged snapshot, avoiding repeated identical server materialisation.

The 11 December Expo checker required Expo 58.1.2, Router 58.0.35, React Native 0.88.2
and Screens 4.31.0. Its 14 December compatibility list requires Expo 58.1.3 and Router
58.1.0. Exact peers were checked before pinning these existing packages. The first install
added two/removed one/changed 73 transitive packages; the second changed ten, with 574
audited packages and zero reported vulnerabilities. Dexie/hash-wasm and Python pins are
unchanged. The esbuild postinstall approval warning was recorded; no policy bypass was
used and the existing installed compiler successfully built the worker/application.

Final suites launched on 14 December, still awaiting complete results at this entry:

```text
uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin --timeout 3600 -- -q --tb=short -k 'not combined_acceptance'
uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin --timeout 5400 -- -q --tb=short -k 'combined_acceptance and not limits'
uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin --timeout 5400 -- -q --tb=short -k 'combined_acceptance and limits'
```

Logs: `tmp/phase03b4/final-{postgres,combined,limits}.log`. Browser JSON files include
source/dependency digests. Per-case browser timeout remains 2,400 s. Vault/offline suites,
unit/type/build, current dependency/compatibility checks and repository checks run
separately. Before accepting cases begun during the framework-only refresh, compare
the pre-refresh source and compiled client/worker hashes in
`tmp/phase03b4/pre-framework-final-hashes.json` with final files. Reuse is permitted only
for identical runtime bytes and unchanged backend/Python dependencies; the framework
application build/type checks are rerun after the final pins.

Precise next action: inspect these final logs and per-engine JSON results, diagnose only
failing cases, finish the acceptance/performance matrix and machine-readable evidence,
then run staged/history/protected-reference checks and the authorised final commit/push.
No B.4 completion or clean-tree claim is made by this progress entry.

### Incremental checkpoint 2 evidence

On 14 December, final-source Chromium twelve-week acceptance passed its three embedded
scenarios. Final vault regression passed 73 scenarios (25 Chromium, 24 Firefox, 24
WebKit); two genuine CDP quota checks remain explicitly not applicable outside Chromium.
Injected storage faults pass in all engines. Final frontend unit tests: 127/127 in five
files; typecheck passed; Expo web export passed (790 modules, three bundles); Expo
compatibility passed; Expo Doctor 20/20; npm/Python audits report no known vulnerabilities.
Ruff check/format and TypeScript formatting pass. Other final integration/limits/domain
cases remain running, not counted as complete.

After the final Expo update, all 41 recorded source, backend-lock and compiled runtime
hashes remained identical; only the separate frontend lockfile hash changed. Thus the
data-layer browser runtime is unchanged, while final framework checks were executed
again. Machine-readable progress/evidence is `docs/verification/PHASE_03B4_RESULTS.json`.
