# Phase 04A mobile foundation and secure access

15 December 2026. Desktop verification complete. Awaiting owner review on
`phase-04-core-mobile-ui`. Main was fast-forwarded from `797b72a` to the approved
`86d9185`. The first working UI checkpoint is `b434d14`.

## Implementation and comparison

Expo Router renders React Native TSX on the web. The shared frame uses safe-area
insets, a scrollable body and visual viewport sizing. Shared controls include
buttons, password fields with labelled visibility toggles, status and menu rows,
feedback, a simple card and five labelled tabs. Local variable Fredoka and Plus
Jakarta Sans load through Expo Font before the interface renders. All 13 included
SVGs match the approved files. Walking and seated Do match the protected WebPs
byte for byte. Metro watches the existing shared contracts directory. No new
package, backend change, product HTML or service worker was added.

[47 synthetic Chromium captures](verification/phase04a/) include 320 x 568,
360 x 800, 390 x 844 and 430 x 932 for each view below. The comparison used
the protected HTML rendered at 390 px with bundled fonts and remote requests
blocked. Phone hardware, sample status bars and illustrative data were excluded.
This is a visual review, not a pixel equality or physical-device claim.

| V1.5 | Capture at 390 px | Comparison and intentional differences |
| --- | --- | --- |
| 02A | [Sign-in](verification/phase04a/02A-390x844.png) | Centred wordmark, walking Do, footer, corrected tagline and legal links. The test-only provider says Synthetic owner. Production delegates button rendering to Google. |
| 02B | [Unlock](verification/phase04a/02B-390x844.png) | Seated Do, local passphrase, visibility toggle and recovery replace the example PIN. The mascot scales down on short displays. |
| 03A | [Setup](verification/phase04a/03A-390x844.png) and [kit](verification/phase04a/03A-kit-390x844.png) | Paired fields and anchored action. Separate file verification replaces a simple readiness assumption. |
| 03B | [Readiness](verification/phase04a/03B-390x844.png) | Separate vault, data and application states. No install action or claim of cached assets. |
| 07A | [Shell](verification/phase04a/shell-390x844.png) | Approved greeting and seated pose. Home, Today, Plan and Insights explicitly identify development content. No fabricated dashboard. |
| 18A, 18B | [More](verification/phase04a/18A-390x844.png), [Settings](verification/phase04a/18B-390x844.png), [change](verification/phase04a/18B-passphrase-390x844.png) | Open rows for available access controls. Manual lock is also accessible from the header. Unimplemented features are omitted. |
| 19A, 19B | [Sync](verification/phase04a/19A-390x844.png) and [reauthentication](verification/phase04a/19B-390x844.png) | Local counts are read on demand. No fabricated last-sync time. Paused sync preserves local continuation. |

Reviewed [narrow entry](verification/phase04a/02A-320x568.png),
[landscape](verification/phase04a/landscape-844x390.png) and reduced-height
[unlock](verification/phase04a/02B-keyboard-360x412.png) and
[confirmation](verification/phase04a/03A-keyboard-320x400.png). Keyboard space
was simulated with a focused input and reduced viewport. Both fields and actions
were within the visible bounds. Supporting text and longer lists scroll.

## Access and security

- The [Google Identity Services control](https://developers.google.com/identity/gsi/web/reference/js-reference)
  uses a server nonce, same-origin credential POST, CSRF and the existing owner
  session. With no public client ID the build explains that sign-in is unavailable.
  No production credentials or live Google approval. Public legal copy is preliminary.
- Setup uses the approved passphrase policy and existing encrypted vault. Confirming
  the downloaded kit requires selecting the matching file locally. An interrupted
  setup supports reissue. The kit cannot restore missing records. No plaintext
  secret is placed in routing, app storage, logs or screenshots. Save the kit separately.
- Unlock checks authenticated metadata and targeted control records. No render reads
  the complete domain history. Explicit enrolment and bounded sync use the existing
  coordinator. Status distinguishes pending, conflicting and rejected operations.
  A completed pass does not assert that all work is acknowledged.
- Lock discards forms, temporary kit references, download URLs and pending work in
  memory. The encrypted outbox is retained. Generation checks and cancellation fence
  late results. Sign-out confirms the server action and locks without erasing the vault.

## Verification and corrections

| Command from repository root | Result |
| --- | --- |
| `npm --prefix frontend run typecheck`, `node scripts/check_typescript_format.mjs` | Passed. 30 files checked, including TSX. |
| `npm --prefix frontend test` | 127 passed across five files. |
| `npm --prefix frontend run build:web` with dotenv disabled and an empty client ID | 842 modules. A direct private route stayed gated with zero external or authentication requests. No synthetic ID or gallery in the export. |
| `npm --prefix frontend audit --audit-level=low`, `uv run --project backend --frozen pip-audit` | Zero known vulnerabilities reported. |
| `npm --prefix frontend run check:expo`, `npm --prefix frontend run doctor` | Compatible pins and 20/20 checks. |
| `backend/.venv/Scripts/python.exe -m pytest tests/foundation -q -p no:cacheprovider` | 12 passed. All 54 views, protected assets and hashes preserved. |
| `python scripts/check_repository.py`, staged hook, `python scripts/check_history.py`, `git diff --cached --check` | Clean. History reviewed 428 blobs before merge and 440 through the UI checkpoint. |

Reproduce the browser checks with `EXPO_NO_DOTENV=1` and test-only
`EXPO_PUBLIC_GOOGLE_CLIENT_ID=synthetic-ui-test.invalid`. Run
`npm --prefix frontend run build:web -- --output-dir ../tmp/phase04a/export`.
Set `PLAYWRIGHT_BROWSERS_PATH` to the absolute cached `tmp/phase03a/browsers`
directory. Run `node frontend/tests/ui/run.mjs chromium`, then repeat with
`firefox` and `webkit`. Run `node frontend/tests/ui/references.mjs` for local
reference renders. Raw test files stay in ignored temporary storage.

All three desktop engines passed using synthetic provider and API responses,
the real exported components, vault, IndexedDB, crypto worker and coordinator.
Coverage includes denied owner, setup validation, interrupted and invalid kit,
enrolment, activation, tab selection and arrow keys, session expiry, offline
continuation, revoked binding, resumed sync, delayed responses after lock, wrong
secret, warm offline unlock, page hide, reload, recovery, passphrase change,
sign-out and five-minute idle lock. No unhandled page errors in final runs.
Chromium also checked loaded fonts, 200% page scale, 44 px targets, horizontal
bounds and reduced motion. Measured token contrast against canvas was 4.77:1
for green text, 4.85:1 for errors and 4.43:1 for control borders. White on the
primary action was 5.13:1. The official provider needs separate live-device review.

Initial checks exposed CRLF conversion in the working copy of DECISIONS.md,
a missing Metro watch folder, a view-ref type error, missing selected-tab semantics,
short-screen cropping and a test that inspected the raw HTML type attribute instead
of the effective input type. These were corrected. A WebKit challenge during page
exit was stopped. Firefox interception disabled the HTTP cache and blocked the
worker offline. The test now serves the unchanged static worker on loopback and
removes interception while warming and disconnecting. Unlock requires that worker
to be available. No cold-launch guarantee or relaxed worker CSP.

Phase 03 source, lock and harness hashes matched before merge. Backend, vault,
domain, sync and dependency files remain unchanged. The [03B.4 evidence](verification/PHASE_03B4_RESULTS.json)
covers 269 distinct pytest cases including 100 embedded sync scenarios, 76 vault
and 24 offline-domain scenarios. Those expensive runs were reused, not rerun or
added to the UI results.

## Next gate

After owner approval, begin [04B](PHASE_04B_GATE.md) by profiling the existing
retained-history command and snapshot stages on WebKit. Its 118.33 s edit,
298.43 s snapshot and high memory use are mandatory release concerns before daily
execution UI. Physical Android and iOS, installed PWA, offline cold launch, real
keyboards and password managers, storage pressure, live identity, CSP and
deployment remain outstanding. No later phase has started.
