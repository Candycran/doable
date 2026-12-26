# Decision register

Approved: phone-first PWA, Python backend, React Native frontend, Google first sign-in, offline local access; blueprint and design system V1.1, mobile wireframes V1.1, V1.5 UI, mascot placement (sleep excluded). See overrides.

Open: exact compatible dependency versions; hosting provider/cost and database selection (PostgreSQL preferred, SQLite only durable single-instance); Google client ID and owner identity allowlist; KDF parameters, vault security/recovery model and device/session lifecycle; conflict UX; supported target phones/browser versions; exact font rendering; GIF playback quality and replacement if needed. Record proposed choice, reason, owner approval and test evidence here before locking material decisions. Do not add email sign-in, social features, time-blocking or focus timer to V1 without approval.

## Phase 00 register update, 28 November 2026

- D00-01, established by owner: Python API and React Native/Expo/React Native Web client;
  installed mobile PWA is the target. No application development beyond Phase 00 foundation.
- D00-02, explicit precedence: V1.5 and current roadmap resolve older animation count, visual
  and phase-numbering conflicts. All approved originals preserved; hashes in APPROVED_FILES.json.
- D00-03, routine setup choice: Python 3.13.15, Node 24.21.0, npm 11.19.0, Expo 58.1.0 matched
  packages; frozen uv/npm locks. Exact versions and primary sources in PHASE_00_ARCHITECTURE.md.
- D00-04, build-only shell: Expo Router client output, no Node backend or feature routes.
  No database schema, authentication, encrypted vault or service worker implemented.
- D00-05, approved asset acquisition: official Fredoka and Plus Jakarta Sans variable fonts,
  OFL notices and pinned source/hash provenance are local. Actual phone font QA remains open.
- D00-06, security maintenance: targeted @expo/fingerprint -> minimatch 11.0.1 override for
  GHSA-g3hv-75wg-m249; retain until Expo's dependency is patched and verified.
- D00-07, source control: owner explicitly chose to leave Candycran/doable public. The audited
  initial specification/asset commit 07d8802 was pushed and remote equality verified. Phase 00
  changes remain local for review; no additional push is implied by this phase.
- OPEN-01, before Phase 01 persistence/auth implementation: approve PostgreSQL engine/version
  (driver preparation is not approval), local integration-test setup, eventual hosting/cost/region,
  Google OAuth origin/client configuration and exact owner issuer/sub supplied securely.
- OPEN-02, before Phase 03: approve vault KDF/key wrapping, PIN/passphrase and recovery policy,
  metadata threat model, device/session lifecycle and conflict resolution including rejected edits.
- OPEN-03, before Phase 04: 10B override says reflective static art, but HTML/placement says
  encourage. Recommendation is reflect; awaiting owner decision. No source files changed.
- OPEN-04, device/asset QA: confirm target phone/OS/browser versions, font weights, GIF one-shot
  control and actual offline persistence. No physical-device or release acceptance tests run.

See PHASE_00_ARCHITECTURE.md for the full risk register, ROUTE_MAP.md for screen coverage,
and PHASE_00_REPORT.md for executed checks. Phase 01 remains gated on explicit owner approval.

## Owner approval and Phase 01 baseline, 28 November 2026

The owner approved Phase 00, DEVELOPMENT_SETUP.md and PHASE_00_ARCHITECTURE.md.
PostgreSQL is now approved; select 18.7, a supported patched 18.x release compatible
with locked psycopg 3.3.9 and SQLAlchemy 2.1.9. Actual PostgreSQL integration and
migration tests are mandatory. No paid or remote production database will be created.
Sources: https://www.postgresql.org/support/versioning/ and
https://www.postgresql.org/about/news/postgresql-187-1712-1616-1520-1425-and-19-rc-2-released-3442/
and https://www.psycopg.org/install/.

OPEN-03 is resolved by the owner: 10B uses Reflective Do (`reflect`). The authoritative
V1.5 overrides receive an append-only clarification. Original source bytes and hashes
remain unchanged; preservation tests allow only an appended override section.
First-login ownership is expressly forbidden. Owner issuer/sub must be configured
explicitly; production Google configuration remains a later approval gate.
Phase 03 covers independent offline data operations; Phase 06 covers application
launch, service workers and installation. No other visual or product scope changes.
GitHub API confirmed Candycran/doable is public before further pushes; this is consistent
with the owner's earlier explicit instruction. Phase 00 will be committed, then Phase 01
will use a dedicated development branch.

## Phase 01 implementation decisions and evidence, 28 November 2026

- D01-01: PostgreSQL 18.7 selected and exercised as an actual loopback-only SCRAM-protected
  server. Docker failed locally; official portable EDB build 2 was verified against its
  published SHA-256. No remote instance, paid service or Windows PostgreSQL service created.
- D01-02: Keep runtime and migration roles separate. Explicit Alembic 0001; application
  startup does not create schema. Tests verify migrations, constraints and lack of app DDL privileges.
- D01-03: Narrow CRUD slice is owned, revisioned vision data. DELETE archives and retains
  history; If-Match/ETag with row locks prevents lost updates. Cycles/scoring remain Phase 02.
- D01-04: Google JS-callback flow uses an API-generated nonce and CSRF challenge. Server
  verification and explicit canonical issuer/sub allowlist are mandatory. Never first-login ownership.
  Raw tokens are not stored; session cookies rotate, expire and revoke. Default server session
  is eight hours. This does not select the future local vault auto-lock/recovery policy.
- D01-05: Exact origins/host checks, production HTTPS, bounded requests and DB-backed rate
  limits. Logout remains available under mutation throttling. Production provider/proxy/CSP
  and operational retention remain deployment decisions, not silently provisioned infrastructure.
- D01-06: Locked Starlette's test client requires httpx2; replace development httpx with
  exact httpx2 2.16.2. Runtime dependency versions remain unchanged. Source:
  https://starlette.dev/testclient/. Tests replace only Google certificate transport, not verification.
- D01-07: Final actual-PostgreSQL suite: 63 passed, zero skips/failures; lint/format/lock and
  dependency audit pass. See PHASE_01_REPORT.md for commands, failures corrected and limitations.
- Source control: Phase 00 commit 3c14f43 pushed after public visibility confirmation.
  Phase 01 remains local on phase-01-backend-foundation for owner review. Phase 02 not begun.

## Phase 02 execution engine, 28 November 2026

- D02-01: Owner approved Phase 01. Verified commit 313b5ae was merged into main and pushed
  after public visibility confirmation. Owner later pushed WIP checkpoint 39d1493 on
  phase-02-execution-engine. Continuation preserves that branch; no Phase 02 merge/push.
- D02-02: PostgreSQL 18.7 remains the real persistence/test baseline. Preserve migration 0002;
  migration 0003 adds habit date bounds/archive and stricter relationship, date and journal checks.
  Populated upgrade/downgrade tests prove the checkpoint transition without rewriting history.
- D02-03: Immutable confirmed occurrences and target snapshots; quota slots are explicitly
  numbered, with one stable activity identity per allocation. UUIDv5 canonical keys and namespace
  are documented in PHASE_02_BACKEND.md. No excess-quantity spillover or double credit.
- D02-04: Schedule versions append at future cycle-week boundaries and cannot affect confirmed
  weeks. Date windows can start/end inside a week; partial-week quotas retain their explicitly
  selected count. Pause/resume uses enabled versions; archive retains original commitments.
- D02-05: Plan revisions are reasoned future additions. No original denominator removal.
  Corrections preserve prior values and require reasons/If-Match. Archive is read-only and
  copying selected definitions copies no activity, outcome, check-in, plan or review history.
- D02-06: Six-place decimal measurement strings, Python Decimal and TypeScript BigInt thresholds.
  Scores use unrounded aggregate counts. Elapsed days, outcomes and execution remain distinct.
  Empty commitments are Not scored; check-ins, extras and reset reflection do not contribute.
- D02-07: One typed journal table stores separate morning/evening/note/review/retrospective rows.
  Database unique indexes enforce natural identities. PUT uses the existing owner/CSRF/origin/
  throttle protections; no alternate authentication or security bypass was introduced.
- D02-08: Descriptive energy groups require seven paired morning-rating/daily-score dates.
  Scheduled-occurrence streaks are labelled separately from calendar-day streaks. No causal
  interpretation or synthetic release data. Detailed limitations are in the backend contract.
- D02-09: Final full database suite 133 passed; frontend suite 49 passed; 46 shared golden cases.
  See PHASE_02_REPORT.md for commands, dependency/build checks and security evidence.
- Phase 03 remains gated: independent encrypted local data operations, vault KDF/key wrapping,
  recovery and sync-conflict policy need owner approval. Phase 06 separately tests offline launch,
  service workers, installation and updates. All V1.5 visual and anti-vibe-coding rules remain.

## Phase 03A architecture proposal, 29 November 2026

- D03A-01: Owner approved Phase 02. Rechecked its implementation and security; committed
  797b72a (Complete Phase 02: 12-week execution engine), fast-forward merged main and pushed
  after confirming authorised public visibility. Remote main matched; created phase-03-offline-sync.
- D03A-02: Phase 03A is documentation and isolated synthetic feasibility only. Four design/test
  documents propose Dexie encrypted local records/outbox, server-readable sync, commit-ordered
  cursors, durable receipts, explicit conflict/dependency preservation and recovery compatibility.
- D03A-03: Passphrase/KDF/recovery, lock behaviour, late-offline declarations, conflict policy,
  device/session binding and minimal security-screen changes are proposals awaiting owner approval.
  They do not replace approved product or security rules until approved. See decisions A1-A8.
- D03A-04: Desktop Chromium/Firefox/WebKit each passed 16 isolated real-browser API checks.
  KDF measurements are desktop evidence only. Physical Android/iOS and production worker/CSP
  verification remain required. No application vault, sync, migration, service worker or UI built.
- D03A-05: Protected originals, all 54 views, fonts/icons/mascots and integrity hashes unchanged.
  Phase 03B is gated on explicit owner approval. No Phase 03 merge or Phase 04 work authorised.

## Phase 03A approval and Phase 03B.1 authorisation, 29 November 2026

- D03B-01: Owner approved A1-A8 with conditions recorded in V1.5_OVERRIDES.md. Strong passphrase,
  independent recovery, conditional Argon2id preference, no PIN/biometrics, explicit PBKDF2 profile.
- D03B-02: Nonces and encryption budgets must be reserved durably BEFORE encryption. Reservations
  survive abandoned work; record/audit/outbox still commit together in a later short transaction.
- D03B-03: Append requested mandatory stack clarification to AGENTS.md; extend prefix-preservation
  test to AGENTS.md without changing any original bytes or reference hashes.
- D03B-04: Late declaration uses a new superseding intent linked to original UUID; reconcile unknown
  server acceptance first. No submitted intent mutation, rewritten timestamp or denominator removal.
- D03B-05: Only B.1 authorised. B.2 domain, B.3 sync, B.4 combined acceptance have separate gates.
  OS/browser capability baseline is provisional; physical phones and installed PWA remain unverified.


## Phase 03B.1 implementation, 29 November 2026

- D03B-06: Phase 03A checkpoint 1b044d3 pushed to phase-03-offline-sync after public visibility
  confirmation and repository/history scans. Main remains 797b72a; no Phase 03 merge.
- D03B-07: Dexie 4.4.7 + hash-wasm 4.13.0 pinned, esbuild 0.28.2 development-only worker bundle.
  AES-256-GCM packets, Argon2id default, explicit PBKDF2, authenticated header/wrappers and
  recovery primitives implemented without product screens or Python API changes.
- D03B-08: Consolidate encrypted purposes in one packet table; encrypt outbox state rather than
  plaintext scheduling index. Pre-encryption nonce/budget reservations are durable and never reused.
- D03B-09: Worker termination, local/durable epoch fences, lock signalling and recovery reissue
  prevent stale writes/onboarding dead ends. Rotation retains old generations/wrappers; no cleanup
  or revocation-of-old-copies claim. Unknown schemas and corrupted staging fail closed.
- D03B-10: 73 browser scenarios passed (25 Chromium, 24 Firefox, 24 WebKit); CDP quota case is
  not applicable in Firefox/WebKit, whose real pressure tests remain outstanding. Antivirus
  injection in Firefox was blocked in test contexts without changing antivirus settings.
- D03B-11: Full actual-PostgreSQL suite 133 passed, frontend 49 passed. Physical Android/iOS,
  password-manager/Google/file-save UI and installed-PWA gates remain. Only B.1 completed;
  B.2 requires owner review. See PHASE_03B1_REPORT.md for exact evidence and limits.

## Phase 03B.2 implementation, 29 November 2026

- D03B-12: Owner approved B.1 checkpoint 7aa1bd8; confirmed local/remote development branch at that
  checkpoint, approved architecture ancestor 1b044d3 and main at Phase 02 checkpoint 797b72a before
  edits. Implement B.2 only; no Phase 03 merge, transport, enrolment or feature UI.
- D03B-13: Add typed local command/query services with fresh transient indexes inside the existing
  vault writer lock. Extend its transaction primitive minimally for atomic multi-record/audit/outbox/
  alias/receipt persistence, retaining pre-encryption reservations and epoch/CAS checks.
- D03B-14: Use random record packet addresses independent of domain IDs. Keep domain UUIDs, natural
  keys, relationships, dates, revisions, audit content and intent bodies encrypted. Preserve permitted
  opaque operation UUID/envelope metadata; no plaintext domain indexes or localStorage state.
- D03B-15: Use an encrypted vault-wide causal head plus explicit predecessors/parent dependencies.
  This conservatively orders offline mutations and can block unrelated later operations. B.3 must
  preserve rejected/conflicting parent and child records, and provide explicit audited resolution.
- D03B-16: Copy manifests contain fresh IDs, bounded immutable staging intents and a final digest;
  all local definitions/intents commit atomically. B.3 must assemble manifests without partial server
  copies and return accepted revisions for every affected entity. Never regenerate a committed manifest.
- D03B-17: Late declarations use a separate **supplemental** intent linked to the original UUID and
  digest, refining D03B-04's superseding wording. It asserts no server acceptance or replacement.
  All client timestamps remain untrusted; no rewritten intent, receipt time or denominator deletion.
- D03B-18: Canonical intent encoding is the Unicode-preserving, UTF-16-key-sorted safe-integer subset
  of RFC 8785. Decimal strings enforce Numeric(18,6) range/precision; negative zero is normalised.
  Shared explicit fixtures test Pydantic-backed validation, TypeScript validation, UUID bytes and
  actual PostgreSQL/browser lifecycle behaviour. Existing 46 calculation fixtures remain unchanged.
- D03B-19: Enrolment remains explicitly unbound, server revisions/mappings/receipts null. B.3 must bind
  transport/adoption evidence without rewriting these immutable intents. Local validation cannot
  prove remote ownership, cross-device uniqueness, server time or current remote revisions.
- D03B-20: Full-vault decrypted snapshots make validation consistent but need large-history/physical-
  phone profiling. Current browser tests prove independent data operations after loading/unlocking;
  they do not prove cold offline application launch, installation, mobile eviction or recovery UI.
  Keep these gates and non-destructive old-generation cleanup requirements open.
- D03B-21: B.2 verification: 209 actual-PostgreSQL/Python tests, 121 TypeScript tests, 24 distinct
  domain browser checks and all 73 B.1 browser regressions pass. Source/format/build/dependency,
  protected-reference and repository/history checks pass. Repository remains public as authorised;
  checkpoint only on phase-03-offline-sync. Await owner approval before B.3.

## Phase 03B.3 implementation, 3 December 2026

- D03B-22: Owner approved B.2 c08ce06 and authorised B.3 only. Initial working tree was clean;
  local/tracking/live development HEAD matched c08ce069bc4a51f8a79c1c38b71726e797c31d97;
  local/tracking/live main remained 797b72a5c389ddf6bbfb9676897d28599d513657. Approved 03A/B.1
  ancestors retained. Continue the public development branch; no main merge or B.4 completion claim.
- D03B-23: Add explicit non-destructive migration 0004 and twelve owned sync tables. Serialize every
  authoritative domain transaction with its owner row; direct Phase 01/02 writes also publish.
  Runtime session hooks reject unpublished ORM commits/bulk domain changes. Rate accounting ends
  before domain publication. Immutable receipts, submissions, aliases and feed evidence remain
  account-lifetime records. Temporary download jobs alone have bounded expiry/cleanup.
- D03B-24: Implement device credential/session binding, explicit unbound/restored adoption and recent
  reauthentication. Preserve original intent provenance and hashes. Server receives readable intents
  and domain values; local encryption is not E2EE. Production DB/backup encryption and retention
  remain deployment requirements. Device revocation cannot remotely erase an offline vault.
- D03B-25: Encrypt staged download pages, then atomically activate a complete validated generation
  and cursor. Receipt groups can update shadow state without advancing the pull cursor. Preserve
  newer local overlays, all rejected/conflicting intent evidence, and unresolved children. Leave old
  local generations intact; no destructive cleanup or final backup interface in this phase.
- D03B-26: Replace future vault-wide dependency heads with genuine entity/lifecycle dependencies and
  bounded immutable dependency-join trees. Existing B.2 edges/UUIDs/digests remain unchanged; only
  explicit reviewed new-UUID supersession can remove conservative dependencies from future work.
- D03B-27: New weekly confirmation hashes use decimal-canonical-v1; old intent hashing remains
  supported. Correct local archived-habit editing to reject all changes, matching the pre-existing
  Phase 02 database guard. Original 46 golden calculation fixtures and protected references unchanged.
- D03B-28: Late work without required evidence remains nonterminal awaiting declaration. Linked new
  supplemental evidence can precede acceptance of the exact original. Terminal receipts never change;
  later acceptance needs explicit new-UUID supersession. Client clock claims and actual server receive
  time are distinct. No denominator rewriting or automatic destructive conflict handling.
- D03B-29: Pre-feed confirmed commitments are published as an explicit initial baseline; retain all
  historical audits/scores rather than inventing missing original/additive feed classification. New
  additions retain separate membership. Exact copy manifests assemble and publish atomically.
- D03B-30: Full evidence, corrections and limitations are recorded in PHASE_03B3_REPORT.md. B.4 still
  owns the combined acceptance matrix. Physical Android/iOS, minimum hardware, maximum-size memory,
  cold offline launch/installation, production security and final backup/recovery remain open gates.

### B.3 verification corrections, 4 December 2026

- D03B-31: Audit patched existing tooling overrides to cross-spawn 7.1.2 and minimatch 11.0.10;
  Expo compatibility required exact Expo 58.1.1 / Router 58.0.34 patches and compatible transitive
  lock updates. The mandated application stack, Dexie/hash-wasm and Python lock remain unchanged.
- D03B-32: WebKit profiling justified one authenticated encrypted packet per bounded sync page,
  retaining earlier single-event staging compatibility. Preserve count/ordinal/digest validation,
  owner/epoch fencing and atomic activation; no vault/worker/nonce algorithm changes or old-data purge.
- D03B-33: Test workloads now include real browser interactions between simulated weeks and fresh
  synthetic signed-owner authentication before recent-auth-only actions. Keep production inactivity
  and recent-login policies unchanged; record earlier failures and final reruns honestly.

### B.3 evidence reconciliation, 10 December 2026

- D03B-34: Resume clean local/remote WIP 8e9ceb9 and preserve its implementation. Saved final evidence
  confirms 254 PostgreSQL/Python, 125 TypeScript, 73 vault, 24 offline-domain and 45 sync browser
  scenario passes. Reuse unchanged suites; preserve machine-readable results and source hashes in
  docs/verification/PHASE_03B3_RESULTS.json. Fresh foundation tests and dependency audits pass.
- D03B-35: D03B-27's archived-habit restriction conflicts with the description-correction allowance
  in the approved B.2 report. Phase 02 migration 0003 rejects all archived-habit updates. Requested
  explicit owner resolution before declaring B.3 complete; application behaviour remains unchanged.
- D03B-36: Owner explicitly resolved D03B-35 on 10 December: archived habits remain entirely read-only
  even while their parent cycle is editable. Preserve migration 0003 and current B.3 validation and
  behaviour. Correct the B.2 report's contradictory allowance; no new migration is authorised or
  needed. Keep historical commitments, activity records, audit evidence and execution scores intact.
  Add a focused direct-API/sync PostgreSQL regression; reuse full evidence for unchanged application
  code and the existing three-engine local rejection test.

## Phase 03B.4 integration, 11 December 2026

- D03B-37: Owner approved B.3 def9621 and authorised combined B.4 acceptance only, including
  incremental commits/pushes to phase-03-offline-sync. Preserve main, all protected assets,
  the approved stack, archive semantics and physical-device/Phase 06 gates.
- D03B-38: Competing weekly plans select one plan's immutable occurrence membership in the
  active local projection. Rejected/superseded encrypted records and intent/history remain
  available; never union competing denominators or delete losing evidence.
- D03B-39: A locally blocked original may be unknown to the server. Before reviewed
  supersession, reconcile its receipt and, if necessary, submit its unchanged original body
  through normal authentication/validation. Retain immutable IDs/digests and count that
  request within the coordinator's bounded upload pass. Accepted work cannot be superseded
  into duplicate credit.
- D03B-40: Exact snapshot byte accounting includes canonical array delimiters correctly;
  close server-side streaming results on rejection. Bound cumulative staged client bytes
  before another page commits, retaining final digest/schema/relationship validation and
  atomic activation. B.4 measurements and final evidence remain in PHASE_03B4_REPORT.md.
- D03B-41: The maximum-size baseline exposed repeated full staged-shadow decryption per
  page. Add encrypted per-stage page metadata and optional opaque packet-address selection
  within the existing vault transaction API. Preserve the same authenticated packet checks,
  writer lock, nonce reservation, epoch/header fencing and atomic commits; no plaintext
  domain index, persistent plaintext/key cache, old-data cleanup or cryptographic change.
  Legacy stages remain readable. Final activation still validates complete content and
  relationships. Performance and security regressions must pass before B.4 acceptance.
- D03B-42: Expo's compatibility check required exact Expo 58.1.2, Router 58.0.35,
  React Native 0.88.2 and Screens 4.31.0 on 11 December. On resumption on 14 December,
  its updated supported-version list requires Expo 58.1.3 and Router 58.1.0. Verify peer
  compatibility and pin only those existing dependencies. Dexie/hash-wasm, cryptographic
  algorithms and the Python lock remain unchanged. Recheck audit, build and compatibility;
  compare compiled vault/sync bundles and source hashes before reusing browser evidence
  from the framework-only refresh. Never suppress dependency validation to obtain a pass.
- D03B-43: Combined tests must explicitly passphrase-unlock a device left idle while another
  device runs a lengthy scenario. The observed WebKit `locked` outcome was the enforced
  five-minute policy, not permission to extend it. Test-driver interaction applies only
  while actively operating the tested device; returning-device unlock uses the real vault.
- D03B-44: Preserve incremental checkpoint e13f1c5 on phase-03-offline-sync. Automatic approval
  review hit a usage limit on 11 December before final regression commands executed; owner
  resumed on 14 December. Keep diagnostic runs separate from final-source evidence and
  record bounded test timeouts. Main and all later-phase gates remain unchanged.
- D03B-45: Retain complete per-engine results from the interrupted B.4 run when
  implementation, compiled test runtime and relevant dependencies match. Resume
  only missing cases with the existing per-case bound. Add one Chromium regression
  combining an actual committed activity, repeated receipt throttling, two browser
  restarts and exact replay to verify one credit on both devices and the server.
- D03B-46: The WebKit twelve-week run reached the 2,400-second case limit. A
  local measurement of 128 encrypted 1,000-character drafts took 1,962 and 1,950 ms
  waiting per packet, 124 ms with 16 requests queued and 78 ms with 32 queued.
  Queue up to 32 existing open calls or 512 KiB of ciphertext per batch. The worker
  remains serial, authenticates every packet and retains the same keys and algorithms.
  Check the lock epoch before dispatch and after settlement. Preserve order and abort
  before planning on any failed packet. No cache, policy or transaction change.
  A new damaged-packet regression passes in all three engines. Retain all 253
  unaffected Python/PostgreSQL results and rerun the browser consumers of this change.

## Phase 03B.4 desktop acceptance, 15 December 2026

- D03B-47: After two WebKit load failures at maximum bootstrap, reuse the
  validated canonical event bytes for the exact array size and SHA-256 of
  the sorted snapshot. Retain the delimiters, owner lock, per-event validation,
  64 MiB cumulative limit, immutable materialisation and single transaction.
  This avoids repeated full-array encoding. The wire contract is unchanged.
- D03B-48: Record desktop acceptance against `f70a35d`. Replace all 43 sync
  server and 16 embedded-browser pytest results after the change. Preserve
  the other 210 applicable results and the earlier failure record in
  [the report](PHASE_03B4_REPORT.md). Maximum-history latency and memory
  remain release risks. Keep archive immutability, all security controls and
  physical-device and deployment gates. Stop for owner review.

## Phase 04A, 15 December 2026

- D04A-01: Owner approved Phase 03 desktop and functional acceptance. Fast-forwarded
  main from 797b72a to 86d9185 and branched phase-04-core-mobile-ui from there.
  Physical, performance and release gates remain open.
- D04A-02: Use the existing Expo Web stack, local fonts, approved SVG geometry
  and byte-identical walk/sit assets. Guard private routes using the in-memory
  vault session. Explicit development states replace unimplemented tab content.
  Authorised security changes supersede PIN examples and install claims.
- D04A-03: Google is for server access only. First setup checks the owner session.
  Keep recovery-kit verification local. Bind devices explicitly and show initial
  snapshot readiness separately from application availability. Locking clears
  transient inputs and closes sync. Server sign-out also locks, preserves encrypted
  work and does not revoke a device or erase local data.
- D04A-04: [Phase 04B](PHASE_04B_GATE.md) must address retained-history cost,
  snapshot latency and memory before daily execution interfaces. Keep all
  Phase 06 work separate. Stop at 04A for owner review.

## Phase 04B, 17 December 2026

- D04B-01 Keep the existing vault format. Decode canonical lowercase hex
  without per-byte matches. A serial worker request may open up to 32 packets
  and 512 KiB of ciphertext from one vault, key, purpose and generation.
  Derive the same non-extractable purpose key once per batch and authenticate
  each packet independently. No plaintext or key cache survives a request.
- D04B-02 Store optional page ranges inside the encrypted activation only
  after validation of the full generation. Resolve aliases and page addresses
  under the existing writer lock. A missing selected page fails the transaction.
  Older and highly fragmented generations retain the full scan. Keep full
  reconciliation, receipt, history and conflict checks.
- D04B-03 Share a single daily projection between cycle score and today's data.
  Navigation has no dependency on the full history query. Keep snapshot and
  group limits, atomic commits, durable nonce reservations and lock fencing.
- D04B-04 Align the existing Expo and Router pins to 58.1.4 and 58.1.1 after
  the SDK compatibility check flagged the previous patches. The compiled
  vault worker and synthetic test client remained byte-identical.
- D04B-05 Keep the checkpoint open for owner review. WebKit daily writes
  exceeded the 1 s p95 goal under isolation and the 113-operation run took
  1188.06 s with competing load. Follow the focused investigation in
  [the report](PHASE_04B_REPORT.md) before closing the performance gate.
- D04B-06 After approval of `1fc2fcf`, charge every nonce attempt inside the
  existing durable reservation transaction. Insert new packets with a unique
  key check and authenticate existing packets before revision-checked updates.
  Read full shadow ranges in bounded groups and keep sparse reads exact.
- D04B-07 The isolated WebKit daily and receipt recovery runs satisfy the
  desktop gate. Retain the prior measurements for comparison. Keep memory
  pressure, input latency and physical devices at the release gate. The test
  harness honours observed server backoff with the same 12-attempt cap.
  Stop for owner review before any Phase 04C work.

## Phase 04C daily execution

- D04C-01 The owner approved 04B at `07501b6`. Home and Today use a single
  authenticated daily view and the existing local commands. Calendar progress,
  dated completions and weekly execution have distinct labels. A flexible
  session affects its week. Journals have no execution credit.
- D04C-02 Undo prepares a zero-value correction for review. Saving needs a
  reason and the current revision. No commitment or log is deleted. The UI
  reports local success only after the transaction and keeps sync status separate.
- D04C-03 The three 09D sleep choices map to 1, 3 and 5 on the domain scale.
  Existing intermediate ratings stay visible and unchanged until explicitly
  replaced. 10B uses static Reflective Do per OPEN-03. 08C omits the creation
  action until habit planning is implemented. The release gates from 04B remain.

## Phase 04D first use and core acceptance

- D04D-01 Owner approved 04C at `d8bc981`. After enrolment and snapshot
  activation, continue through 04A–06B. Returning owners with an active
  cycle go to Home. An unlocked owner can resume a saved draft. Expired
  drafts remain stored and do not prevent fresh setup.
- D04D-02 Get started opens vision entry. Skip introduction goes directly
  to cycle details, with Back available for vision. The cycle command
  accepts a nullable vision link and snapshots the chosen vision. Resume
  uses committed vault records. Unsaved field values clear on lock.
- D04D-03 The draft uses the device time zone by default and accepts an
  explicit zone before saving. Dates and zone are fixed on draft creation.
  Use the four 05A markers and five 05B identities. The review uses the
  chosen static identity. No example goals, schedules or commitments.
- D04D-04 Initial goal entry supports the one-to-five start requirement.
  No weekly commitments are confirmed during onboarding. Management,
  lead actions and planning stay in Phase 05 pending separate approval.

## Phase 05A planning

- D05A-01 Link Week 1 lead actions during draft setup. Active-cycle
  schedule changes are prospective. Archived habits remain read-only.
- D05A-02 Confirm the reviewed proposal under the local writer guard.
  One-off additions remain visibly unsaved until confirmation. Subsequent
  revisions require a reason and can only add future commitments.
- D05A-03 Measured activity check controls open recording. Keep daily detail
  on row titles and show a receipt only after durable local success.
  Goal outcomes and check-ins remain separate from execution.

## Phase 05 integration

- D05-01 Weekly reviews use the existing revisioned journal. Show the
  original commitments alongside supplements and correction reasons.
  Unscored weeks stay distinct from zero completion. Weekly filters use
  cycle-local boundaries. Energy summaries require seven paired days.
- D05-02 Ending a cycle requires an explicit reason. Save the retrospective
  before separate archive confirmation so that a failed archive can be
  retried without losing the reflection. Reset weeks remain unscored.
  The optional cycle CSV is a plaintext report. Encrypted backup, restore
  and the application update flow remain in Phase 06.
- D05-03 Use the seven approved GIFs once per event, including dashboard
  entry and opening a proposed weekly plan. Honour reduced motion, hidden
  documents and asset errors with the approved static art. Keep 10B static.
- D05-04 Only present server or local selection for comparable simple
  edits. Require a reason and queue a new resolution intent. Preserve
  complex conflicts and blocked children for separate review.
- D05-05 GHSA-rwwr-mcmf-whxp remains a release blocker. Retain the approved
  SDK and lockfile pending compatible upstream remediation. See
  [the dependency review](PHASE_05_DEPENDENCIES.md).

## Phase 06 · Packaging and recovery

- D06-01 supersedes D05-05 for the pinned tree. The 23 December structured
  range excludes plist 3.1.1. The installed parser path and fresh clean
  npm audit support closing this specific blocker. Recheck before release.
- D06-02 Package only the public Expo shell, bundled assets and crypto worker.
  Verify the allowlist by hash. Let the browser activate a compatible build
  after controlled clients close. Incompatible releases need separate migration
  evidence. The service worker has no role in opening the vault or syncing.
- D06-03 Use the recovery-kit option of DoableBackup/1. Require the original
  kit for every export and import. Preserve existing vaults intact. Stage under
  new keys with an authenticated incomplete header until readback and explicit
  new-kit confirmation. A failed restore can restart from the original files.
- D06-04 A fresh Google session and explicit owner consent are required to
  link restored work. Query receipts first. The owner approved a narrow
  exception for an individual OPERATION_ADOPTION_REQUIRED denial (403).
  Authorise that exact digest and provenance via the audited adoption endpoint,
  then require a second receipt query. Never resubmit a known activity.
  Unknown operations still require explicit adoption. Other denials stop sync.
- D06-05 Keep preferences in encrypted local control records. Auto-lock may
  shorten the five-minute limit. Motion can only reduce device preferences.
  Time-zone defaults apply to new cycles. Check-in times are informational.
  Execution target and existing cycle history stay unchanged.

## Phase 07 · Release readiness

- D07-01 Applied only the three SDK 58 direct patch updates on the Phase 06
  branch. The original approved tree is retained in history. Merge PR #3
  includes the compatibility fix. No advisory exclusions or new direct dependencies.
- D07-02 Use one same-origin production FastAPI factory for the existing API
  and a verified, read-only Expo export. The release factory validates the
  generated manifest before serving, keeps API no-store controls separate
  and never maps a request path to a filesystem path. TLS termination and
  managed PostgreSQL remain unprovisioned. See the [runbook](../deploy/README.md).
- D07-03 Keep the D06-04 receipt exception narrow. Test missing consent,
  elapsed recent-auth windows, the exact receipt re-query and repeated
  import of an older cut without a duplicate upload. Owner reassignment
  and automatic provenance substitution remain prohibited.
- D07-04 Physical installation, hosted checks, live identity, retention and
  infrastructure approval are pending. The release checkpoint authorises
  no production access, release tag, cost, public deployment or main merge.
- D07-05 Continue from `59a7365` with separate [phone evidence](PHASE_07_PHONE_CHECKLIST.md)
  for each platform. Retain the initial failed run and the targeted recovery
  in the [release matrix](PHASE_07_REPORT.md). The [staging trial](../deploy/PHASE_07_STAGING_PROPOSAL.md)
  and [PR controls](PHASE_07_PR_CHECKS.md) are proposals awaiting owner approval.
