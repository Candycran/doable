# Phase 04C daily execution

Desktop functional verification for owner review on `phase-04-core-mobile-ui`.
Started at approved `07501b6`. Activity checkpoint `d09b402` and journal
checkpoint `d3f75de` are on the same branch. No merge or later phase work.

## What changed

- The React Native shell opens Home and Today after local unlock. One
  authenticated `LocalQueries.execution` read supplies the active cycle,
  local calendar date, commitments, goal labels, activity and journal state,
  weekly score and outbox status. Rendering does not query individual rows.
  An empty vault shows an explanation. No example plan is installed.
- `Activity` uses the existing record and correction commands. Changes to a
  log require its revision and a reason. Undo prepares a zero value for
  confirmation. Skipping retains the commitment. Future dates are read-only.
- `CheckIn` saves separate morning, evening and note entries by date.
  The mood and energy controls start unset. The three sleep labels use
  1, 3 and 5. Stored 2 and 4 ratings survive untouched. The evening summary
  reads the day's score without creating any activities.
- The existing vault and sync coordinator handle writes and reconnects.
  A local confirmation follows a committed write. A failed write keeps
  the form open. Lock clears the view and draft, and epoch and request
  checks discard stale responses. No new persistence, KDF, protocol,
  backend, dependency, protected file or commitment rule changes.

## Visual comparison

[14 synthetic Chromium screenshots](verification/phase04c/) use the Expo
export at 390 × 844 plus 320 × 568 and 360 × 412. Compared by inspection
with local V1.5 renders from `node frontend/tests/ui/references.mjs --daily`.
All 12 screen IDs were checked. Measurements cover control bounds and
document width. The smaller height simulates available keyboard space.
No physical keyboard or phone was used.

| V1.5 | Comparison and intentional differences |
| --- | --- |
| [07A](verification/phase04c/07A-390x844.png), [07B](verification/phase04c/07B-390x844.png) | Two-line greeting, date, seated Do, cycle and weekly panels and changing primary action. Cycle identity and evening access added. The offline header reflects connectivity. |
| [08A](verification/phase04c/08A-390x844.png) | Date strip, daily progress, scheduled rows, expandable flexible sessions and check-ins. Week arrows, local feedback and goal grouping when needed. The strip scrolls at [320 px](verification/phase04c/08A-320x568.png). |
| [08B](verification/phase04c/08B-390x844.png), [08C](verification/phase04c/08C-390x844.png) | Goal and target, actual value, optional note, skip and return controls. The empty-state capture is a future unplanned week. Habit creation is outside 04C, so no inactive creation button. |
| [09A](verification/phase04c/09A-390x844.png), [09D](verification/phase04c/09D-390x844.png), [09C](verification/phase04c/09C-390x844.png) | Segmented steps, calm, seated and planner artwork, labelled ratings, intention and obstacle. Optional note, Back and Cancel are available. [Reduced height](verification/phase04c/09C-360x412.png) keeps the focused input above the actions. |
| [09B](verification/phase04c/09B-390x844.png), [09E](verification/phase04c/09E-390x844.png) | Saved intention and real commitment summary, plus optional return prompt after a missed scheduled action. |
| [10A](verification/phase04c/10A-390x844.png), [10B](verification/phase04c/10B-390x844.png) | Live totals, reflection and productivity, optional additional fields. The approved static Reflective Do replaces the original success illustration. |

Shared differences include the Lock action, focus outlines, local values,
scrollable spacing, five live tabs on the main views and no simulated phone
chrome. The screenshots use reduced motion. Normal-motion playback timing
was not measured. Fredoka, Plus Jakarta Sans, custom icons and supplied
artwork remain local.

## Evidence

[Browser versions, offline cases and screenshot hashes](verification/PHASE_04C_RESULTS.json)

Use the cached Playwright installation via `PLAYWRIGHT_BROWSERS_PATH`.
Build the test export with dotenv disabled and only the synthetic public ID
`synthetic-ui-test.invalid` using `npm --prefix frontend run build:web -- --output-dir ../tmp/phase04a/export`.
Run each browser separately. The seed bundle creates an encrypted synthetic
vault with real commands, then the page reloads without the seed globals.
Auth and sync HTTP responses are isolated fixtures. Browser offline mode
exercises a loaded app with test-served static assets.

| Newly run | Result |
| --- | --- |
| `node frontend/tests/ui/run.mjs ENGINE --daily` | Chromium, Firefox and WebKit passed. See the cases below. |
| `node frontend/tests/ui/run.mjs ENGINE` | All three passed enrolment, recovery, lock, expiry, reauthentication and navigation checks. |
| `node frontend/tests/vault/run.mjs --domain` | 24 passed, eight per engine. Includes the 12-week restart, archive and copy, rollback, cross-tab revisions and query isolation. |
| `npm --prefix frontend test` | 129 passed across six files. |
| `npm --prefix frontend run typecheck`, `node scripts/check_typescript_format.mjs` | Passed, 35 files checked for format. |
| `npm --prefix frontend run build:web` | Production export passed with dotenv disabled and empty client ID. No test ID or note found in dist. |
| `backend/.venv/Scripts/python.exe -m pytest tests/foundation -q -p no:cacheprovider` | 12 passed including all 54 protected views and assets. |
| `npm --prefix frontend audit --audit-level=low --fetch-retries=1`, `uv run --project backend --frozen pip-audit` | No known vulnerabilities reported. |

The test date was day 16 of 84, week 3. A quick binary completion and
15 of 30 minutes produced one daily completion. Correcting to 30 produced
two of three. A flexible session brought the week to three of 23 (13%,
target 85%) without changing daily completion. Saving and editing both
check-ins and a note left both scores unchanged. Undo reduced the week
to two of 23. A skipped historical action kept the denominator at 23.

An injected outbox quota error left the value editable with no success.
A lock while the worker's encryption request was held discarded the draft.
Unlock restored the earlier note and ratings. Expiry on reconnect showed
paused sync and allowed further local corrections. Canary checks covered
URLs, browser console and local/session storage.

Initial issues included a TypeScript union narrowing error and a Firefox
offline unlock timeout under disabled HTTP caching. The Firefox test now
warms the original worker as in 04A. A new historical-skip assertion
initially omitted the actual zero. It now verifies the full zero/target
text and skipped state. A PowerShell export search returned an ambiguous
exit after the build. A separate fixed-string search confirmed no matches.

## Scope and remaining gates

The [04B evidence](PHASE_04B_REPORT.md) for unchanged vault mechanics,
backend, sync protocol and maximum workloads remains historical evidence.
No repeat of the PostgreSQL integration or maximum-load suites. No new
production authentication or successful live server upload claim.
Physical Android and iOS, memory pressure, responsiveness during large
workloads, installed offline cold launch, release caching and production
security/deployment verification remain required at their approved gates.
Stop for owner review.
