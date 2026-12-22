# Phase 05 desktop review

**Scope** · Planning, execution, reviews, insights, archives and mascot events on `phase-05-planning-reviews-insights`. Main remains at the Phase 04 merge. No deployment or Phase 06 implementation. [Verification results](verification/PHASE_05_RESULTS.json) · [New screenshots](verification/phase05/) · [Dependency investigation](PHASE_05_DEPENDENCIES.md).

## Checkpoints and behaviour

- `35cb9cc` closed [Phase 05A](PHASE_05A_REPORT.md) after the two earlier planning checkpoints. Staged and history scans had zero findings. GitHub and local hashes matched. The approved five-goal cap, 84-day cycle, 85% execution target, prospective scheduling and immutable commitments remain in force.
- `82bf4e9` connected Insights and More to reviews, scorecards, history, period filters, the retrospective and archive. LocalQueries uses the existing score, streak, energy and outcome logic over the encrypted domain projection. Audit history is requested separately. Revision checks and required reasons protect edits. Outcomes, check-ins and reset weeks confer no execution credit.
- `a8887c7` integrated the remaining GIFs, explicit conflict choices and failed-write retry. In Sync and storage, check local status to reach conflicts. Comparable activity corrections, outcome corrections, habit edits and vision edits support local or server selection with a reason. The coordinator queues a new intent. The UI preserves complex cases and blocked children without offering an unsafe automatic resolution.
- Cycle end is explicit, including when ending early. Save the retrospective before the separate archive confirmation. An interrupted archive can be resumed from More. Past records remain read-only. Copying creates a draft with selected habit definitions and their linked goals. A separately confirmed **plaintext CSV** reports weekly scores, goals and planned activities. It cannot restore the vault.

## Verification and visual coverage

The [reference map](ROUTE_MAP.md) covers 54 entries. Two are flow guides, 38 have prior desktop captures, 12 have new captures and two depend on Phase 06. Prior evidence is linked for continuity. There was no new pixel-by-pixel comparison of every previously approved screen.

| V1.5 | Evidence and comparison |
| --- | --- |
| 01A–01B | Journeys through first use, local unlock and returning access. No fabricated flow-guide pages. |
| 02A–03B, 18A–19B | [Access evidence](verification/phase04a/). More now links Archive. Sync status exposes review when conflicts exist. Production login and installation remain open. |
| 04A–06B | [Onboarding](verification/phase04d/). Reran the empty-owner setup and linked habit journey. |
| 07A–10B | [Daily states](verification/phase04c/). Rechecked recording, corrections, check-ins, failed saves and locks. Reflective Do stays static on 10B. |
| 11A–14B, 20A–21B | [Planning evidence](verification/phase05a/). Rechecked real form input, weekly confirmation, additive revision, outcome isolation and durable receipts. |
| [15A](verification/phase05/15A-390x844.png), [15B](verification/phase05/15B-390x844.png) | Review rows and reflective form. Additional lessons, confidence, outcomes and reasons extend scrolling. |
| [16A](verification/phase05/16A-390x844.png), [16B](verification/phase05/16B-390x844.png) | Cycle and weekly selection, labelled bars and text results, streaks, weekday totals and outcomes. Missing weeks stay unscored. Only energy with at least seven paired days has a descriptive association. |
| [17A](verification/phase05/17A-390x844.png), [17B](verification/phase05/17B-390x844.png) | List uses actual date ranges. Detail uses the saved cycle identity and exposes scores, reviews, export and copy. |
| [22A](verification/phase05/22A-390x844.png), [22B](verification/phase05/22B-390x844.png) | Test score was 20%, so no target celebration. History expands the original and added actions before dated corrections. |
| [23A](verification/phase05/23A-390x844.png), [23B](verification/phase05/23B-390x844.png) | Reflective and calm poses. Carry-forward and optional reset are editable in the reflection. The closing step confirms the saved choices before archive. |
| [24B](verification/phase05/24B-390x844.png), [25A](verification/phase05/25A-390x844.png) | Compared a synthetic habit edit and preserved activity form. A reason is required. Manage storage gives guidance in place to avoid losing input. |
| 24A, 25B | Inspected both designs. Encrypted backup/restore and safe application updates require Phase 06. No simulated success, backup or install readiness. |

Captured 48 synthetic Chromium images at 320 × 568, 360 × 800, 390 × 844 and 430 × 932. Compared reference renders with the 390 px layouts and checked narrower and wider samples. Live status, lock controls, scroll position, explicit confirmations and extra audit information affect spacing. No hardware replicas. The seven approved six-frame GIFs match source hashes, manifest durations and production assets. Checked decoded frames and browser swaps to static art. Physical animation quality and off-screen behaviour still require phone QA.

## Checks run

Commands ran from the repository root using cached Playwright browsers. The isolated test export used a synthetic client identifier with dotenv disabled. All browser data was synthetic. Actual local encryption, commands, IndexedDB writes and offline reads ran in the browser.

| Command | Coverage |
| --- | --- |
| `npm --prefix frontend run build:web -- --output-dir ../tmp/phase04a/export` | Isolated Expo export |
| `node frontend/tests/ui/run.mjs ENGINE --planning --reflection` | Chromium, Firefox and WebKit. Empty bootstrap, UI-only data, confirmed 4 + 1, corrected 30 to 35 minutes, retained 1/5, paused sync on expiry, weekly edit and reason, archive rollback, reload, CSV and copy |
| `node frontend/tests/ui/run.mjs ENGINE --events` | All three engines. Six event transitions and live reduced motion, synthetic conflict evidence and queued keep-server choice. Chromium onboarding separately verified welcome. Other engines checked static welcome. |
| `node frontend/tests/ui/run.mjs ENGINE --daily` | All three engines, including keyboard simulation, failed write and lock transition |
| `node frontend/tests/ui/run.mjs chromium --access` | Secure access and shell. Other engines exercised enrolment and unlock within planning |
| `node frontend/tests/vault/run.mjs --domain` with `VAULT_TEST=D01-D08` | Three passes, one per engine. Real browser-process restart halfway through 12 weeks. Archived results matched all weekly percentages, 24/92 overall and seven paired days. Week 5 was unscored, the reset flag persisted and the copy had zero commitments. |
| `npm --prefix frontend test`, `npm --prefix frontend run typecheck`, `node scripts/check_typescript_format.mjs` | 129 unit tests, types and 48-file format check passed |
| `backend/.venv/Scripts/python.exe -m pytest tests/foundation -q -p no:cacheprovider` | 12 passed, protected references and assets unchanged |
| `npm --prefix frontend run build:web`, `npm --prefix frontend run check:expo`, `uv run --project backend --frozen pip-audit` | Production export, SDK compatibility and Python audit passed. Selected synthetic markers absent. |
| `npm --prefix frontend audit --json` | **Open release blocker**. 11 high findings, zero critical. See [GHSA-rwwr-mcmf-whxp](https://github.com/advisories/GHSA-rwwr-mcmf-whxp). No supported compatible fix identified. |

## Failures and limits

- Type checks caught incorrect journal nesting and an untyped conflict record. Fixed before testing. An initial review-history selector omitted its timestamp. The correction test also exposed an editor mounting against stale route data. Navigation now clears the old snapshot first. The failed-write assertion retained the first field on rerun.
- Firefox initially disconnected before unlock completed. Waiting for unlocked navigation and checking offline status resolved the timeout without increasing time limits. A PowerShell asset verifier resolved bare filenames incorrectly. A separate full-path SHA-256 check matched all seven production assets.
- The UI journey exercised an expired connection and locally queued conflict resolution. It did not establish live Google access, delivery of this resolution to PostgreSQL or every conflict type. Unchanged backend, sync, vault and large-load suites were not repeated. [Phase 04B](PHASE_04B_REPORT.md) and [Phase 04D](PHASE_04D_REPORT.md) remain historical evidence only.
- Retain WebKit timing and keyboard intermittency, responsiveness during maximum imports and long queues, memory and storage pressure, actual Android/iOS touch, screen reader, zoom, motion and keyboard testing, installed offline cold launch and production hosting, authentication and security checks. Desktop results do not establish release readiness.

Stop for owner review. No merge to main or start of Phase 06.
