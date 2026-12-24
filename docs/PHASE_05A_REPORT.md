# Phase 05A planning and execution

## Scope and handoff

[PR #1](https://github.com/Candycran/doable/pull/1) merged the clean, matching Phase 04 branch at `5eafa56` into main. Verified both parents (`86d9185`, `5eafa56`) and identical approved tree at `a81bf48`. Created `phase-05-planning-reviews-insights` there. Checkpoints `9a67418` and `74b8309` cover linked goals and schedules, then weekly confirmation and activity receipts. Phase 05A stays on this branch for review.

## Screens and visual checks

Compared the 390 × 844 Chromium captures with the corresponding V1.5 references. Checked narrow and wider layouts at 320 × 568, 360 × 800 and 430 × 932, including scrolling, horizontal bounds and touch targets. [All 48 synthetic captures](verification/phase05a/) and [results with SHA-256 hashes](verification/PHASE_05A_RESULTS.json) are included. These are desktop browser checks. Comparison was visual, without a pixel-equality threshold.

| References and 390 px captures | Implementation and differences |
| --- | --- |
| [11A](verification/phase05a/11A-390x844.png), [11B](verification/phase05a/11B-390x844.png) | Plan timeline and week detail use real 84-day dates and goal-linked actions. Cycle and linked vision edits preserve the starting snapshot. |
| [12A](verification/phase05a/12A-390x844.png), [12B](verification/phase05a/12B-390x844.png) | Editable proposal and confirmed plan distinguish original commitments from additions. Date, reason and revision controls extend the reference. Back to plan is available while reviews remain out of scope. |
| [13A](verification/phase05a/13A-390x844.png), [13B](verification/phase05a/13B-390x844.png) | Searchable habit library, current and future targets, actual history and lifecycle controls. Archived habits have no correction or edit controls. |
| [14A](verification/phase05a/14A-390x844.png), [14B](verification/phase05a/14B-390x844.png) | Goals, linked lead actions and outcome entry. Outcome progress uses the existing query and stays separate from execution. |
| [20A](verification/phase05a/20A-390x844.png), [20B](verification/phase05a/20B-390x844.png) | Measured check opens recording. Row titles retain daily detail. Receipt follows durable save, with sync state and correction. Reduced motion keeps Do static. |
| [21A](verification/phase05a/21A-390x844.png), [21B](verification/phase05a/21B-390x844.png) | Shared goal form and expandable habit editor include goal links, units, target, schedule, dates and note. |

The screens retain the approved fonts, custom icons, palette, artwork and five tabs. Live labels, empty states, lock/back controls, validation and additional fields affect wrapping and scroll height. No simulated device chrome, example plan or new animation.

## Integration and limits

- Setup can link a habit before cycle start for Week 1. After start, schedule changes, pause and resume take effect prospectively. Binary, count, duration and quantity use existing daily, selected-day or weekly quota rules. Goal management retains the five-goal limit.
- Planning reads through the unlocked access service. Temporary one-off draft additions are explicitly unsaved until confirmation and discarded on exit or lock. The domain has no separate durable draft command. Saved schedules persist. Confirmation checks the reviewed proposal under the local writer guard. Changed proposals require review. Confirmed commitments remain locked, with reasoned future additions only.
- Existing encrypted persistence, outbox, coordinator and score calculations are reused. No backend, dependency, encryption, sync protocol or reference changes. Navigation keeps private selection in component state.

## Fresh verification

The planning journey started with an empty isolated owner and synthetic authentication. It entered all planning data through the UI and used real local commands, Web Crypto and IndexedDB offline. It exercised setup, a linked 30-minute Monday/Wednesday/Friday habit, pause in Week 2, resume in Week 3, a 45-minute future target in Week 4, archive restrictions, goal edits, an unscored outcome and vision editing.

Three scheduled actions plus one edited one-off became four locked commitments. A same-day revision failed. A reasoned future addition made five. A 15-minute preview was partial. Saving 30 and correcting to 35 yielded one daily completion and **1/5 weekly (20%, target 85%)**. Injected quota failures on habit creation, confirmation and activity entry permitted retry without false success. Reconnecting to an expired synthetic session paused sync. Page reload hid private data until local unlock and restored the score and revision history. This covers page restart and failed reauthentication. A fresh browser process, live Google and a successful server upload were not exercised by this journey.

Commands ran from the repository root with cached browsers and isolated test configuration.

| Command | Result |
| --- | --- |
| `npm --prefix frontend run build:web -- --output-dir ../tmp/phase04a/export` | Synthetic test export passed with dotenv disabled |
| `node frontend/tests/ui/run.mjs ENGINE --planning` and `--daily` | Both passed serially in Chromium, Firefox and WebKit |
| `node frontend/tests/ui/run.mjs chromium --access` | Passed. Other engines exercised enrolment and unlock through planning |
| `node frontend/tests/vault/run.mjs --domain` with `VAULT_TEST` set separately to `reviewed weekly` and `D02-D` | 9 passes across three engines. Stale confirmation, independent confirmation, replay, lifecycle, exact values, limits and query isolation |
| `npm --prefix frontend test`, `npm --prefix frontend run typecheck`, `node scripts/check_typescript_format.mjs` | 129 tests passed, types and format passed after fixing a JSX delimiter during development |
| `backend/.venv/Scripts/python.exe -m pytest tests/foundation -q -p no:cacheprovider` | 12 passed, including protected references and assets |
| `npm --prefix frontend run build:web` | Production export passed without test client configuration. Selected synthetic markers absent |
| `uv run --project backend --frozen pip-audit` | Clean |
| `npm --prefix frontend audit --audit-level=low --fetch-retries=1` | Exit 1, 11 high findings, 0 critical. Open below |

## Release gates

The unchanged Expo tooling tree is flagged for [GHSA-rwwr-mcmf-whxp](https://github.com/advisories/GHSA-rwwr-mcmf-whxp), a binary plist parser recursion issue. Installed plist 3.1.1 exposes XML parse/build. The named parseBinary path was absent from the inspected package and web export. This inspection does not close the advisory. Review compatible upstream remediation before release. No suppression or forced Expo downgrade was applied.

Prior Phase 04B–04D evidence remains historical context for unchanged services. No repeat of maximum workloads, full PostgreSQL integration or exhaustive device tests. Carry forward intermittent WebKit sign-in and resized-keyboard timing, physical Android/iOS keyboards and accessibility, memory and storage pressure, large-workload responsiveness, installed offline cold launch, production authentication, security and deployment checks. No Phase 05B work or deployment.
