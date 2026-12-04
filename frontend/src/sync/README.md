# Synchronisation integration contract (Phase 03B.3)

These browser TypeScript services integrate the approved encrypted vault and local domain layer
with the Python FastAPI API. They are not a Node backend, feature screen or service worker.
All production requests must be same-origin HTTPS. Loopback HTTP is development-only.

## Lifecycle

Construct `new SyncCoordinator(vault)` after creating the existing Vault object. The default
transport obtains the existing session CSRF token in memory and sends HttpOnly session cookies
plus the encrypted-vault device credential. No credentials go into localStorage or AsyncStorage.

1. The owner signs in online through the Phase 01 verified Google flow. Unlock/create the vault
   independently; Google cannot decrypt it.
2. Explicitly call `enrol()` once to bind this session/device and encrypt the returned credential.
   A failed local credential save can leave an unused server registration; reauthenticate and
   explicitly enrol again rather than pretending that the credential was saved.
3. Review genuinely unbound B.2 intent IDs and call `adopt(ids, reason)`. For restored intents use
   `adopt(ids, reason, sourceDeviceId)`. Original provenance, UUIDs and digests never change.
   The server rejects a claim of fresh unbound provenance for an intent already submitted by
   another transport device. Receipt lookup requires the same authorisation as upload.
4. Call `bootstrap()` or `run()` to download a validated snapshot. `run()` bootstraps if necessary.
   `start()` attaches foreground/reconnection listeners; explicit manual retry calls `run()`.
5. A fresh Google session needs `reauthenticate()` to resume its existing device binding. Session
   expiry does not lock or erase local data. A revoked device cannot resume that credential.
6. `close()` detaches listeners/aborts requests. The vault's lock listener separately terminates
   cryptographic work, cancels transport, invalidates the coordinator epoch and fences local writes.

`run()` returns `completed`, `idle`, `leader_busy`, `authentication_required`, `retry_later`,
`locked` or `resnapshot_required` (idle is reserved). A completed **bounded pass** does not mean
every operation has synced. Inspect `storage.queue()` and receipts for actual pending/conflicted/
rejected status. One pass submits at most 100 operations and applies at most 100 change groups;
subsequent foreground/manual passes continue. Do not label the whole vault Synced merely because
the promise resolved. Only a durable accepted receipt confirms that specific operation.

## Local persistence

`SyncStorage` uses the existing `Vault.transact` contract. Credentials, retry state, staged pages,
server revisions, aliases, conflicts, cursor and audit records are encrypted. Download pages have
independent opaque packet IDs. Complete generations are verified for count, ordinal, SHA-256,
schema and domain relationships before one activation/cursor transaction makes them visible.
Each page has at most 64 events and a 256 KiB response limit; individual events are at most 64 KiB.
Event arrays are capped at 248 KiB and stored as one authenticated packet per page with metadata
headroom under the existing 256 KiB packet limit. Earlier isolated single-event pages remain readable.
Groups are at most 5,000 events/8 MiB and snapshots at most 64 MiB. There is no single 64 MiB IDB write.
Nonce reservations, worker isolation, attempt limits, epoch fencing and writer CAS remain unchanged.

Acknowledgements atomically store their receipt, canonical mapping, complete server shadow group,
outbox transition and history. They do not overwrite the local record packet or advance the pull
cursor. `domain/server-state.ts` projects accepted generations and overlays newer unsent local edits.
Keep all inactive/old generations for now; destructive cleanup is a reviewed release requirement.
Do not call network or recursively call vault methods inside a transaction planner.

Transient plaintext snapshots still cost memory proportional to retained history. The measured
desktop workloads in the B.3 report are not a guarantee at the 64 MiB limit or on physical phones.
Callers must discard returned decrypted values when the vault locks. JavaScript cannot guarantee
physical memory erasure; encryption does not defeat malicious code running while unlocked.

## Dependencies and conflicts

New domain commands use actual parent/predecessor/lifecycle dependencies, with immutable
`dependency.join` nodes when fan-in exceeds twenty references. Existing B.2 causal edges stay intact.
An unrelated branch can upload while another branch is conflicted. Children of rejected/conflicted
operations stay blocked. Never mark their parent accepted to make progress.

`prepareResolution(originalId, conflictId, observedRevision, action, reason, replacement, dependencies)`
creates a new immutable intent and local audit entry. Allowed actions are `keep_local`, `keep_server`
and `retain_draft`; null conflictId prepares explicit supersession of an unaccepted old intent.
The owner must review the current server revision, replacement and actual dependencies. A stale
resolution conflicts again. Retaining a draft preserves its original encrypted intent and audit;
the ordinary projected view follows the explicitly kept server version. Children are not rewritten.
Product conflict review and rejected-draft interfaces remain in their authorised UI phases.

For a conservative legacy edge, review the original receipt first, then prepare a new superseding
intent with the genuine dependency set. The old UUID/body/digest and receipt remain immutable.
For late work use the domain layer's linked `late.declare` intent. It may supplement a nonterminal
awaiting-declaration operation; a terminally rejected operation needs explicit new-UUID supersession.
Client time is evidence only. The receipt includes the separately recorded server receive time.

## Recovery and limits

Interrupted uploads are queried by original UUID before retry. An accepted operation whose local ACK
failed remains recoverable after lock/reload/process restart. Interrupted pages are inactive; a fresh
download can restage without discarding local pending work. Invalid/stale epochs require an explicit
bootstrap; they are not silently rebased. Temporary server snapshot jobs expire after one hour, are
limited to three live jobs per owner, and are expired after a completed/failed foreground download.
Only expired server staging is purged; account-lifetime receipts and local staging are retained.

Revocation is a server authorisation action, not remote deletion. Fresh-device enrolment/adoption
is supported; replacing a revoked credential in the same existing vault is deliberately refused by
`bind()` until an explicit recovery workflow chooses a fresh device/vault. Final backup packaging,
cross-device restore UI and credential exclusion from backups remain Phase 06 requirements.

The server reads synchronised domain values and submitted intents. This is local at-rest encryption
with HTTPS transport, **not end-to-end encryption**. Deployment still needs approved database/backup
encryption, permissions, retention, TLS, Google configuration and monitoring. No paid service is used.

## Verification

The disposable PostgreSQL runner includes `backend/tests/test_sync_browser.py`, which serves an
isolated synthetic browser harness from Python. It invokes actual Chromium, Firefox and WebKit,
Dexie/IndexedDB and the bundled cryptographic worker. Node only compiles/runs tests. See
`docs/PHASE_03B3_REPORT.md` for commands, results, injected-fault labels and remaining B.4/device gates.
