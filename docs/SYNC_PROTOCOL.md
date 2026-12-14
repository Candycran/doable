# Proposed Phase 03 synchronisation protocol v1

**Implementation status, 3 December 2026:** B.3 implements the v1 services described in the
implementation addendum below. The original design text is retained as the approval baseline;
the addendum records concrete names, bounds and compatibility decisions. B.4 is a separate gate.

**Design only; no endpoints or migrations implemented in Phase 03A.** Prepared 28 November 2026.
This extends, rather than replaces, Phase 01 owner authentication and Phase 02 domain rules.
The offline architecture and vault design define local encryption; sync receives server-readable
domain values over HTTPS. Explicit owner approval is required before Phase 03B.

## Invariants

1. Every request independently verifies the existing unexpired/unrevoked owner session. All unsafe
   requests additionally enforce exact Origin and session CSRF. A device identifier never authenticates
   an account. Google verification and explicit issuer/sub owner allowlist remain unchanged.
2. A logical operation UUID has one immutable canonical intent. A successful replay returns its
   committed receipt, not another domain mutation. Same UUID with different intent is a conflict.
3. Record revisions, domain changes, audit history, operation receipt and change-group publication
   commit in the **same PostgreSQL transaction**. No success acknowledgement before commit.
4. Applied local server state, aliases, receipt evidence and applied cursor commit together. Local
   pending intent is not overwritten by incoming server state.
5. Cursor order follows committed publication order. Ordinary sequence allocation is insufficient.
6. No silent last-write-wins, child deletion, rebinding of an activity to another quota slot, removal
   of confirmed denominators or automatic owner/device re-enrolment after rejection.

## Enrolment and authorisation

Initial online Google sign-in follows Phase 01. `POST /api/v1/sync/devices` requires a recent verified
login (propose five minutes), existing cookie/Origin/CSRF and an explicit enrolment action. Register
a cryptographically random device UUID and separate random 256-bit device secret. Server stores
only an HMAC/hash of that secret; return it once through HTTPS/no-store. Store it encrypted inside
the local vault, never in localStorage, URLs, logs or a readable cookie. Owner binding is an opaque
server account UUID, not email; it prevents importing another account's server state into this vault.

Sync requests provide device UUID and secret headers **in addition to** the owner session. Resolve
the registered owner/device relationship server-side and check revocation on every request. Bind
the active auth session to the device on enrolment/resumption. Device revocation revokes its bound
sessions and sync secret transactionally. Authentication endpoints still require no unlocked vault;
enrolled app sync additionally needs its encrypted device credential after local unlock.

Existing direct endpoints keep their owner/CSRF checks. For device-bound sessions, their owner
dependency also checks the device's revoked state. Unbound legacy sessions are not evidence of any
particular device; a deployment cutover must explicitly reauthenticate/rebind or revoke those
sessions, never infer a device from user agent/IP. A fresh owner Google login can explicitly enrol
a new device; revocation is not a permanent ban on a physical phone possessing valid owner credentials.

No server unlock route takes the local passphrase/recovery secret. Local unlock remains available
offline after server session expiry or device revocation, subject to possession of local keys.

## Proposed PostgreSQL additions

Alembic revision numbers are assigned only during approved implementation. Illustrative schema:

| Table | Keys, columns and constraints |
| --- | --- |
| `sync_owner_state` | owner_id PK/FK, stream_epoch UUID, committed_seq bigint >=0, protocol/min_reader versions; one serialization row per owner |
| `devices` | id UUID PK, owner_id FK, secret_hash, created_at, last_seen_at, revoked_at, credential_version; unique(id,owner_id) |
| `operation_receipts` | PK(owner_id,operation_id), origin_device_id, intent_sha256, protocol/schema versions, accepted/conflict/rejected status, minimal result JSON, mapping/result revisions, commit_seq nullable, created_at; immutable terminal receipt |
| `change_groups` | PK(owner_id,stream_epoch,seq), actor_device_id nullable, operation_id nullable, event_count, canonical digest, committed_at; domain transaction publishes the complete group |
| `change_events` | PK(owner_id,stream_epoch,seq,event_index), entity_type/id, revision, schema_version, event_kind, validated after-image or tombstone; owner-scoped FK to group |
| `entity_aliases` | PK(owner_id,origin_device_id,local_id), canonical_type/id, creation_operation_id; mapping immutable after acceptance |
| `sync_conflicts` | owner-scoped ID, operation_id, base/current revisions and snapshots, reason code, resolution_operation_id nullable; bounded validated content, no credentials |
| `bootstrap_sessions/items` | opaque snapshot ID, owner/device, cut_seq/epoch, expiry/status, page/item ordinals and copied snapshots/digests; only complete snapshots readable |
| `operation_adoptions` | owner, source device, receiving device, operation_id, original intent digest, explicit restore/recovery authorisation; no owner reassignment |

Add optional device binding to auth sessions. Existing records retain their revisions/IDs/archive
semantics. Archive is not physical deletion; publish archive after-images and history. Future real
deletion needs explicit reviewed policy and revisioned tombstones, not deleting rows from the feed.
For tombstones include entity identity, last/new revision, deletion reason/time and relationships
necessary to block stale children; no private field body. No hard deletion workflow is added here.

The server stores domain plaintext as in Phase 02. Receipts should retain only hashes/IDs/status/
revision/mapping metadata when full payload retention is unnecessary; conflict snapshots remain
personal data under the account. No raw auth/device tokens, secrets or complete request bodies in logs.
Runtime role receives only needed DML; migration role retains DDL. Direct private writes must use
the same publication service. Restrict maintenance tools accordingly; tests must detect bypasses.

## Commit-safe cursor design

Do **not** use `bigserial`, timestamps, UUID sorting or `MAX(sequence)` as a safe committed watermark.
Example of the bug: A reserves sequence 10 and stalls; B reserves 11 and commits; a client sees 11,
advances past it; A commits 10 later and is never fetched. PostgreSQL sequence state is not rolled back
like normal row updates: [sequence behaviour](https://www.postgresql.org/docs/18/functions-sequence.html).

Use the following per-owner serialized publication path for **all** synced domain writes, including
Phase 01/02 direct APIs, archive/copy, conflict resolution and supported maintenance:

```text
authenticate + CSRF + bounded rate accounting (separate, completed before domain transaction)
BEGIN READ COMMITTED
SELECT sync_owner_state WHERE owner_id=:verified_owner FOR UPDATE
verify device state / receipt identity / dependencies / base revisions
lock cycle and affected rows in deterministic UUID order
validate and apply domain mutation plus immutable audit
new_seq = committed_seq + 1                    -- ordinary transactional row update
INSERT one complete change_group and every change_event
UPDATE sync_owner_state SET committed_seq=new_seq
INSERT immutable accepted receipt with result revisions/mappings and new_seq
COMMIT                                        -- only now acknowledge
```

Lock order is owner-stream → device/receipt → cycle → entity. Refactor internal Phase 02 service
`finish()`/early commits into a caller-owned unit of work; never commit a domain record before its
receipt/feed. Phase 01's rate-limit commit remains outside this transaction. Do not run network work
or Google verification while holding domain locks. One owner means serialization is an acceptable
correctness-first tradeoff; benchmark high-volume writes before changing it.

A holds the owner row until commit/rollback; B cannot publish seq+1 until A finishes. On rollback,
counter and change rows roll back together. No committed higher seq can overtake an earlier writer.
Readers need not lock: they see committed complete groups. The visibility model is ordinary PostgreSQL
READ COMMITTED with this explicit writer serialization, not a claim that sequence numbers imply order.
[PostgreSQL isolation](https://www.postgresql.org/docs/18/transaction-iso.html).

Cursor contents are owner/stream-epoch/last-completely-applied-seq, encoded and MAC-protected by the
server. Bind opaque cursor/page tokens to the authenticated owner and expiry where relevant; never
trust a caller-supplied owner. Stream epoch changes on an explicit incompatible reset; stale epochs
return resnapshot-required, preserving all local pending work. A high-water value is informational:
clients advance only after every event through that position is durably applied.

Each change group can contain many derivative occurrences/audits. Pull transports ordered pages
of `(seq,event_index)` with group count/digest and a continuation token. Client stages encrypted pages
without advancing its **applied** cursor. After all pages of a group are present, validate digest/count,
decrypt/prepare outside IndexedDB transactions, then apply the whole bounded group and cursor in one
local transaction. A transport continuation position must never be mistaken for an applied cursor.
An interrupted or corrupt group is retried; existing visible state remains intact. See bounds below.

## Initial download and resnapshot

`POST /sync/bootstrap` creates a materialized snapshot in one server transaction under the same owner
publication lock. Copy all authoritative domain rows and required history/aliases/tombstones into
bootstrap_items, capture H=committed_seq and epoch, mark snapshot complete, commit. Writes after
the lock releases receive seq>H. No long-lived transaction is held open across HTTP requests and no
offset pagination over live changing tables is used. Materialized items are immutable for that job.

GET pages by opaque snapshot/page token. Proposed expiry one hour; refresh/restart an expired snapshot
without deleting existing local data. Temporary snapshot contents have the same server privacy rules.
Propose 64 MiB total snapshot bound and existing 10-second statement timeout for the initial personal
dataset; preflight and fail explicitly if exceeded. Never truncate silently or claim scalability beyond
tested bounds. A future larger dataset needs a separately designed asynchronous snapshot strategy.

Client stores encrypted pages in an inactive generation. Validate schema, count/digest, foreign keys,
owner binding and final H before activation. Atomically switch active base generation and encrypted
applied cursor to H. Only then permit initial data-dependent local operations and report data prepared.
Resnapshot on an existing device must preserve its separate encrypted local intents/conflicts/history,
replay/revalidate them over the new server shadow, and expose any conflicts. It must not replace the
entire vault or clear outbox. Bootstrap readiness is not service-worker/install readiness.

## Operation contract and local queue

Immutable encrypted intent (illustrative field names):

```json
{
  "protocol_version": 1,
  "record_schema_version": 1,
  "operation_id": "<stable UUID>",
  "origin_device_id": "<enrolled device UUID>",
  "entity_type": "activity",
  "entity_ref": {"id": "<activity UUID>"},
  "operation_type": "activity.correct",
  "base_revision": null,
  "base_from_operation": "<earlier create/update UUID>",
  "depends_on": ["<parent/predecessor UUID>"],
  "client_recorded_at": "<UTC instant>",
  "local_date": "<cycle calendar date>",
  "payload": {"value": "2", "reason": "<required correction reason>"}
}
```

Exactly one base selector for updates: positive accepted revision or prior accepted operation.
Creation uses base_revision=0 and no predecessor. Natural-key journals and visions use local_ref
until mapping exists. Full schema allowlists distinguish each operation; no generic arbitrary SQL/JSON
patch command. Intent digest is SHA-256 of a specified canonical JSON encoding with sorted keys,
UTF-8, no floats for measurements and stable null/absent rules. It excludes mutable transport/attempt
metadata. Both client/server verify exact canonicalisation fixtures. SHA-256 here is identity checking,
not password derivation. It is safe for the server to compute the digest itself.

Outbox lifecycle is explicit and encrypted: `queued → in_flight → acknowledged`; retryable interruption
returns in_flight to queued on recovery. Additional states: `awaiting_auth`, `blocked_dependency`,
`conflict`, `rejected`, `resolved_superseded`. Keep attempt count/last error code/next attempt time
separate from immutable intent. No timeout counts as acceptance. Terminal rejected/conflict intents
are retained; fixing them creates a new operation UUID linked to the original. Never silently delete.

Server receipt handling within the owner transaction:

- Existing same UUID+digest: return saved terminal result, even if current record revision has moved.
  Authorise the current actor/device first; idempotency is not an authentication bypass.
- Same UUID+different digest: 409 ID_REUSE; no domain mutation.
- Unknown dependency: per-operation dependency_missing, nonterminal; retain client work and retry
  after parents. Cycles in the dependency DAG are validation errors; bound graph traversal.
- Accepted predecessor: resolve canonical entity mapping and exact resulting revision server-side.
  If current revision differs, return a real conflict rather than rebasing automatically.
- Business rejection/conflict: roll back tentative domain writes using a savepoint, then persist a
  terminal receipt/conflict snapshot in the outer transaction. Transient DB/network failures do not
  persist a fake terminal rejection. Retry same UUID after 503/timeout.
- Success: commit domain+audit+feed+receipt together; return canonical IDs, resulting revisions,
  change-group seq and any mapping. No second activity credit or duplicate copied definitions.

Receipts are unique by `(owner_id,operation_id)`, not just by a browser/device, and are retained for
the account lifetime in Phase 03. Do not garbage-collect receipt IDs while old backups can replay them.
Retain change feed/tombstones initially; any later retention policy must include an epoch/resnapshot
contract and preserve idempotency. Account erasure/production retention needs its later owner gate.

## Proposed endpoints and bounds

All paths below have `/api/v1` prefix. GETs require existing owner session and registered-device headers;
POSTs additionally require exact Origin/CSRF. Every private response is no-store.

| Route | Proposed purpose |
| --- | --- |
| POST `/sync/devices` | Explicit recent-login enrolment; returns device secret once, owner binding and compatibility versions |
| GET `/sync/status` | Device/owner binding, min/max protocol/schema, stream epoch, current committed watermark |
| POST `/sync/devices/{id}/revoke` | Fresh owner reauth, explicit device selection; revoke credentials and bound sessions |
| POST `/sync/bootstrap` | Start/obtain materialized immutable initial snapshot |
| GET `/sync/bootstrap/{snapshot_id}?page=...` | Owner/device-bound bounded snapshot page, counts/digest and cut cursor |
| POST `/sync/push` | Topologically ordered bounded operations; independent per-operation receipts, no batch-wide false success |
| GET `/sync/pull?cursor=...&continuation=...` | Ordered immutable change-group pages with transport continuation and group-end markers |
| POST `/sync/receipts/query` | Up to 20 operation UUIDs; crash/restore reconciliation; does not resend private values |
| POST `/sync/adoptions` | Explicit recent-login restore authorisation to replay listed original intents on a new enrolled device |
| POST `/sync/conflicts/{id}/resolve` | New operation UUID, observed current revision, chosen action, reason and affected-child disposition |

Preserve the existing **16 KiB total request body** boundary. Push batches contain at most 20 operations,
at most 12 KiB per individual intent, at most 20 dependency references per operation and at most 100
traversal nodes for validation. Split batches, never increase the request limit silently. Oversize
legal forms become explicit rejected/unsent drafts for review; do not truncate personal text.
Responses: up to 64 events or 256 KiB per page, whichever first; individual event maximum 64 KiB.
Change-group maximum 8 MiB with full atomic local apply tested at that size. If a derived group would
exceed the limit, reject before server commit; retain the local intent for resolution. Initial snapshot
bound above is distinct. Domain request and entity limits from Phase 02 continue to apply.

Push rate accounting charges **each new attempted operation** against the existing owner mutation
budget (default 60/min), not one charge for an arbitrarily large batch. Reserve enough remaining
budget before accepting a batch, or return 429 Retry-After with no new operations accepted. Exact
receipt replays can avoid another mutation charge but remain subject to a bounded sync-request limit
(propose 30/min/device and 120/min/owner for reads/replays). Receipts query, enrolment and resolutions
are also bounded. Logout remains available under throttling. Existing auth challenge limits remain.
Rate accounting is atomic, separate from the domain unit of work and never causes partial domain
commits. Implement multi-unit accounting as an explicit extension, not by calling the old committing
rate helper inside a domain transaction. 03B tests must prove this separation.

### Wire envelopes and error semantics

Proposed push request envelope: `{protocol_version: 1, operations: [immutableIntent, ...]}`.
Device identity/secret are headers and the authenticated owner comes only from the session;
there is no caller-selected owner field. Each operation is its own atomic server transaction.
A batch can therefore have accepted parents and a conflicted child, reported separately. If the
connection drops mid-batch, retry the same UUIDs; never assume all-or-nothing batch acceptance.

Illustrative successful HTTP 200 envelope (placeholders, not executable fixture data):

```json
{
  "protocol_version": 1,
  "results": [{
    "operation_id": "<original UUID>",
    "intent_sha256": "<canonical intent digest>",
    "status": "accepted",
    "entity": {"type": "journal", "id": "<canonical UUID>", "revision": 1},
    "aliases": [{"local_id": "<original local UUID>", "id": "<canonical UUID>"}],
    "stream_epoch": "<epoch UUID>",
    "commit_seq": 42
  }]
}
```

Result status is one of `accepted`, `conflict`, `rejected`, `dependency_missing` or
`blocked_dependency`. Conflict/rejection includes bounded `code`, field-level error identifiers,
conflict ID and applicable base/current snapshots or an owner-protected reference to retrieve them;
never raw SQL/stack traces. Accepted replies include all canonical mappings and resulting revisions
needed by dependent commands. A replay returns the immutable terminal receipt with the same result.
If a response would exceed its bound, use an authenticated result-page reference; never truncate a
snapshot. Receipt query returns `unknown` for an ID with no terminal receipt, not proof of rejection.

HTTP 400/413: invalid envelope/oversize, no operation accepted from that request. HTTP 401/403:
authentication/owner/device rejection, no action. HTTP 409: protocol/epoch mismatch or single-operation
ID-reuse/conflict; batched business conflicts appear in individual HTTP 200 results. HTTP 422:
invalid single-operation intent, or per-result rejection in a validated batch. HTTP 429: preflight
budget failure and Retry-After, no new acceptance in that batch. HTTP 503/network interruption:
acceptance may be uncertain, reconcile receipts and retry identically. Auth/size checks must run
before any domain mutation; malformed JSON anywhere is not a partially executed batch.

Pull page includes `protocol_version`, `stream_epoch`, immutable `groups/events`, each group's
`seq/event_index/event_count/digest`, `continuation` and a server cursor for its last complete group.
The client stores that cursor only after local atomic application. Bootstrap pages add `snapshot_id`,
`cut_cursor`, `page_index`, `total_count/digest`, `expires_at` and a completion marker. Resume tokens
are owner/device bound. Neither a pagination marker nor a current server watermark proves local
application. All schemas reject unexpected fields and impose explicit byte/count bounds.

## Acknowledgement and pull application

```mermaid
sequenceDiagram
  participant L as Local encrypted outbox
  participant C as Unlocked coordinator
  participant S as Python sync service
  participant P as PostgreSQL
  C->>L: Read queued intent/dependencies
  C->>S: Push same immutable UUID and intent
  S->>P: Owner lock + validate + mutate + audit + receipt + changes
  P-->>S: Commit
  S-->>C: Accepted receipt and canonical mapping
  C->>L: Atomically encrypt receipt/shadow/alias and mark acknowledged
  Note over C,S: If reply is lost, replay same UUID or query receipt
  C->>S: Pull from last applied cursor
  S-->>C: Ordered complete-group pages
  C->>L: Stage encrypted pages; then apply group and cursor together
```

Acceptance evidence may arrive before its feed group. Do not advance pull cursor from that receipt:
unrelated earlier groups might still be missing. Apply accepted shadow/mapping without deleting later
local edits, then ingest the feed idempotently by group/entity revision. If a local edit B was made
while A was in flight, A's receipt updates the shadow; B's working projection stays and binds to A's
result revision. An unexpected concurrent server revision creates conflict, not silent rebasing.
Only show Synced when this operation's acceptance is durably recorded; a whole screen may still have
newer pending/conflicted changes. Pull up-to-date and upload-acknowledged are distinct indicators.

On lock during download, discard unencrypted response memory; leave cursor unchanged and retry
later. On local quota failure after server acceptance, leave operation pending and recover its receipt
later. On server crash before commit, replay performs one mutation; after commit it returns one receipt.
Locking or aborting fetch cannot undo an upload already received by the server. Stop new requests,
clear response memory and prohibit stale-epoch local commits; keep the encrypted in-flight intent.
After unlock, query/replay its original UUID to learn whether the server committed it. A local lock
is neither server rollback nor a promise that no previously sent operation will complete.

## Conflicts and dependent changes

Keep base snapshot, pending local projection, current server snapshot/revision and original operation.
Do not resolve solely by timestamps. Proposed explicit choices:

| Conflict | Required behaviour |
| --- | --- |
| Two activity edits from revision 4 | First becomes 5; second gets conflict with base 4/current 5. Keep local means new correction against reviewed 5 with reason, not a forced overwrite |
| Two first morning entries for same date | Natural-key uniqueness produces one canonical record. Different values require review; aliases must not silently point to a discarded value |
| Two active cycles offline | Retain both local cycles and descendants; losing cycle's start remains rejected. Owner can end/archive the accepted active cycle or keep the second as a draft through explicit resolution |
| Sixth goal after concurrent sync | Retain rejected goal and its habits/log drafts; deactivate another goal with approval or leave it unsynchronised. Never discard child work |
| Different week confirmations | Never union or regenerate denominators automatically. Compare immutable snapshots; preserve local proposed occurrences/activities pending explicit mapping or rejection |
| Duplicate activity for already-logged occurrence | No extra score. Show existing log and proposed value; require an explicit correction of canonical activity, retain both original records |
| Parent archived while child edited offline | Parent/child changes conflict. Preserve child intent; no automatic resurrection, reassignment or deletion |
| Schema/clock discrepancy | Block with compatibility/late-declaration reason; keep encrypted work; no automatic downgrade or invented timestamp |

Resolution itself is a new idempotent operation with If-Match-equivalent observed revision and
required reason. If the server changes again before commit, return another conflict. Keep-server
records an explicit supersession/audit rather than deleting the local version. Keeping local must
still satisfy all current constraints. Dependent children remain blocked until the owner explicitly
chooses to rebase/remap each affected subtree or retain it as an unsynced draft. Supersession creates
new child intents with new UUIDs and preserved links to originals; a rejected parent is not magically
treated as accepted. No automatic destructive cascading resolution.

## Retry, interrupted work and compatibility

One sync leader per vault via Web Locks; short writer locks for local commits. Multiple devices rely
on server owner serialization/receipts, not browser leadership. No required Background Sync API.
Trigger while unlocked on foreground/reconnect/manual retry. Exponential backoff with full jitter,
base 1 second and cap 60 seconds for transient failures; honour Retry-After. Pause while offline,
locked or awaiting reauthentication. Reset backoff after genuine progress, not every render.

401 → awaiting_auth, retain queue, offer official Google reauth and Continue offline. Revoked-device
403 → stop sync and preserve local data; explicit fresh enrolment/recovery required. Owner mismatch
→ quarantine connection, never merge tenants. 409/422 → retained conflict/rejection, no infinite retry.
Protocol/schema mismatch → upgrade-required, read-only for unsupported data; never erase or downgrade.

`protocol_version`, record schema version and minimum reader/writer version are independently
negotiated. Old queued intents are either accepted under a documented version adapter or retained
blocked until an explicit migration/resolution. Migrating already-sent immutable intent requires
querying its receipt first; accepted intent is never reissued as a new mutation. Not-yet-accepted
replacement gets a new UUID and explicit supersession. Same-ID modified payload remains forbidden.

Restoring a backup on a new device retains origin operation UUIDs and original digest. It must not
reuse a lost phone's bearer credential. Enrol a new device, reconcile owner-level receipts, then
explicitly authorise adoption of still-unknown original intents; transport actor differs from immutable
origin_device_id. Server authorisation records this handoff. Already accepted operations remain
accepted exactly once; both devices replaying the same IDs cannot gain duplicate completion credit.
Without Google access, restored local data remains usable offline but adoption/upload waits.

## Required approval and implementation work

Approve the late-offline declaration rule, conflict/child-retention policy and device-secret/session
binding model before implementation. Extract shared server domain unit-of-work services; integrate
every direct writer into the ordered change feed; add explicit migrations and real-PostgreSQL tests.
Add local validators, encrypted transaction engine, alias/dependency resolver and receipt handling
only in Phase 03B. No sync cursor/receipt safety claim is established by this design document alone.
# Phase 03B.2 implementation addendum

The preceding design remains authoritative. B.2 adds preparation only, with no sync endpoints or
network transport. The concrete local contract is in `frontend/src/domain/README.md` and typed in
`entities.ts`/`contracts.ts`.

- `origin_device_id: null` with `enrolment_state: "unbound"` is explicit pending enrolment, never
  an authentication credential. Future enrolment/adoption evidence is outside the immutable intent.
- `payload.command` is validated input; `payload.context` supplies entity/cycle/week/day/journal-kind
  routing. Optional context fields are explicit null. The full canonical intent is at most 12 KiB.
  Strings retain Unicode; keys sort by UTF-16 units; counters are safe integers; measurements are
  decimal strings. Shared canonical/UUID vectors specify bytes rather than relying on JSON defaults.
- Newly local records have accepted server revision null. Creation base is zero; edits reference the
  predecessor operation, never a made-up server revision. Journals/visions retain encrypted local
  aliases until real acknowledgement. Natural-key uniqueness is local, not cross-device authority.
- A vault-wide encrypted causal head transitively includes prior parents, with at most twenty direct
  edges. Unknown parents and their descendants are represented as blocked. Keep all intent/audit/
  record versions. A later rejected parent cannot silently erase children or bypass ordering.
- Multi-record commands need per-entity accepted revision mappings in B.3 receipts. A copy manifest
  uses ordered `cycle.copy.manifest` staging intents (up to thirty entries each) and a final digest/
  part list. Staging has no standalone domain mutation; assemble/validate before one atomic copy.
- `late.declare` is supplemental: new operation UUID, original UUID and digest, explicit reason,
  untrusted client time and reconciliation-required flag. It does not modify the old submitted intent
  or claim supersession/acceptance. B.3 must reconcile original receipt and apply authoritative policy.

All existing owner verification, session binding, CSRF, cursor transaction ordering, durable receipts,
conflict preservation and bounded batch requirements still apply. These additions have only local
preparation tests in B.2. No server acceptance or reconciliation is simulated as a successful sync.

## Phase 03B.3 implementation addendum, 3 December 2026

### Schema and transaction ownership

New explicit Alembic revision **0004**, following unchanged 0001-0003, creates:

| Actual table | Purpose and important constraints |
| --- | --- |
| `sync_owner_state` | Owner PK/FK, random epoch, safe-integer committed counter, protocol 1 |
| `sync_devices` | Owner-scoped device UUID, HMAC of independent 256-bit credential, version 1, revocation time |
| `sync_submissions` | Immutable `(owner, operation)` key, actual transport device, exact original intent/digest, server receive time |
| `sync_receipts` | Immutable terminal status/result, composite FK to submission; retained for account lifetime |
| `sync_change_groups` | `(owner, epoch, seq)` PK, optional submission/device FKs, count/bytes/digest |
| `sync_change_events` | Ordered indexed JSON after-images, composite group FK |
| `sync_aliases` | Immutable owner/device/local mapping, creation-submission FK, vision/journal types only |
| `sync_conflicts` | Unique owner/submission conflict, preserved base/local/server/dependencies, resolution-submission FK |
| `sync_resolutions` | Immutable reviewed action/reason/evidence, original/new submission FKs, actor-device FK |
| `sync_adoptions` | Immutable receiving-device/operation/digest record; unbound vs restored source constraints |
| `sync_bootstraps` | Owner/device snapshot, epoch/cut/count/bytes/digest, one-hour expiry |
| `sync_bootstrap_items` | Immutable ordinal/after-image rows belonging to one snapshot |

`auth_sessions.device_id` has an owner/device composite FK. Migration seeds existing owners at a
new epoch/counter zero; their existing data arrives in the initial snapshot, not invented historical
change events. Populated migration and downgrade/upgrade tests preserve Phase 02 domain data.
Downgrade is a test/maintenance action, not a supported production rollback after clients use sync.

The runtime uses `PublicationSession`. Every direct domain writer and sync dispatcher enters the
same owner-row lock before domain locks, collects domain/audit/vision-history changes and publishes
before committing. Hooks reject unpublished ORM commits, bulk domain writes and domain hard deletes.
Rate-limit/authentication accounting commits before this unit of work. A failed dispatched operation
rolls back its savepoint before recording its retained rejection/conflict; a failed root transaction
has no accepted receipt or published group. PostgreSQL owner-row counters, not sequences/timestamps,
serialize commit order. A crashed/rolled-back writer does not advance the visible counter.

Approved existing migrations and domain uniqueness/archive guards are unchanged. New publication
also rejects cross-kind UUID collisions because the local domain namespace is global. Runtime DML
cannot update/delete immutable receipts/feed/submission/adoption/alias/resolution evidence. Only
expired temporary bootstrap items can be deleted, enforced by a trigger as well as runtime code.

Full submitted intents are retained server-side to enforce immutable retry identity, late evidence,
manifest assembly and reviewed supersession. This is personal data under the existing owner model;
it must be covered by production storage encryption, backups, access and retention review. It is not
an application log and is not encrypted end-to-end. No device bearer secret is stored there.

### Implemented HTTP contracts

All paths below start with `/api/v1/sync`. Session owner checks apply throughout; unsafe requests
also require exact Origin and session CSRF. Device headers additionally apply after enrolment.
Errors never echo submitted values. Requests remain limited to 16 KiB, including framing.

| Method/path | Request and result |
| --- | --- |
| `POST /devices` | Empty object; recent owner login (five minutes), register/bind device, return credential once |
| `POST /devices/resume` | Empty object plus existing credential; recent new session binds to that device |
| `POST /devices/{id}/revoke` | Empty object; recent login, revoke owned device and its sessions; `offline_erasure: false` |
| `GET /status` | Protocol/schema 1, owner/device/epoch and informational committed watermark |
| `POST /adoptions` | Reason plus 1-20 operation UUID/digest/provenance/source entries; explicit audited association |
| `POST /bootstrap` | Empty object; immutable snapshot descriptor, cut cursor and page token |
| `GET /bootstrap/page?page_token=...` | Snapshot ID, start ordinal, bounded items and next-page token |
| `POST /bootstrap/{id}/cancel` | Expire this device's temporary snapshot job, never erase local data or receipts |
| `POST /push` | `protocol_version: 1`, 1-20 original immutable intents; individually committed receipts |
| `POST /receipts/query` | 1-20 operation IDs; authorised original terminal receipt or unknown/pending status |
| `GET /receipts/{id}/events` | Accepted operation's complete group over bounded pages; all IDs/revisions, no applied cursor |
| `GET /pull?applied_cursor=...` | Next ordered group; continuation token for pages; completed cursor only on final page |
| `GET /conflicts/{id}` | Authorised preserved versions and resolution reference |
| `POST /conflicts/{id}/resolve` | New immutable resolution intent plus matching reviewed revision/action/reason/child policy |
| `POST /operations/supersede` | New immutable supersession intent plus matching original/reason/child policy |

Resolution/supersession intents may also travel through ordinary push. Wrapper fields must exactly
match the immutable envelope. Enrolment/adoption never retroactively inserts a device ID into a
B.2 intent. A null origin already submitted on a different transport device requires restored
provenance referencing that original device, not a new unbound claim. Device credentials alone,
IDs alone, another device's snapshot/cursor, or receipt UUID knowledge do not grant access.

Default per-minute limits remain 60 new mutations, with sync request budgets of 30/device and
120/owner. Configurable test ceilings are bounded. Every new attempted mutation is charged before
domain work; identical terminal replay avoids another mutation charge but consumes request budget.
Batches are not all-or-nothing: each operation commits independently and returns its stable receipt.
The coordinator currently sends one intent per request, never exceeding the 20-op/16-KiB boundary.

Bounds: 12 KiB canonical intent; 20 direct dependency references; 100 unresolved traversal nodes;
accepted ancestors terminate traversal; 30 entries/manifest part, four parts and 100 selected habits;
64 KiB/event; 5,000 events and 8 MiB/group; 64 MiB/snapshot; 64 events and 256 KiB/response page.
The submission JSONB storage constraint is 24 KiB because PostgreSQL's textual JSONB adds spaces;
this does not widen the canonical intent or HTTP limits. Oversize data is rejected, never truncated.

Temporary snapshots have a one-hour TTL and at most three live jobs per owner. After a download
attempt the coordinator best-effort expires its job. The next bootstrap purges only expired server
staging. Immutable account-lifetime receipts/feed evidence and all local generations remain intact.

### Receipts, projection and cursor application

A terminal receipt contains `operation_id`, canonical `digest`, status and result. Results include
the separate `server_received_at`, primary identity/revision mapping when applicable, and optional
group `{epoch, seq, count, digest}`. Paginated group after-images contain every affected entity,
including copy definitions, confirmed occurrences, audits and canonical aliases. An accepted
manifest part/dependency join is metadata-only and has no domain group/primary record.

The client stages encrypted pages and verifies count, order, digest, schemas, owner binding and
record relationships. Activation and the applied cursor commit atomically. ACKs can activate a
server shadow but cannot advance the pull cursor. A new local edit B remains overlaid when A's
receipt or older feed group arrives. Subsequent B uses A's exact accepted revision, not a later
server revision guessed from a watermark. Conflict/rejection receipts preserve local versions.

The final B.3 storage representation uses one authenticated packet per page, with at most 248 KiB
of event JSON and metadata headroom inside the existing 256 KiB packet limit. Earlier isolated
single-event staging is readable. This reduces WebKit worker/decryption overhead without changing
the vault crypto, nonce reservations, cursor rules or retained generations.

Archive after-images are the implemented tombstone-equivalent lifecycle marker; physical domain
deletion is still prohibited. A real deletion/tombstone policy remains a future reviewed change.
For pre-feed confirmed weeks, snapshot publication marks all existing commitments as an initial
confirmed baseline: original-versus-additive classification cannot be reconstructed retroactively
from missing feed events. All commitments, scores and historical audit records are retained. Future
additions carry distinct IDs and never reduce that baseline denominator.

### Dependencies, declarations and explicit resolution

New commands omit the conservative vault-wide head but retain real predecessor, parent and lifecycle
dependencies. Immutable `dependency.join` nodes form a bounded fan-in tree, including all inputs
without truncation. Old B.2 bodies/edges remain unchanged. A reviewed replacement with a new UUID,
current revision and genuine dependencies can explicitly supersede an unaccepted legacy operation;
an accepted operation cannot be superseded into duplicate credit. Blocked children stay intact.

New weekly-plan proposal hashes use `decimal-canonical-v1`, normalising equivalent decimal strings
before hashing. Old intents still use their original proposal profile, including original accepted
schedule target spelling. UUIDv5 namespaces/naming and the 46 calculation fixtures are unchanged.

Past planning without adequate late evidence returns nonterminal `awaiting_declaration`. A new
`late.declare` references the exact original UUID/digest and explicit reason; retrying the unchanged
original can then undergo authoritative validation. A terminal rejection remains immutable, so later
acceptance requires reviewed supersession under a new UUID. Server receipt time and untrusted client
time stay separate; no claim of proof of offline entry time, historical rewriting or denominator loss.

Conflict resolution preserves base/local/server/dependencies and original terminal receipts.
`keep_local` validates the replacement against the observed current revision; `keep_server` and
`retain_draft` explicitly supersede the local intent while retaining evidence and blocked children.
Canonical aliases are recorded when a reviewed journal resolution selects an existing server record.
A race during resolution creates a new conflict. No automatic child reassignment, union of confirmed
plans, deletion of rejected work, archive resurrection or last-write-wins is performed.

### Coordinator and verification boundary

One Web Locks leader per vault; foreground/reconnection/manual passes only, at most 100 uploads and
100 groups per pass. Exponential full jitter starts at one second, caps at sixty seconds, with a
100 ms minimum and honoured Retry-After (bounded to a day). Retry state is encrypted. Session/device
failure preserves local access; a stale epoch returns `resnapshot_required`. Unsupported schema
data fails validation without activation. The caller must present compatibility/recovery choices.

Locking aborts client requests and increments the local epoch. A server request already received may
still commit; the next unlock queries its original receipt. Replacing a revoked device credential in
an existing vault is not automatic: fresh-device enrolment/adoption primitives are implemented,
while the final restore/recovery interface and credential-free backup packaging remain Phase 06.

See [PHASE_03B3_REPORT.md](PHASE_03B3_REPORT.md), [PHASE_03_TEST_PLAN.md](PHASE_03_TEST_PLAN.md) and
the [client integration guide](../frontend/src/sync/README.md) for actual evidence and remaining B.4/
physical-device gates. No product screens, service worker, hosting or production credentials added.

### B.4 integration refinements, 11 December 2026

The client projects occurrences from the selected week's explicit original/addition ID lists.
Competing retained local packets are not automatically unioned into an authoritative denominator.
Explicitly superseded unaccepted definitions leave the active projection, while encrypted source
packets, immutable intents, audit evidence and blocked children remain available.

A locally blocked child may have no server submission. Before sending reviewed supersession,
the coordinator queries its original receipt and, when necessary, registers the unchanged original
through the normal authenticated push route. Registration counts toward the 100-upload pass limit.
Uncertain acceptance is reconciled first; an accepted original cannot be superseded into new credit.

New staging pages also maintain a small encrypted control ledger containing the stage descriptor,
opaque packet addresses, ranges and canonical byte counts. Subsequent pages read selected addresses
inside the existing vault writer lock instead of decrypting all prior shadow pages. All selected
packets still undergo authenticated decryption and header/epoch checks; page and ledger commit
atomically with durable pre-encryption nonce reservations. A lock cancels the entire multi-step
staging call, including its metadata lookup. Legacy random-address/single-event pages remain readable.
Final activation independently validates the complete staged content, digest, schema and relationships.
The ledger is not an alternative source of truth for activation or a plaintext domain index.

Canonical array sizes accept exactly 8 MiB per change group and 64 MiB per snapshot. Client staging
rejects additional pages that would exceed those bounds, without activating them or deleting prior
data. Server snapshot accounting includes array delimiters exactly and closes streamed results on
overflow. Retained inactive stages and old generations are not garbage-collected in this phase.
Full-view validation and retained-history memory/latency remain measured limitations; no change to
cryptography, lock timing, transaction atomicity or approved physical-device gates is implied.
