# Phase 03B.4 combined integration and acceptance

15 December 2026 | Desktop acceptance passed | Awaiting owner review

Approved baseline `def9621`. Checkpoints `e13f1c5`, `64b7a81`, `2733d40`,
`5d6fdb0`, `45f8eae` and `f70a35d` preserve the implementation and intermediate evidence on
`phase-03-offline-sync`. Main stayed at `797b72a`. No screens or later-phase work.

## Integration matrix

Tests used synthetic identities and calendar dates, loopback FastAPI, disposable
PostgreSQL 18.7, independently enrolled profiles, persistent IndexedDB and Web Crypto.
Each row passed on desktop Chromium, Firefox and WebKit unless specified.

| Requirement | Observed result |
| --- | --- |
| Twelve weeks and extended disconnection | Two six-week offline spans with browser network isolation, process restart and reconnect. Daily entries, outcomes, pause/resume, weekly reviews and final retrospective survived. |
| Competing plans and scoring | The winning week retained its denominator of five. The projection selects that plan's membership and keeps rejected evidence encrypted. Both clients and Python agreed on 23 of 39 and calculated scores. |
| Concurrent edits and limits | Parallel fifth-goal proposals left five goals. Concurrent starts left one active cycle. Rejected proposals survived locally. |
| Parent and child conflicts | An independent branch committed while the child was blocked. Receipt reconciliation now registers an unseen original before explicit supersession with a fresh ID. The original and parent remain intact. |
| Expiry, revocation and resnapshot | Actual expiry, reauthentication and epoch replacement preserved 110 chained operations and audit history. Revocation blocked sync while local editing remained possible. A newly authorised device recovered intent with its revision conflict intact. |
| Interruptions | Lost upload replies, lock during ACK, injected ACK quota failure, damaged bootstrap and interrupted copy download recovered without partial cursor advancement. A newer edit survived an in-flight ACK. Two tabs handed over leadership. |
| Duplicate prevention | Replay recovered original receipts. An additional Chromium test combined two process restarts, two throttled windows and three identical activity replays. Both devices and the server retained one activity and 1/1 credit. |
| Archive and copy | An archived parent rejected a child edit without erasing evidence. Archived habits remain read-only even for title and note corrections in editable cycles. Definition-only copy preserved the source score and copied one goal, two habits and two schedules without credit. |
| Storage limits | Exact 8 MiB change group and 64 MiB snapshot accepted. One extra byte rejected. Invalid, overlapping or changed pages and injected storage failures preserved prior records and cursor. Replayed pages and legacy stage addresses remained usable. |

## Workloads

Single desktop observations in seconds. Snapshot totals include activation and
the retained-record query. Storage is the browser's origin estimate after activation.
Peak memory sums browser process working sets sampled every 10 seconds. Shared
pages can inflate it and sampling can miss peaks. Background loads varied.

| Engine | MiB | Records | Pages | Largest page (B) | Total | Activate | Query | Storage (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chromium 159.0.8154.6 | 1 | 126 | 5 | 250,264 | 3.09 | 0.66 | 0.66 | 2.1 |
| Chromium 159.0.8154.6 | 64 | 8,058 | 269 | 253,256 | 145.16 | 30.89 | 25.40 | 133.6 |
| Firefox 159.0 | 1 | 126 | 5 | 250,264 | 2.85 | 0.44 | 0.39 | 4.5 |
| Firefox 159.0 | 64 | 8,058 | 269 | 253,256 | 190.07 | 46.74 | 25.10 | 131.2 |
| WebKit 27.2 | 1 | 126 | 5 | 250,263 | 4.69 | 0.70 | 0.62 | 2.0 |
| WebKit 27.2 | 64 | 8,058 | 269 | 253,256 | 298.43 | 55.13 | 53.41 | 136.7 |

| Engine | 8 MiB group | Local edit with history | Resnapshot with 110 pending | Sync with 113 queued | Interrupted 100-habit copy recovery | Peak MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chromium 159.0.8154.6 | 62.76 | 26.95 | 0.73 | 166.36 | 7.16 | 1037.5 |
| Firefox 159.0 | 50.44 | 26.82 | 1.07 | 185.56 | 7.33 | 1231.8 |
| WebKit 27.2 | 135.94 | 118.33 | 3.65 | 507.03 | 18.36 | 1066.8 |

A separate 350-intent test checked digest retention across lock/unlock and
scheduling of unrelated branches. The server now reuses each validated domain event's
canonical bytes for size and SHA-256. It hashes the sorted array with its delimiters,
without encoding two extra full arrays. It still checks each event, closes the
stream on overflow and caps the accumulated snapshot at 64 MiB. An encrypted page ledger and targeted
packet reads avoid repeatedly decrypting all previous pages. Staging bounds both
page size and cumulative bytes. Activation still validates the whole snapshot and
commits atomically. A local edit took 118.33 seconds on WebKit with maximum retained history.
Review that latency and memory use before phone release. These tests do not establish survival of an OS
process kill during memory exhaustion.

On WebKit, 128 encrypted drafts took 1,950 and 1,962 ms with serial round trips,
124 ms with 16 queued and 78 ms with 32. The first six-week sync fell from 1,127
and 1,313 seconds to 252 seconds after batching (253.7 s on the final server). The vault batches up to 32 opens or 512 KiB of
ciphertext with the same serial worker, authentication, lock fencing and atomic
writes. A corrupt packet in the second batch prevented planning and preserved data.

## Regression evidence

[Sanitised results](verification/PHASE_03B4_RESULTS.json) record hashes, versions,
measurements and scenario names. **269 distinct pytest passes** comprise 253
non-browser cases and 16 browser cases. The latter contain 45 existing and 55 new
scenarios, counted only within pytest. No B.3 totals were carried forward.
Of this phase's 256-pass baseline, 210 non-sync tests remain applicable.
After the snapshot correction all 43 sync server cases and all 16 browser
cases ran against the final implementation. The 12 foundation rechecks overlap
the 210. Frontend-only, dependency and build results use unchanged inputs.

Run from the repository root with
`uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin`
and the arguments below. Combined workloads retained their 2,400-second case bound.

| Arguments | Passes counted |
| --- | ---: |
| `--timeout 3600 -- -q --tb=short -k 'not combined_acceptance'` | 210 |
| `--timeout 1200 -- -q --tb=short -k 'test_sync and not combined_acceptance and not activity_receipt_restarts and not real_browser_reconnection'` | 43 |
| `--timeout 2550 -- -q --tb=short -k 'combined_acceptance and limits and webkit'` | 1 |
| `--timeout 4400 -- -q --tb=short -k 'combined_acceptance and limits and not webkit or real_browser_reconnection'` | 5 |
| `--timeout 5300 -- -q --tb=short -k 'combined_acceptance and webkit and not limits'` | 3 |
| `--timeout 4200 -- -q --tb=short -k 'activity_receipt_restarts or (combined_acceptance and not webkit and not limits)'` | 7 |

Other passing commands use `npm --prefix frontend` and `uv run --project backend --frozen`
as the npm and Python tool prefixes respectively. Dependency checks use the final
locks. The vault change was followed by frontend and browser regression runs.

| Check | Result |
| --- | --- |
| npm `test`, `run typecheck`, `run build:web` | 127 tests, typecheck clean, web export 790 modules |
| npm `run test:vault`, `run test:offline` | 76 vault and 24 offline-domain scenarios. Chromium's genuine quota override is unavailable on Firefox and WebKit. Injected failures ran on all three. |
| npm `audit --audit-level=low`, `run check:expo`, `run doctor` | Zero vulnerabilities, compatible versions, 20/20 checks |
| `uv lock --project backend --check`, Python `pip-audit` | Lock current, no known vulnerabilities |
| Python `ruff check` and `ruff format --check` with `--config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts` | Clean, 52 files. Rechecked the amended acceptance test and both server modules. |
| `node scripts/check_typescript_format.mjs`, `node --check` on changed scenarios | 22 TypeScript files clean, syntax passed |
| Python `pytest tests/foundation -q`, protected path comparison to `def9621` | 12 passed, 54 visual references and protected assets unchanged |
| `python scripts/check_repository.py`, staged hook, `python scripts/check_history.py`, `git diff --cached --check` | Clean. 424 reachable historical blobs through the implementation checkpoint. |

## Failures, exclusions and release limits

- The first size run was stopped when repeated decryption stalled progress.
  A later parallel run reported WebKit `Load failed` during maximum bootstrap.
  The next Chromium case passed all 15 browser assertions but failed pytest on
  an unclosed psycopg connection warning. Chromium passed in isolation with warnings enabled.
  WebKit was interrupted after the 8 MiB group and later failed to load again
  in isolation. The server previously encoded domain events up to four times.
  All sync cases passed after reusing validated bytes. The browser error did
  not identify an exact network cause. No timeout or assertion was relaxed.
- The original child received `ORIGINAL_REQUIRED` before registration. A separate
  fixture omitted the goal ID. Registration and fixture were corrected. The real
  idle lock required explicit passphrase unlock on return to the second device.
- A pre-batching WebKit cycle reached the case timeout at week 12 and Firefox
  recovery was interrupted. Two superseded WebKit drivers were stopped. All affected
  browser cases were rerun. No interrupted invocation counts as a complete pass.
- Sandbox worker launch and an earlier approval usage limit interrupted initial
  checks. Authorised runs resumed. Expo compatibility checks required updates to
  existing pins (Expo 58.1.3, Router 58.1.0, React Native 0.88.2, Screens 4.31.0).
  The esbuild install-script warning did not prevent compilation. No audit exclusions.
- Desktop evidence only. Physical Android Chrome and iOS Safari, memory pressure,
  storage eviction and persistence, genuine non-Chromium quota, password managers,
  live Google and recovery-kit interactions remain gated. Phase 06 owns installed
  PWA behaviour, offline cold launch, service worker and encrypted backup/restore.
  Deployment still requires HTTPS, identity, database and backup encryption,
  retention, access and spend checks. Local encryption does not provide end-to-end
  secrecy from the server. No UI or screenshot evidence applies to this checkpoint.
