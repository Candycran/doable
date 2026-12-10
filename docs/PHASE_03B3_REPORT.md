# Phase 03B.3: Server synchronisation and conflict resolution

Prepared 3 December, full verification 4 December, checkpoint finalisation 10 December 2026.
Scope: authorised B.3 implementation on `phase-03-offline-sync`, following
approved B.2 `c08ce06`. This report does not approve or complete B.4, merge Phase 03, or begin Phase 04.

## Repository and scope

Before edits the working tree was clean and local/tracking/live remote development HEAD matched
`c08ce069bc4a51f8a79c1c38b71726e797c31d97`. Approved 03A `1b044d3` and B.1 `7aa1bd8` were ancestors.
Local/tracking/live main matched approved Phase 02 `797b72a5c389ddf6bbfb9676897d28599d513657`.
The repository remains public as expressly authorised. No production data, environment configuration,
Google credentials, hosting, paid services, feature screens or service-worker implementation added.

Reviewed the required architecture/security/domain/design/acceptance documents and existing B.1/B.2
contracts. Existing vault cryptography, worker, KDFs, nonce reservations, packet schema and migrations
are reused. Original 54 views, mascot/icon/animation/font assets and integrity manifests are unchanged.
The exact tagline, five tabs, eight security-screen adjustments and all design exclusions remain.

## Implemented server foundation

Explicit Alembic **0004** adds twelve sync tables and owner-scoped device binding to sessions.
The concrete schema and endpoint contracts are documented in the B.3 addendum to SYNC_PROTOCOL.md.
Existing migrations 0001-0003 and existing domain IDs/revisions/history are preserved. Populated
migration tests include downgrade/upgrade without removing the pre-existing domain data. Migration
credentials and restricted application credentials are separate in the disposable test infrastructure.

`PublicationSession` and the owner-row lock provide a common transaction boundary for direct Phase
01/02 mutations and synchronisation dispatch. After locking the owner, services mutate domain rows,
write audits and publish a complete ordered group. A sync operation also writes its receipt in that
same commit. Owner counter advancement is transactional, with no sequence/timestamp shortcut.
Independent connection/barrier tests exercise both commit and rollback ordering. Session hooks
reject unpublished ORM commits, bulk domain changes and hard deletion of domain records.

Requests use existing verified Google owner identity, opaque secure sessions, exact Origin/CSRF,
strict schemas, request bounds and rate limits. Device enrolment generates an independent 256-bit
credential, stores its HMAC only on the server, and binds the owner session. Recent authentication
is required for enrolment/resumption, adoption and revocation. Revocation invalidates bound sessions
and future authorised access, not an already unlocked offline vault. A fresh Google session can
explicitly resume the existing nonrevoked credential; it cannot decrypt the local vault.

Immutable submissions/receipts retain original UUIDs/digests and terminal results for account lifetime.
An identical authorised retry returns the original receipt; a changed body under the same UUID is
rejected. Unbound B.2 provenance is attached in a separate authorised adoption record. A restored
intent from a previously enrolled transport requires its source device; it cannot masquerade as a
new unbound intent. Owner/device checks also protect receipt queries, conflicts and page/cursor tokens.

Initial snapshots materialise a consistent owner-locked cut. Subsequent pulls use complete ordered
change groups. Authenticated tokens distinguish snapshot continuation, change continuation and
applied cursors. A completed cursor is returned only on a group's last page. Temporary snapshot jobs
expire after an hour, are limited to three active jobs per owner, and support explicit expiration;
only expired server staging is purged. Receipts and immutable feed evidence are not pruned.

## Client coordinator and encrypted reconciliation

`SyncCoordinator`, `SyncStorage` and `SyncTransport` are reusable browser TypeScript services for
future React Native TSX callers. The Python API remains the only application backend. The integration
guide is `frontend/src/sync/README.md`.

- Enrolment credentials, retries, server shadows, staged pages, aliases, conflicts, receipts, history
  and cursor state all use encrypted vault packets. No plaintext private record or token store added.
- One Web Locks sync leader runs while unlocked on foreground/reconnection/manual retry. A pass is
  bounded to 100 uploads and 100 groups. A resolved `completed` pass is not a whole-vault Synced label.
- Requests retain stable operation identities. Interrupted/uncertain submissions query original
  receipts before retry. Full-jitter backoff is capped at sixty seconds with a 100 ms floor and
  honoured bounded Retry-After. Retry state is encrypted and survives restart.
- Encrypted pages stay inactive until count/ordinal/digest/schema/relationship validation succeeds.
  Each bounded page occupies one authenticated packet (at most 248 KiB of event JSON plus metadata)
  inside the unchanged 256 KiB packet limit. This avoids decrypting thousands of individual staging
  packets repeatedly. Earlier isolated single-event stages remain readable; none are deleted.
  Activation and applied cursor commit together. ACK groups update shadow state but never advance
  a pull cursor. All IDs/revisions in large multi-record operations are available over receipt pages.
- A newer local edit B survives A's ACK or older feed group. B continues to reference the exact A
  revision. A conflicting remote edit does not silently rebase B or overwrite its private values.
- Locking terminates the existing worker, aborts client transport and invalidates async epochs.
  Requests already accepted by the server may still commit; their original receipts reconcile on
  unlock. Quota/transaction errors preserve pending operations and consumed nonce reservations.
- Inactive/old local generations remain intact. No destructive cleanup was introduced. Queries and
  commands decrypt transient snapshots; long retained histories still need memory/latency profiling.

## Dependencies, manifests, late work and conflicts

New command dependencies include real parents/predecessors and lifecycle prerequisites. Bounded
immutable `dependency.join` trees preserve large fan-in without truncation. Unrelated branches can
continue after another branch conflicts. Existing B.2 vault-wide edges and all submitted bodies remain
unchanged. Explicit new-UUID supersession is required to remove a conservative legacy dependency.

Copy manifests retain B.2-generated fresh goal/habit/schedule IDs. Up to four ordered parts of thirty
entries assemble at most one hundred selected habits. Part acknowledgement alone creates no copied
domain cycle. Final digest/ownership/parent/fresh-ID validation and all definitions publish atomically.
Invalid or incomplete manifests retain their evidence and create no partial destination. Response
loss/repeated finalisation cannot copy completion credit or generate a different set of IDs.

Late planning without required evidence returns a nonterminal awaiting-declaration result. A linked
supplemental intent with a new UUID, original digest and explicit reason permits revalidation of the
unchanged original. A terminally rejected operation needs explicit new-UUID supersession. Actual
server receipt time is separate from untrusted client time. Historical commitments and denominators
are never removed to improve a score.

Conflicts retain original base, local intent, current server version and dependencies. Reviewed
keep-local replacements remain subject to authoritative validation/current revision. Keep-server or
retain-draft actions record explicit supersession while retaining encrypted local evidence and
blocked children. Journal resolutions can map a new local alias to an existing canonical record.
No silent last-write-wins, destructive cascading resolution or automatic child reassignment exists.
The final review/rejected-draft interfaces remain in the authorised UI phases.

Examples verified include A-in-flight/B-local preservation; concurrent vision edits followed by
explicit keep-server; two devices creating the same daily note followed by reviewed canonical alias
resolution; rejected dependency chains alongside unrelated work; and lost ACK recovery after a
100-habit copy without advancing the applied cursor prematurely.

## Compatibility corrections and changes

- New weekly proposals use `decimal-canonical-v1` so SQL Numeric padding does not change a logical
  target's hash. Old B.2 intents retain their original digest profile. UUIDv5 namespace/naming and all
  46 golden calculation fixtures are unchanged.
- Archived local habit edits currently fail, matching the Phase 02 PostgreSQL archive trigger.
  On 10 December the owner explicitly approved this rule: archived habits remain entirely read-only,
  even in editable cycles. The contradictory B.2 report is corrected. The existing local validator,
  Python API/database enforcement and browser regression already match; no new migration is needed.
- Canonical imported visions/journals use canonical references; only locally created records need
  local aliases. ACKs therefore do not demand an invented alias for downloaded data.
- Pre-feed confirmed weeks use an explicit initial-confirmed baseline containing all existing
  commitments. Missing original/additive feed classification is not invented; audits, denominators
  and historical scores remain intact. Future additions are distinguished normally.
- Full immutable submitted intents are retained server-side for reconciliation/manifests/declarations.
  Their production retention/access policy must be reviewed with all other personal records.
- Dependency audit required patched `cross-spawn` and `minimatch` tooling overrides. Expo compatibility
  also required Expo and Router patch updates; exact final versions and audit results are below.

| Dependency | Approved previous lock | B.3 final pin | Reason |
| --- | --- | --- | --- |
| Expo | 58.1.0 | 58.1.1 | Current SDK compatibility checker requires the patch |
| Expo Router | 58.0.33 | 58.0.34 | Matching Expo patch recommendation |
| cross-spawn override | 7.0.6 transitive | 7.1.2 | Windows tooling command-injection fix |
| minimatch override under @expo/fingerprint | 11.0.1 | 11.0.10 | Pattern-compilation and escaping fixes |

The two framework patches refreshed their compatible transitive toolchain: npm reported 24 added
and 56 changed packages after the two earlier override updates, with 573 packages audited. All are
locked with integrity hashes. FastAPI/Python/PostgreSQL, React/React Native/React Native Web,
TypeScript, Dexie 4.4.7, hash-wasm 4.13.0 and the worker's cryptographic primitives are unchanged.
No CDN or replacement backend was introduced. Advisories checked:
[cross-spawn](https://github.com/advisories/GHSA-ghv9-86vm-4v8m),
[minimatch compile](https://github.com/advisories/GHSA-cf2h-pxjq-68xw),
[minimatch escape](https://github.com/advisories/GHSA-c859-jr93-m5j4).

Main changed paths:

```text
backend/app/
  sync_models.py       sync_publication.py   sync_schemas.py
  sync_transport.py    sync_api.py           sync_dispatch.py
  sync_operations.py   existing auth/session/domain transaction integration
backend/migrations/versions/0004_offline_sync.py
backend/tests/test_sync*.py and populated migration regression
frontend/src/sync/{coordinator,storage,transport}.ts and README.md
frontend/src/domain/{commands,contracts,entities,queries,server-state}.ts
frontend/tests/sync/ and sync.test.ts; existing browser harness integration
frontend/package.json and package-lock.json
scripts/run_postgres_tests.py and check_typescript_format.mjs
docs/{SYNC_PROTOCOL,PHASE_03_TEST_PLAN,DECISIONS,DEVELOPMENT_SETUP,PHASE_03B3_REPORT}.md
```

## Verification log

Final verification was run on 4 December 2026. Commands below run from the repository root unless
specified. Focused development runs are not substitutes for complete regression suites. No skipped
or not-applicable case is counted as passed.

| Command | Final result |
| --- | --- |
| `uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin -- -q --tb=short` | 254 passed in 953.13 seconds; disposable PostgreSQL stopped successfully |
| `npm --prefix frontend test` | 125 tests in 4 files passed |
| `npm --prefix frontend run typecheck` | Passed, no TypeScript diagnostics |
| `npm --prefix frontend run test:vault` | 73 passed: Chromium 25, Firefox 24, WebKit 24; zero failures |
| `npm --prefix frontend run test:offline` | 24 passed: 8 each in Chromium, Firefox and WebKit; zero failures |
| `npm --prefix frontend run build:web` | Passed; 785 modules, three web bundles; existing blank application shell |
| `npm --prefix frontend run check:expo` | Dependencies up to date |
| `npm --prefix frontend run doctor` | 20/20 checks passed |
| `npm --prefix frontend audit --audit-level=low` | Zero vulnerabilities |
| `uv lock --project backend --check` | 66 locked packages resolved; lock consistent |
| `uv run --project backend --frozen pip-audit` | No known vulnerabilities |
| `uv run --project backend --frozen ruff check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts` | All checks passed |
| `uv run --project backend --frozen ruff format --check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts` | 50 files already formatted |
| `node scripts/check_typescript_format.mjs` | 21 files checked, zero differences |
| `node --check frontend/tests/sync/run.mjs`, `node --check frontend/tests/sync/scenarios.mjs`, `node --check frontend/tests/offline/scenarios.mjs` | Passed |
| `python scripts/check_repository.py --staged` | 289 file candidates, zero findings; final restaged review required |
| `python scripts/check_history.py` | 364 reachable historical blobs, zero findings before checkpoint |
| `uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin -- -q --tb=short -k archived_habit_read_only` | 10 December: 1 passed, 254 deselected in 3.45 seconds; supplemental test, not another full run |

For the vault/domain browser commands, set
`$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) 'tmp/phase03a/browsers'` first.
The PostgreSQL runner configures that path for sync browser tests itself. Tested desktop engines:
Chromium 159.0.8154.6, Firefox 159.0 and WebKit 27.2. Firefox/WebKit each report the Chromium-CDP
storage-quota case as **not applicable**; these two cases are not included in the 73 passes.
Injected transaction/quota failures are separately tested in all three engines.

The PostgreSQL suite includes Phase 00 foundation/asset checks, Phase 01 authentication and ownership,
Phase 02 execution rules, shared calculation/validation/identity fixtures, B.2 contracts, populated
migrations and the new synchronisation integration tests. Its three browser integration cases execute
45 real sync browser scenarios: 15 each in Chromium, Firefox and WebKit. These scenarios are not
counted again as separate pytest tests. The browser suites exercise actual Dexie,
IndexedDB and Web Crypto with synthetic records. Their ignored local evidence files are
`tmp/phase03b1/results.json`, `tmp/phase03b2/results.json`, `tmp/phase03b3/results-*.json`, and the
disposable PostgreSQL runner's redacted `pytest.log`. Browser profiles, databases and generated
bundles remain ignored and are excluded from the commit.

The twelve-week offline regression specifies its expectations independently: 38 commitments/12
completed at the process-restart midpoint, 92 commitments/24 completed at the end, an unscored empty
week, seven paired energy dates, and 110% measured outcome progress. Archive/copy checks require fresh
definitions with zero copied credit. The real D07 reconnect scenario separately retains its exact
one-completed/seven-commitment score after upload, correction replay and canonical alias application.

Desktop samples from the final sync workload (parallel test execution, not controlled benchmarks):

| Engine | 86-record snapshot activation | Interrupted 100-habit copy receipt recovery |
| --- | --- | --- |
| Chromium | 1,497 ms | 8,938 ms |
| Firefox | 1,440 ms | 7,642 ms |
| WebKit | 6,796 ms | 49,462 ms |

These samples include real encrypted persistence and HTTP/database work. They do not measure peak
memory or prove acceptable latency on a phone. The visibly slower WebKit path reinforces the open
physical-device and maximum-workload profiling requirement.

Live unauthenticated GitHub HTML on 4 December returned HTTP 200 and the Public visibility label.
`git ls-remote origin refs/heads/main refs/heads/phase-03-offline-sync` confirmed the approved starting
checkpoints. `git config --get core.hooksPath` returned `.githooks`; its pre-commit scan remains active.
The complete final run finished successfully on 4 December. Its result had not yet been transferred
to this report when the WIP checkpoint was saved. Machine-readable evidence and source hashes are
preserved in `docs/verification/PHASE_03B3_RESULTS.json`; local browser profiles and databases remain
excluded. These results are reused for unchanged code, rather than rerunning completed suites.

## Failures encountered and corrected

During implementation, real tests exposed missing lifecycle dependencies before cycle start,
decimal-padding proposal mismatches, canonical-import alias handling, archived-habit parity and
server-shadow history duplication. Corrected their contracts and retained regression cases.
Receipt receive times, snapshot-job bounds/cleanup and owner-scoped FK constraints were tightened
during review. Test logging now redacts entire database URLs even when pytest abbreviates values.
Pydantic literal validators accepted integer/boolean equivalents despite model strict mode; explicit
integer version bounds and an exact-false validator now reject those wire substitutions. Entity
references cannot contain a redundant null selector, and declarations require nonblank valid UTF-8.

The first process-restart harness used a session cookie without an expiry; it disappeared when the
browser closed. The test now reproduces the actual server's persistent eight-hour cookie semantics.
WebKit's extended synthetic setup hit the real inactivity lock without user interaction. Fixture
creation was moved to the test HTTP client and normal browser interactions were added between
workloads; the five-minute/background locking policy was not weakened. Long offline tests now interact
between simulated weeks. The sync harness performs a fresh production challenge/Google-token/
session-binding sequence before revocation when its workload exceeds the recent-login window,
using the isolated test signer's synthetic identity. Production authentication is not bypassed.
WebKit timeout profiling also led to bounded encrypted page packets rather than one packet per
staged event. Snapshot latency dropped from approximately 38 seconds to 8 seconds in focused runs;
these were desktop observations, not controlled phone benchmarks. Initial formatting and
dependency compatibility/audit failures were corrected before final checks. Staged review also
removed trailing whitespace in the new migration; its SQL token sequence was verified unchanged.
Ruff must use the documented explicit `--config` command above: an ad hoc invocation without it
classified first-party imports differently and reported import-order errors.

## Security and remaining gates

Local at-rest AES-256-GCM encryption is preserved. Synchronised values and intent evidence are
server-readable over HTTPS; this is **not end-to-end encryption**. JavaScript clearing does not
guarantee physical memory erasure. XSS in an unlocked application remains a key/data-access risk.
Revocation cannot immediately erase or prevent reading an already unlocked offline device.

No physical Android/iOS phone, installed-PWA mode, production TLS/Google configuration, real mobile
eviction, final backup/restore UI or feature-screen visual acceptance was tested. The browser harness
is isolated synthetic test code, never an application screen. The existing app shell stays blank.
Release must verify phone KDF/memory/storage/suspension behaviour, approved minimum hardware,
password-manager/auth/recovery interactions, deployment permissions, DB/backup encryption,
retention, import protection, legal text and spend controls.

B.4 still needs the combined multi-device 12-week acceptance matrix, broader conflict/child
supersession interleavings, resnapshot with long pending subtrees, sustained retry/crash testing,
and maximum-sized client memory/latency profiling. The exact 8 MiB server boundary is tested;
desktop sample profiles do not establish 64 MiB phone feasibility. Phase 06 retains cold offline
launch/service-worker/installation and complete encrypted backup packaging, including pending
operations and excluding old device credentials. Revoked-credential replacement is never automatic;
fresh enrolment/adoption primitives precede a future explicit recovery workflow.

Stop at the B.3 checkpoint for owner review. Do not merge to main or begin B.4 without approval.

## Continuation checkpoint, 10 December 2026

- Resumed clean local/remote `8e9ceb9`; main remains `797b72a`. No application source changed.
- Reconciled the saved final evidence: 254 PostgreSQL/Python, 125 TypeScript, 73 vault, 24 offline
  domain and 45 sync browser scenarios passed. The sync scenarios are included in three pytest cases.
- Rechecked protected-reference/configuration safeguards: 12 foundation tests passed.
- Current npm and Python dependency audits report zero known vulnerabilities; no dependencies changed.
- Owner explicitly approved keeping archived habits entirely read-only, including title/note edits
  in editable parent cycles. Corrected the B.2 report and recorded the decision; no application code,
  dependencies or migrations changed. Existing full-run evidence remains applicable.
- Added a focused real-PostgreSQL regression for direct and sync rejection, immutable replay,
  unchanged habit/audit/activity/commitment records, unchanged scores and unchanged feed watermark.
  Result: 1 passed in 3.45 seconds; 254 unchanged cases deliberately deselected. The earlier full
  254-case run plus this supplemental case cover 255 distinct PostgreSQL/Python cases, without
  representing the focused run as a full-suite rerun.
- Next action: final staged/history scans and the authorised B.3 commit/push; verify matching local
  and remote HEAD and clean tree. Stop before B.4. Physical devices remain at their approved gate.
