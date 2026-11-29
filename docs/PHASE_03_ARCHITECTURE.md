# Phase 03A: proposed offline architecture

Status: **design for owner approval, not implemented**. Prepared 28 November 2026.
Phase 03B must not start until the decisions below are approved. The original Phase 03 prompt
requests implementation; the owner's newer Phase 03A instruction explicitly limits this checkpoint
to architecture and isolated feasibility tests. No production schema or application dependency changes.

Companion designs: [vault security](VAULT_SECURITY_DESIGN.md), [sync protocol](SYNC_PROTOCOL.md),
[test plan and evidence](PHASE_03_TEST_PLAN.md). The approved Phase 02 contracts remain authoritative
unless an explicitly proposed extension below is approved. V1.5 overrides continue to control visuals.

## Approved checkpoint and verification

Reviewed all pending Phase 02 code, migration, tests, tooling and documentation. Reran:

- Actual PostgreSQL 18.7 full suite: **133 passed**, including all 63 Phase 00/01 regressions,
  migrations and twelve-week scenario; 61.42 seconds in this checkpoint run.
- Frontend type check; **49 tests passed**; domain formatter; Expo dependency compatibility;
  Expo Doctor **20/20**; static web build; Python Ruff lint/format and frozen lock validation.
- Python dependency audit: no known vulnerabilities; npm audit: zero vulnerabilities.
- Candidate scan: **226 files, zero findings**; reachable history scan: **258 blobs, zero findings**
  before the checkpoint. Hash preservation tests passed. Review found only synthetic test records,
  empty tracked environment templates, no credentials/private identifiers/personal records/database
  contents. Generated PostgreSQL credentials and test databases remain ignored under tmp/.

GitHub API confirmed `Candycran/doable` remains public as authorised. Created commit
`797b72a5c389ddf6bbfb9676897d28599d513657`, **Complete Phase 02: 12-week execution engine**,
fast-forwarded main and pushed it. Remote main hash matched. Created `phase-03-offline-sync`.
Phase 03A files remain on that branch; no Phase 03 merge/push is implied by this design review.

## Runtime boundaries and data flow

The phone runs the Expo/React Native Web static application, TypeScript domain services and a
dedicated crypto worker. Dexie wraps actual browser IndexedDB. Python/FastAPI/PostgreSQL remain
the authoritative server. No Node application backend, Dexie Cloud, paid service, external analytics,
remote font dependency or mandatory desktop process is introduced.

```mermaid
flowchart LR
  UI[Approved React Native Web views] --> Commands[Local domain commands and validation]
  Commands --> Worker[In-memory crypto worker]
  Worker --> Seal[Prepare authenticated encrypted record and operation]
  Seal --> TX[Short Dexie transaction with revision check]
  TX --> DB[(IndexedDB ciphertext and pending operations)]
  TX --> Saved[Saved on device after commit]
  DB --> Worker
  Worker --> Sync[Unlocked authenticated sync coordinator]
  Sync -->|HTTPS, owner cookie and CSRF| API[Python domain and sync services]
  API --> PG[(PostgreSQL records, receipts and ordered changes)]
  PG --> Sync
  Sync --> TX
```

Local unlock never grants server permission; Google session expiry never invalidates the local
passphrase. No private API responses enter HTTP/service-worker caches. The coordinator decrypts
outgoing operations only while unlocked and sends their domain plaintext over HTTPS; this is
**local at-rest encryption, not end-to-end encryption**. The server can read synced records.

Phase 03B tests local operations with the already-loaded application and the API unreachable.
Reliable cold launch without network needs Phase 06 shell/service-worker/cache installation.
Do not label the product offline-ready merely because IndexedDB and crypto work.

## Independent local domain layer

Keep the existing pure TypeScript calculations and 46 golden cases. Add a command layer returning
validated next-state records, immutable operation intent and audit entries before encryption.
It must not call fetch, Python, Google or a desktop process to complete a local command.

| Offline operation | Additional local validation/lifecycle work for Phase 03B |
| --- | --- |
| Vision and annual direction | Phase 01 field bounds, partial edits, archive and vision-revision snapshots; local UUID alias until server mapping |
| Cycle creation/management | 84 inclusive days, timezone validation, five identities/palette; draft/active/review/archive transitions, local one-active-cycle index and vision snapshot |
| Goals/outcomes | Local five-active-goal transaction constraint, cycle ownership/date bounds, exact decimal baseline/target; separate outcome revision history |
| Habits/schedules | Primary-goal membership, target/unit rules, date bounds, monotonically increasing effective weeks, pauses/archive; preserve confirmed versions |
| Weekly planning | Generate exact Phase 02 canonical keys and UUIDv5 identifiers, preview fingerprints, freeze targets/dates; reasoned future additions, no denominator deletion |
| Activities/corrections | Stable activity UUID/slot allocation, local-date/range checks, duplicate prevention, decimal thresholds, correction reasons and immutable snapshots |
| Morning/evening/notes | Unique natural keys, separate bounded typed forms, local UUIDs and optimistic revisions; no score changes |
| Weekly review/retrospective | Week/lifecycle bounds and unique natural keys; drafts, edits and audit reasons retained; reset reflection outside score |
| Insights/history | Port outcome progress, scheduled streaks, weekday groups and seven-pair descriptive energy logic; derive from local effective state, not server requests |
| Archive/copy | Read-only archive, preserve all original commitments; generate fresh definition IDs, never copy completions/outcomes/reviews |

New shared validation fixtures must cover Python schemas and local TypeScript validators as well
as calculations: decimal syntax/precision, unknown fields, dates, Unicode lengths, lists, enums,
state transitions, uniqueness, quota allocation and record relationships. No floating-point storage
of measurements. Calendar/timezone and server-schema versions travel with each command.
Python validation remains authoritative for cross-device state, owner identity and persistent limits.

Local validation uses the last accepted server shadow plus pending local intents. It can guarantee
consistency only within this vault. Two disconnected phones can each validly create an active cycle
or fifth goal. Both local drafts survive; the server accepts at most one conflicting operation and
returns a recoverable conflict/rejection for the other. Never promise global offline uniqueness.

### Time-sensitive offline submissions: explicit proposed extension

Phase 02 checks confirmation and schedule changes against server today. A valid offline week may
arrive days later; the server cannot prove the user's offline clock or original entry time. Proposed
Phase 03B policy: retain UTC client-recorded time, explicit cycle local date, last-seen server cursor
and clock-offset observations as **untrusted evidence**. Late week confirmation/schedule intent
requires an explicit reason and a visible `late_offline_declaration` audit flag, then the server
revalidates the complete locked snapshot. It cannot overwrite any existing different confirmation.
Never silently rewrite a late action as having been confirmed on time. Server receipt time is separate.
If this policy is not approved, late operations remain reviewable blocked records under Phase 02's
strict rule. This decision is required to make independent offline planning reconcile usefully.

## Proposed IndexedDB schema v1

One opaque vault UUID per device/browser-origin enrolment. Do not name a database after an email,
Google sub or person. Proposed database name: `doable-vault-<random-uuid>`. One supported vault
per origin initially; changing account never silently rebinds it. All business fields, dates, note
text, natural keys, relationship IDs, server cursor and owner binding are encrypted.

Illustrative Dexie declarations, **not application code**:

```text
meta:          &key
records:       &[generation+localId], generation, partition
serverShadow:  &[generation+localId], generation
outbox:        &operationId, [generation+state], generation
conflicts:     &conflictId, generation
aliases:       &localId, generation
history:       &historyId, generation
staging:       &[jobId+pageId], jobId
nonceUse:      &[keyId+nonce]
```

| Store | Stored contents and permitted plaintext |
| --- | --- |
| meta | Vault format, schema version, random vault ID, active generation, key IDs, salts/KDF parameters/wrapped root-key envelopes; untrusted lock epoch. Encrypted control packet contains device ID, owner binding, applied cursor, dirty counts and migration checkpoint |
| records | Encrypted effective domain record; plaintext random localId, opaque generation/partition, envelope version/keyId/nonce/ciphertext. No date/title/entity-type index |
| serverShadow | Encrypted last accepted snapshot and server revision, separate from pending local projection |
| outbox | Plain opaque operationId, generation and coarse scheduling state only; encrypted immutable intent, device/entity/type/base revision/dependencies, schema version and mutable delivery evidence |
| conflicts | Encrypted base/local/server snapshots, reasons and dependency graph, linked to pending operations |
| aliases | Encrypted local UUID ↔ canonical server UUID/natural-key association; localId is the only key |
| history | Encrypted local audits, server audits and explicit resolution/supersession decisions |
| staging | Encrypted bootstrap/change-group/migration/restore pages not visible until validated and activated |
| nonceUse | Unique keyId/nonce reservations committed with encrypted packets; no secret key material |

`partition` is a random bucket identifier resolved through an encrypted catalog, not a cycle date
or human label. It leaks grouping/size; omit unnecessary partitions initially. Build semantic indexes
in memory after unlock; evaluate memory/latency with realistic synthetic history before adding any
plaintext or deterministic encrypted index. Exported server IDs never become unauthenticated authority.

Envelope metadata is authenticated as described in the vault design. Plain outbox state is a lookup
hint, verified against the encrypted state before action. Tampering may cause denial of service but
must not authorize a mutation. No credentials, raw keys or private records in localStorage,
AsyncStorage, logs, crash telemetry, URLs or browser cache.

## Atomic command/save protocol

1. Obtain exclusive Web Lock `doable:<vaultId>:writer`; read current generation, lock epoch and
   relevant encrypted records in a short readonly transaction. Unlock/decrypt outside it.
2. Validate command and all parent/uniqueness constraints against local state. Allocate UUIDs once.
   Prepare record, audit, alias and outbox projections with expected local revisions and control version.
3. Reserve encryption-attempt budget in a short metadata-only transaction (unused reservations may
   remain consumed after failure). Encrypt all packets through the worker **before** the domain
   readwrite transaction. Network, KDF and
   Web Crypto promises must not run inside Dexie transactions: unrelated awaits can auto-commit them.
   This is a Dexie/IndexedDB lifetime constraint, not a performance preference.
4. Open one readwrite transaction across affected stores, control and nonceUse. Recheck generation,
   lock epoch, expected local revisions and natural-key/parent state. Reserve nonces and write all
   packets, history and encrypted operation queue together. Any failure aborts the whole transaction.
5. Await transaction completion before saying **Saved on device** or updating the durable UI state.
   Quota/disk/constraint errors keep the form/draft in memory and show not saved; never report success.
6. On CAS conflict, discard prepared ciphertext, reread and revalidate. Re-encrypt with fresh nonces.
   Retain the same logical operation UUID only if its immutable intent is unchanged. Signal other tabs
   to invalidate their caches; do not transmit plaintext/key material via BroadcastChannel.

Dexie documentation explicitly warns about unrelated async work during transactions:
[transaction lifetime](https://dexie.org/docs/Dexie/Dexie.transaction()). The isolated probe reproduces
the failure; it is not a prototype vault. Successful IndexedDB commit establishes browser-level
transaction completion, not immunity from physical disk failure, browser deletion or eviction.

## Identity and revisions before first sync

Preserve namespace `103a989a-5338-4c7d-8499-09e1ecdd762f` and exact Phase 02 UUIDv5 names:
`cycle_uuid:week:N` and `cycle_uuid:habit_uuid:effective_week:cycle_week:day:YYYY-MM-DD`
or `...:slot:N`. UUIDv5's SHA-1 is used only for deterministic naming, never for password security.
Add byte-level Python/TypeScript UUID fixtures, including lowercase canonical UUID text and UTF-8.

Client-assigned UUIDs remain canonical for cycles/goals/habits/schedules/one-offs/activities/outcomes.
Vision creation and journal creation currently assign server IDs. Give them random local UUID aliases;
operations refer to `local_ref` until a receipt returns a mapping. Do not invent numeric server
revisions: keep `serverRevision: null`, `localRevision: 1..n`, and an explicit create dependency.
Journal intent also carries its encrypted natural key: owner/date/period, cycle/week or cycle
retrospective. Concurrent first creation with a different value is a conflict, not a successful merge.

After acceptance, apply mappings atomically to alias records, server shadows and queued dependency
bindings. Preserve immutable operation intent and local IDs; resolve transport references through the
mapping, not by rewriting historical payloads. Every dependent operation records either an accepted
base revision or `base_from_operation: <predecessor UUID>`. One entity's edits form an ordered chain.
A later edit never silently overwrites an earlier in-flight body. See protocol for receipt validation.

Example offline chain: cycle create → goal create → habit+schedule create → week confirm → activity
log → activity correction. Journal creation can run after cycle creation; editing that journal waits
for its mapping/revision. Cycle copy needs one frozen manifest of fresh IDs for the copied definitions;
the server must accept that manifest in sync rather than generating new child IDs on every retry.
Unsupported or rejected parents leave descendants encrypted, visible and blocked until resolution.

## Device/account lifecycle

| Action | Local effect | Server effect and limits |
| --- | --- | --- |
| Lock vault | Clear plaintext caches/forms, terminate worker, drop keys; retain ciphertext and queue | None; cookie may remain valid but coordinator cannot use locked records |
| Sign out | Stop sync, warn with pending count, propose also locking locally; never erase | Existing CSRF-protected logout revokes session. Offline sign-out cannot contact server: mark revocation pending and say so |
| Reauthenticate | Preserve local state; obtain fresh CSRF token in memory | Same Phase 01 verified Google flow/explicit owner; owner-binding mismatch stops sync |
| Change passphrase | Rewrap same random data key after verifying old passphrase or recovery key; atomic header swap | No Google/password change; no record upload necessary |
| Enrol another phone | New local key, passphrase, recovery kit and random device ID; authorised initial download | New owner-bound device registration; no copying browser cookies or device credentials |
| Revoke device | Revoked phone retains any offline local data it already has | Stop future sync/enrolment credentials and device-bound sessions once server receives revocation; other devices unaffected |
| Erase local data | Explicit destructive confirmation, pending-data warning and backup option; delete this vault only | No implicit server deletion, revocation or remote wipe; requires separate actions |
| Recover synced data | New empty vault/key and authorised download into staging | Owner session and new enrolment required; server has accepted records only |
| Recover unsynced backup | Verify/decrypt complete backup offline, restore into new local generation/key without replaying accepted operations blindly | Check receipts when authorised; pending/rejected/conflict records remain recoverable |

A server cannot immediately erase or revoke decryption on an unlocked disconnected phone. Device ID
is not a credential; enrolment uses an additional server-bound random device secret stored encrypted
locally, used only alongside the owner session/CSRF. The protocol describes rotation/re-enrolment.

## Dependencies, visuals and owner decisions

Candidates verified from npm metadata on 28 November 2026: **Dexie 4.4.7** (Apache-2.0),
**hash-wasm 4.13.0** (MIT) for Argon2id feasibility. Both are installed only in ignored tmp/.
Propose Dexie as requested; propose hash-wasm only after crypto review and phone profiling.
Phase 03B pins approved exact versions and integrity hashes in the application lockfile, vendors
WASM locally, audits package scripts/transitives and verifies CSP/worker bundling. No runtime CDN,
Dexie Cloud or extra cryptographic primitives. Existing Playwright tests actual browser engines.
Web Crypto remains native; proposed KDF policy and measured results are in VAULT_SECURITY_DESIGN.md.

Owner decisions required before Phase 03B:

| ID | Proposed decision |
| --- | --- |
| A1 | Strong passphrase only initially; no short-PIN or biometric quick unlock. Argon2id 64 MiB/t3/p1 candidate; approve phone profiling and explicit PBKDF2 fallback policy |
| A2 | Random 256-bit separate recovery key; confirm saved recovery kit before claiming recoverable enrolment. Recovery is device-vault specific |
| A3 | Five-minute visible inactivity auto-lock; immediate lock on background/pagehide and explicit lock across tabs. Unsaved forms must be committed encrypted as drafts or clearly reported unsaved |
| A4 | Accept the explicit, audited late-offline declaration policy above; otherwise retain strict rejection with recoverable drafts |
| A5 | Conflict handling: retain base/local/server and blocked children; explicit reviewed resolutions with required reasons, never automatic last-write-wins |
| A6 | Accept server-readable synced data and local encryption, not E2EE. Device revocation cannot erase an offline copy |
| A7 | Approve the minimal screen changes in the vault design, especially 02B, 03A, 18B and 24B; originals/hashes stay protected |
| A8 | Identify target Android/iPhone models and supported browser/OS versions for KDF, memory, background lock, persistence and recovery testing |

All 54 references, fonts, custom SVGs, colours, five tabs, mascot placement and anti-vibe-coding
rules remain. Reflective Do for 10B and exact tagline "Turning your plans into habits." remain.
No feature screen, service worker, install flow or final backup interface is implemented in 03A.

## Guarantees and limits

With supported browser APIs, honest application code and successful transactions: encrypt stored
private records, atomically retain local record+intent, preserve identity on retries, enforce local
constraints, and reconcile without silent overwrite. Server transactions enforce global constraints
and durable idempotency. Authenticated encryption detects modified packets and wrong keys.

Cannot guarantee: browser storage permanence; immediate remote wipe; trustworthy offline clock;
hardware-backed Web Crypto key storage; secrecy from active XSS/extensions/compromised OS or a
malicious served application; physical-power-loss durability from a commit event; recognition of
complete rollback/deletion of an offline vault; recovery without an available key/data copy; final
global acceptance of disconnected edits. The proposed test plan distinguishes each boundary.
