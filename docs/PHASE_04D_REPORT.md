# Phase 04D · First use and core mobile acceptance

Started from owner-approved `d8bc981` on `phase-04-core-mobile-ui`. Ready for
desktop functional and visual review. No merge or Phase 05 work.

## First use

The existing Google sign-in, local passphrase, recovery-kit confirmation and
initial snapshot lead into setup. A returning owner with an active cycle goes
to Home. With no active cycle, Home and Today offer setup or draft resumption.
Setup requires an unlocked, enrolled vault with initial data activated.

- `frontend/src/ui/Setup.tsx` and `CycleDetails.tsx` implement the first-use
  flow. Get started opens vision entry. Skip introduction goes directly to
  cycle details. Back allows vision entry. The latest unarchived vision can
  be reviewed and edited. The domain captures its snapshot on draft creation.
- The start date defaults to the device's local date. The owner can change
  the date, zone, mission, title, marker and identity before saving. The
  existing draft command fixes the dates and zone. Saved draft details and
  initial goals survive lock and reload. Unsaved fields do not.
- The owner supplies one to five initial goals. The domain checks distinct
  baseline and target values and a target date within the cycle. Starting
  requires the current draft revision and an active goal. No example
  records or commitments are installed. A new week with no commitments
  shows **Not scored** and retains the 85% target.
- `Screen.tsx`, `Daily.tsx`, `DailyControls.tsx`, `shared.tsx`, `access.ts`
  and `domain/queries.ts` integrate the shell, current date, authenticated
  reads and existing local commands. Setup reads vision pages when needed.
  The access service checks lock and epoch before and after vault operations.
  The existing coordinator handles sync. Saved status describes local writes.
  The backend, scoring, encryption, recovery, dependency locks and sync
  protocol are unchanged.

## V1.5 comparison

[30 screenshots](verification/phase04d/) and [test results with screenshot hashes](verification/PHASE_04D_RESULTS.json).
Inspected the six 390 × 844 screens against local renders of the protected
HTML. Each also has 320 × 568, 360 × 800 and 430 × 932 evidence. Chromium
checked horizontal bounds and minimum 44 px controls. Smaller screens scroll.
The shell retains Lock, focus indicators and real navigation without simulated
phone chrome. Fredoka, Plus Jakarta Sans and the existing icons remain local.
The six added WebP files match the supplied wave and identity assets by SHA-256.

| Reference | Result and differences |
| --- | --- |
| [04A welcome](verification/phase04d/04A-390x844.png) | Centered waving Do and two actions. The pose scales down on short screens. |
| [04B vision](verification/phase04d/04B-390x844.png) | Planner Do and three text areas. Annual direction and reason are optional. Finish later exits without saving typed changes. |
| [05A cycle details](verification/phase04d/05A-390x844.png) | Four labelled colour markers, calculated inclusive end date. ISO date input and an editable time zone replace the illustrative date display. |
| [05B identity](verification/phase04d/05B-390x844.png) | All five static identities in reference order with text and selection controls. No identity is preselected for a new cycle. |
| [06A initial goals](verification/phase04d/06A-390x844.png) | Live baseline, target and active count. [Initial entry](verification/phase04d/06A-entry-390x844.png) uses shared form controls. Lead actions explain future availability. |
| [06B review](verification/phase04d/06B-390x844.png) | The chosen identity, real dates, mission, goal count and first-week range. The action starts the cycle without confirming a weekly plan. |
| [Home](verification/phase04d/07A-390x844.png) and [Today](verification/phase04d/08C-390x844.png) | Empty commitments after setup. Active cycles outside their date range show the start or end date. |
| [320 px header](verification/phase04d/08A-320x568.png) | Adjusted narrow padding and gap. Checked separation on both sides of the two-digit pending count. |
| [Morning](verification/phase04d/09C-320x360.png) and [evening](verification/phase04d/10A-320x320.png) | Focused all seven text areas in succession at reduced height. Checked visibility within the scroll region and access to both save actions. These are simulated keyboard dimensions. |

## Verification

The first-use test uses an isolated synthetic Google control, session and
empty bootstrap. It creates the vault through the UI and enters all owner
content through production controls. No domain seed, imported plan or
test API is injected into the first-use app. The separate daily regression
retains its isolated scheduled-activity fixture. The two tests exercise
real IndexedDB, Web Crypto and local transactions.

- Validation rejected a blank vision, invalid calendar date and equal goal
  baseline and target. Selected all five identities. Started a Builder cycle
  covering 7 December 2026 through 28 February 2027. Two goals, the vision,
  cycle draft and start produced five pending operations. A daily note added
  one. Expired authentication paused sync and kept local records available.
- Outbox quota exceptions during vision, draft and start kept each form
  open and showed an error. Retry succeeded once. Lock cleared an unsaved
  title. Unlock restored the vision and draft. Page reload and unlock
  restored the two goals, then the active cycle and note. The UI restart
  check used page reload, not a device reboot or installed cold launch.
- Initial checks caught widened palette types, a stale date warning and
  repeated saved text. These were corrected. WebKit's access regression
  timed out once on the reauthentication route. The specific click was
  unconfirmed. Another run passed reauthentication and failed the immediate
  keyboard bounds assertion after resize. The harness now labels those
  steps separately and waits up to three seconds for the focused input
  to fit inside the resized scroll region before checking the original
  bounds. The isolated WebKit run passed. Monitor this intermittent timing.

### Commands and scope

Run from the repository root with the cached Playwright browser directory.
Use `EXPO_NO_DOTENV=1` and the isolated public ID `synthetic-ui-test.invalid`
only for the test export.

| Command | Result |
| --- | --- |
| `npm --prefix frontend run build:web -- --output-dir ../tmp/phase04a/export` | Test export passed. |
| `node frontend/tests/ui/references.mjs --setup` | Six local V1.5 renders. |
| `node frontend/tests/ui/run.mjs ENGINE --setup`, `--daily` and `--access` | Completed in Chromium, Firefox and WebKit. See the intermittent WebKit observations above. |
| `npm --prefix frontend test` | 129 passed across six files. |
| `npm --prefix frontend run typecheck` and `node scripts/check_typescript_format.mjs` | Passed. 37 files checked. |
| `backend/.venv/Scripts/python.exe -m pytest tests/foundation -q -p no:cacheprovider` | 12 passed including protected assets and all 54 references. |
| `npm --prefix frontend run build:web` | Production export passed with dotenv disabled and empty client ID. No synthetic owner, test ID, selected sample text or test vault global found in dist. |
| `npm --prefix frontend audit --audit-level=low --fetch-retries=1` | Zero vulnerabilities reported. |

The unchanged backend and vault internals retain [04B evidence](PHASE_04B_REPORT.md)
and the existing domain commands retain [04C regression evidence](PHASE_04C_REPORT.md).
No repeat PostgreSQL, full vault, offline lifecycle or maximum-workload runs.
No new live Google, successful hosted upload or deployment claim.

## Owner review and release gates

Full goal and habit management, lead actions, weekly planning, reviews,
insights and motion remain outside this checkpoint. Preserve physical
Android and iOS checks, installed offline cold launch and asset caching,
memory and storage pressure, large-workload responsiveness, production
identity, security and deployment checks. Stop for owner review.
