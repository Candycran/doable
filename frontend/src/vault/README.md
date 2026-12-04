# Browser vault foundation (Phase 03B.1)

This is a browser-only service for future React Native TSX feature components. It is not a feature
screen, Google enrolment flow, offline domain command layer or sync engine. The Python/FastAPI
backend and all Phase 02 UUID/domain rules remain unchanged. UI phases must create a vault only
after authorised online enrolment; a local key never authenticates to the server.

## Integration contract

`new Vault(randomVaultUuid)` checks required browser capabilities and opens no plaintext store.
The UUID is opaque, not an email or Google identifier. Methods:

| Method | Contract |
| --- | --- |
| `create(passphrase, profile = ARGON)` | Create random root/wrappers and return a transient recovery kit; never persist that kit |
| `confirmRecovery(kit)` | Verify the supplied saved kit and authenticate its confirmation; writes remain gated until confirmed |
| `unlock(secret, recovery = false)` | Unlock using the selected existing wrapper, with persistent non-destructive throttling |
| `unlockWithKit(kit)` | Use the saved recovery envelope, repairing a matching corrupted local recovery wrapper only if the original header MAC verifies |
| `lock()` / `onLock(listener)` | Terminate worker and invalidate asynchronous work immediately, signal tabs and persist fence; UI listener must clear plaintext forms/caches |
| `changePassphrase(oldSecret, next, recovery?, profile?)` | Atomic rewrap after secret verification; existing profile retained unless explicitly supplied |
| `reissueRecovery(passphrase)` | Fresh recovery secret/kit when saving was interrupted; old copies may still expose the old root and cannot be revoked by rewrapping |
| `saveRecord(id, expectedRevision, record, audit, operation)` | Commit encrypted record, immutable operation and audit together; caller supplies validated domain data in B.2 |
| `saveDraft(id, expectedRevision, value)` | Encrypted draft write; future form autosave awaits commit, never promises uncommitted keystrokes |
| `read(purpose, id)` | Decrypt only after header/identity checks; recheck session fence before returning |
| `storageStatus(requestPersistence?)` | Report actual persistence result and approximate usage/quota; no permanence guarantee |
| `beginRotation(passphrase)` | Preserve source, create wrapped new root/generation, return a new separately saved kit |
| `resumeRotation(passphrase, kit, batchSize?)` | Verify new kit, copy bounded batches, fully verify both generations and atomically activate; locks on completion |
| `abandonRotation()` | Stop an unactivated job, retaining its packets/wrappers and original data; explicit recovery from interrupted kit-saving |
| `close()` | Lock, detach lifecycle listeners and close the database connection |

Do not log method arguments/results. Kit/code strings are deliberately returned only for the future
save/verify interaction; clear them on lock. No exception message contains a passphrase or record.
Only a resolved `{committed: true, revision}` permits **Saved on device**. `REVISION_CONFLICT`,
`LOCKED`, `STORAGE_FULL_NOT_SAVED` and `STORAGE_FAILED_NOT_SAVED` are not successful saves.
Check `isUnlocked` when resuming UI after asynchronous work. `onLock` clears UI memory; it cannot
erase values copied elsewhere by a caller. Do not keep a second plaintext global state cache.

No automatic retry changes operation IDs or overwrites records. Existing outbox UUIDs are immutable;
the B.2/B.3 layers will implement explicit supersession/receipts. Values accept bounded JSON with
safe integers; decimal measurements remain strings. Domain validation and owner/device identity
binding are later checkpoints. This serializer is not a credential store.

## Storage, metadata and transactions

Dexie database `doable-vault-<uuid>` has structural versions 1 and 2. Version 2 only adds the
`[generation+purpose]` index. Stores:

- `meta (&key)`: authenticated header/wrapped keys, untrusted lock epoch/throttle hints,
  rotation checkpoints and retained previous/abandoned headers.
- `packets (&[generation+purpose+id], generation, [generation+purpose])`: common authenticated
  envelope for records, outbox, history, drafts, shadows, aliases, conflicts and control packets.
- `nonces (&[keyId+nonce])`: permanent pre-encryption reservations; key ID includes purpose.
- `budgets (&keyId)`: total reserved encryptions per derived key, maximum 2^24.

The consolidated packet table refines the proposed separate-purpose stores without changing atomicity:
all purposes are in one IndexedDB transaction. Outbox state/type/dependencies and domain relationships
are encrypted, rather than indexed in plaintext. Plain metadata leaks vault existence, opaque IDs,
generation, purpose (including draft/outbox), revisions, sizes, KDF profile, wrapper salt/nonce, counts
and lock/throttle activity. No titles, dates, ratings, text, owner identifiers or queue payloads are
plaintext. This is minimisation, not protection against traffic or usage analysis.

Writer Web Locks serialize cooperative tabs. Under that lock, validate current header, source packet
authentication and expected revision. Commit random nonce reservations/budget **before encryption**.
Collision retries happen before any crypto call; abandoned reservations are never recycled. Worker
rejects repeated nonce use in its lifetime too. Encrypt outside IDB transactions, then one short
transaction checks generation/header revision/lock epoch and each packet revision before storing
record/audit/outbox. Crypto, KDF and network promises never run inside that transaction. Quota/abort
rolls back the packets; harmless consumed reservations remain. Reservation metadata is not Saved.

The authenticated header binds schema/generation/wrappers/recovery confirmation; unauthenticated
lock epoch and throttle are safety hints, never security authorities against a disk-copy attacker.
The envelope AAD binds format, vault/root/generation/purpose/entity/schema/local revision.
AES-GCM detects modification, not deletion or rollback of an entire valid historical database.

## Worker, crypto and packaging

The worker generates a 256-bit root, imports it as nonextractable HKDF material, derives separate
AES-256-GCM keys by purpose and a header HMAC-SHA256 key. AES uses 96-bit nonces and 128-bit tags.
Raw root bytes exist only briefly inside the worker for wrapping, then are overwritten best-effort.
Passphrase wrapper KEKs use independently salted Argon2id 64 MiB/t3/p1 by default; explicit native
PBKDF2-SHA256 defaults to 1m iterations with a 600k floor. No silent fallback. Every wrapper creation
gets a new 128-bit salt (independent KEK) and random nonce, used for one encryption. Recovery is an
independent random 256-bit Base32 code with error-detecting checksum, HKDF and authenticated wrapper.
The kit contains the code and wrapped root, **not a copy of records**.

KDF bounds: Argon2id 64–128 MiB, t3–t10, p1; PBKDF2 600k–5m. Passphrase NFC, at least 16 Unicode
code points, at most 256 UTF-8 bytes; no trimming/case-folding. Six independently random words are
recommended. Reject numeric-only or repeated-character strings. These checks do not prove entropy.
One KDF task across cooperative tabs uses a Web Lock; worker RPC is serial. Plain strings, garbage
collection, WASM memory and browser/OS copies prevent guaranteed physical memory erasure.

`npm run build:vault` locally bundles pinned hash-wasm/WASM in `public/vault-crypto.js`; `build:web`
and `start` invoke it. There is no WASM/CDN fetch, Blob worker or service worker. Expo copies the worker
and dependency licenses from public/ into its static export. Browser tests execute this same minified
worker, not a mock implementation. Generated worker/browsers/profiles/results are ignored by Git.

Tested worker/page CSP: `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self';
connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'`. No broad `unsafe-eval`.
This proves the vault/test surface, not final Expo UI/Google CSP integration. Production hosting must
serve the worker same-origin, JavaScript MIME type and appropriate CSP/HTTPS headers. The root-relative
worker URL assumes root deployment; a future subpath deployment needs an explicit same-origin URL.

## Locking and recovery boundaries

Five-minute inactivity checks wall time and monotonic time. Trusted pointer/keyboard/input resets it;
background visibility/pagehide immediately terminates worker and broadcasts lock. Every operation
checks a local epoch; every commit checks the durable fence, including missed broadcast delivery.
Manual/close/background lock never deletes committed drafts, records or queued work. Physical app
switching/snapshots and real password-manager/Google/save-file flows still need UI/device testing.

Onboarding can resume by passphrase and reissue an interrupted kit; no disk copy of the recovery
secret is needed. A pending rotation can be resumed with its saved new kit or explicitly abandoned
without erasing the original generation. A matching kit can repair its recovery envelope, not arbitrary
corruption of the entire authenticated header. Full backup/partial-corruption restore remains Phase 06.

Rotation copies all purposes under new keys/nonces, blocks writes while pending and retains old data
on interruption/quota failure. Activation requires every source packet to match a decrypted target
packet. Old wrappers/data remain deliberately; this foundation does not yet perform destructive cleanup
or claim revocation of an attacker holding old copies. Large-dataset memory/time profiling, payload
migration adapters and final backup packaging are later work. Unknown payload versions fail closed.

## Provisional mobile baseline

Candidate QA floor: Android 14+ with current/previous stable Chrome, and iOS 18+ Safari on an OS still
receiving vendor security updates; installed PWA mode is required at Phase 06. This is a proposed
testing baseline, **not a verified compatibility promise** or confirmation of minimum phone models.
Owner confirmation and physical memory/latency/suspension/storage tests remain mandatory.

Required capabilities: secure context, IndexedDB, Web Crypto, dedicated Worker, Web Locks and
BroadcastChannel. Argon2id additionally needs locally executable WebAssembly under CSP. Persistence
permission may be denied. Explicit PBKDF2 avoids the WASM dependency for that vault's KDF; an existing
Argon vault must never silently switch to it. Initial successful browser tests do not prove phone support.

References: [Dexie transaction lifetime](https://dexie.org/docs/Dexie/Dexie.transaction()),
[hash-wasm](https://github.com/Daninet/hash-wasm),
[Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API),
[CSP and WebAssembly](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src).

## Phase 03B.2 transaction integration

`transact(purposes, planner, readOnly = false)` decrypts an authenticated snapshot while holding the
vault writer Web Lock. The planner returns `{ writes, result }`; each write specifies purpose, opaque
packet address, expected envelope revision and value. The vault reserves nonces before encryption,
then commits all packets in one IndexedDB transaction with header/epoch/revision checks. The result
is returned only after commit. A read-only planner cannot write. Do not recursively call vault methods
from a planner: it already holds the writer lock. This interface is for trusted internal services,
not an unvalidated JSON entry point. Bounds: 5,000 writes, 8 MiB total, existing 256 KiB packet bound.

Domain callers use `LocalDomain`/`LocalQueries`; see [their integration contract](../domain/README.md).
Record/alias packet addresses are independently random and do not expose canonical domain IDs.
Every mutation atomically includes records, history, outbox, necessary aliases and command receipt.
The original B.1 `saveRecord` synthetic primitive remains compatible; it is not the B.2 domain entry.
Snapshots/indexes are transient and lock-cleared; downstream UI must also discard returned values.
Failed transactions retain previously committed packets; nonce reservations remain consumed.

## Phase 03B.3 integration

The sync coordinator uses this unchanged transaction interface for encrypted credentials, page
staging, activation/cursors, receipts, aliases and conflicts. It adds no plaintext stores or indexes.
Network calls stay outside vault transactions. Received pages are invisible until a complete,
validated generation is atomically activated; acknowledgements do not advance the applied cursor.
See [sync/README.md](../sync/README.md). Old generations remain intact, including abandoned staging.
The vault implementation, KDF profiles, crypto worker and nonce-reservation sequence are unchanged.
