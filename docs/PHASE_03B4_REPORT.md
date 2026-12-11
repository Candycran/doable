# Phase 03B.4: Combined integration and acceptance

In progress, 11 December 2026. Owner approved B.3 `def9621` and authorised B.4 only.
Branch: `phase-03-offline-sync`; main remains `797b72a`. No merge, deployment,
feature screens, new dependencies or Phase 06 functionality.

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
