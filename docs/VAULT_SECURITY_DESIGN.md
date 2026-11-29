# Proposed vault security and recovery design

**Phase 03A design; owner approval required before implementation.** Prepared 28 November 2026.
Applies to an enrolled mobile web origin, not an Expo native secure-storage claim. The isolated
probe in experiments/phase03a exercises primitives with synthetic data only; it is not a vault.

## Security boundary

Protect persisted local private data against casual filesystem/browser-profile inspection and a
stolen locked-device copy, subject to passphrase strength and KDF cost. Authenticated encryption
must reject changed ciphertext/associated metadata before any domain record is exposed.

Do not claim protection from active same-origin XSS, compromised application bundles, a malicious
browser extension/OS, memory extraction, an attacker watching an unlocked screen, browser data
deletion, or replay of a complete older database. Such attackers can invoke crypto while unlocked,
capture a passphrase when entered, modify code or destroy data. A nonextractable CryptoKey prevents
ordinary export through Web Crypto; it does not prevent use by code with access to that key.
[Web Crypto extractability](https://developer.mozilla.org/en-US/docs/Web/API/CryptoKey/extractable).

**Not end-to-end encrypted:** local records/queue/backups are encrypted in the browser. During sync
the authorised unlocked client transmits domain plaintext over HTTPS. FastAPI sees values, applies
rules and writes server-readable records/audits/receipts to PostgreSQL. Database administrators and
server processes with access can read them; server backup/storage encryption is a separate deployment
control. Local passphrases, recovery secrets and vault keys never need to reach the server.

## Key hierarchy and envelope

```mermaid
flowchart TD
  P[Strong local passphrase] --> KDF[Argon2id or explicitly approved PBKDF2 profile]
  KDF --> PK[Passphrase wrapping key]
  R[Independent random 256-bit recovery secret] --> HKDF[HKDF-SHA256 recovery context]
  HKDF --> RK[Recovery wrapping key]
  RNG[crypto.getRandomValues 32 bytes] --> Root[Random vault root key]
  Root --> PW[AES-GCM passphrase envelope]
  PK --> PW
  Root --> RW[AES-GCM recovery envelope]
  RK --> RW
  Root --> Purpose[HKDF per vault, epoch and purpose]
  Purpose --> Data[AES-256-GCM data keys]
  Data --> Records[Encrypted records, pending operations, history and staging]
```

Proposed envelope version 1 uses AES-256-GCM via Web Crypto, 128-bit authentication tags and
96-bit nonces. Generate a fresh random 256-bit root/DEK for each vault and each full rotation.
Import it as a nonextractable HKDF key for normal unlocked use; derive nonextractable AES keys
with separate context strings for `records`, `shadow`, `outbox`, `history`, `control`, `staging`,
`aliases` and `conflicts`.
HKDF salt includes the random vault ID and epoch; each info string includes the format/version.
Never derive data encryption directly from a human passphrase.

At creation, temporary raw root bytes are encrypted under independently derived passphrase and
recovery wrapping keys, then overwritten best-effort and dropped. Normal use retains only in-memory
CryptoKey handles. Changing wrappers requires re-entering the existing passphrase or recovery
secret to decrypt raw root bytes temporarily; an unlocked nonextractable handle is not magically
exportable. No plaintext key, passphrase, recovery secret, private record or auth token in IndexedDB,
localStorage, AsyncStorage, Cache API, logs or telemetry. IndexedDB stores wrapped keys only.

Example packet fields (no sample private values):

```text
formatVersion, vaultId, storePurpose, generation, localId,
recordSchemaVersion, localRevision, keyId, nonce, ciphertextAndTag
```

AAD is a canonical UTF-8 array with an exact ordered grammar, not ambiguous concatenation:
`["Doable",1,vaultId,storePurpose,generation,localId,schemaVersion,localRevision,keyId]`.
Include outbox operationId/state and staging job/page IDs where relevant. Authenticate all semantic
routing metadata; verify packet headers against the expected store/key before decryption. Decoded
payload repeats its identity and version and must agree. Domain JSON is validated after decryption.
Wrapper AAD additionally binds wrapper purpose, format, vault ID, key epoch, KDF algorithm/parameters
and salt. No separate password verifier: successful authenticated unwrap confirms the secret.

Use a fresh cryptographically random 96-bit nonce for **every new encryption** under a key. A unique
`[keyId,nonce]` ledger reservation commits atomically with its packet. On a collision, abort and
re-encrypt with a new nonce; never publish conflicting ciphertext. Retransmitting unchanged ciphertext
is not another encryption. Keep reservations until that key is permanently retired. Propose at most
2^24 encryption attempts per derived key before rotation. Reserve attempt budgets using a short
metadata-only transaction before encryption; consumed reservations are never reclaimed after crashes
or discarded preparations. This does not publish a domain record or pending operation. Random
collisions remain probabilistic, not mathematically impossible; the live ledger
detects them, and restored databases must receive fresh keys before writing. Do not use a lone durable
counter that could repeat nonces after a database rollback/backup restore. GCM requires nonce uniqueness
and supports authenticated unencrypted metadata: [AES-GCM parameters](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams).

Reject truncated packets, unknown algorithms, invalid nonce/tag lengths, invalid identities, impossible
sizes and unsupported versions before allocation. KDF parameter allowlists impose upper CPU/memory
bounds before derivation; authentication alone cannot protect against a malicious expensive header.
Modified/deleted packets are quarantined and retained where possible, never overwritten with defaults.
AEAD detects a modified packet, not deletion or rollback of an entire internally consistent vault.

## Passphrase and KDF choice

Propose a minimum 16 Unicode code points, maximum 256 UTF-8 bytes, with six independently random
words recommended. Reject numeric-only and obvious repeated-character secrets; minimum length is
not an entropy guarantee. Normalise NFC consistently at creation/unlock, without trimming or case
folding; document this encoding in the format. Permit paste/password-manager use. Do not send the
passphrase to Google or a password-checking service. A short numeric PIN is not an acceptable KEK.

| Candidate | Proposed parameters | Browser/dependency/security tradeoff |
| --- | --- | --- |
| Argon2id v19 | 64 MiB, t=3, p=1, 16-byte random salt, 32-byte result | Memory-hard; WASM dependency/worker/CSP review and mobile memory testing required. p=1 is this browser proposal, not the RFC's p=4 profile |
| PBKDF2-HMAC-SHA256 | Candidate 1,000,000 iterations; hard minimum 600,000; 16-byte salt, 32-byte result | Native Web Crypto, fewer supply-chain components; lacks Argon2's memory hardness and has cheaper highly parallel guessing |

OWASP lists Argon2id and PBKDF2 baselines; these password-storage recommendations inform but do not
certify a browser vault. RFC 9106 describes a 64 MiB/t3/p4 memory-constrained profile. Our p1 candidate
must be benchmarked and reviewed rather than described as that exact RFC profile.
[OWASP guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html),
[RFC 9106](https://www.rfc-editor.org/rfc/rfc9106.html).

Recommend Argon2id subject to owner approval and physical-device profiling. Candidate library
hash-wasm 4.13.0 provides a WASM Argon2id interface; package audit alone is not a cryptographic audit.
Verify exact artifacts, upstream test vectors, independent implementation parity, WASM memory behaviour,
worker loading, offline availability and required CSP (`wasm-unsafe-eval` if needed, never broad
`unsafe-eval`). No SharedArrayBuffer/threading assumption is needed for p1. Vendor/bundle locally.
[Library implementation](https://github.com/Daninet/hash-wasm).

PBKDF2 is an explicitly approved alternative profile, not a silent fallback when WASM or memory fails.
The selected algorithm/parameters are fixed in the authenticated vault header. Opening an existing
vault must use its recorded profile; never downgrade it. If a device cannot satisfy the profile,
show unsupported-device recovery guidance. A profile change rewraps only after verification and
explicit approval; a suspected compromised passphrase requires full key rotation, not just rewrap.

Target roughly 0.5–1 second unlock KDF time on the selected minimum phone, with a proposed 2-second
upper usability target. Actual targets need phone approval. At enrolment, benchmark supported profiles
in a dedicated worker, increase cost if affordable, never reduce below the approved floor automatically.
Validate recorded parameters before unlock (proposed max 128 MiB/t10/p1 or PBKDF2 5 million). Low-memory
failure must preserve the existing vault. KDF runs must not freeze input/rendering.

### Isolated measurements and limits

The reproducible harness and raw synthetic timing samples are in
[experiments/phase03a](../experiments/phase03a/README.md). It uses real desktop Windows browser
engines, six runs per profile with one warm-up discarded, fresh random salts and five reported samples.
No phone emulation is presented as phone evidence. Median/max values below are milliseconds:

| Desktop test engine | PBKDF2 600k | PBKDF2 1m | Argon2id 64 MiB/t3/p1 |
| --- | --- | --- | --- |
| Chromium 159.0.8154.6 | 89.7 / 92.4 | 153.4 / 157.1 | 194.4 / 202.1 |
| Firefox 159.0 | 132 / 169 | 238 / 240 | 185 / 240 |
| WebKit 27.2 | 495 / 497 | 1056 / 1064 | 250 / 254 |

This is feasibility, not calibrated production strength, throughput or battery/RAM profiling.
The first repeated-identical-input Firefox test returned 0–1 ms PBKDF2 samples; these were rejected
as unsuitable performance evidence. The final probe varies salt and checks a known PBKDF2 vector
plus an Argon2id value independently computed by the locked Python cryptography library.
Actual Android Chrome/iOS Safari and installed-PWA KDF latency, peak memory, thermal throttling,
worker suspension and persistence are **not measured** in 03A and remain required before release.

## Recovery key and passphrase/key changes

Generate an independent 256-bit random recovery secret. Encode as a versioned Base32 recovery
code with grouping and a checksum for typing errors; checksum provides no secrecy. Derive the recovery
KEK through HKDF-SHA256 with a separate random salt and recovery-specific context. The high entropy
does not need a password-stretching KDF. The recovery kit contains the secret, vault ID, format/KDF
metadata and recovery-wrapped root key, so a damaged local wrapper has an external recovery copy.
It contains no plaintext personal records. Store it separately from the phone and encrypted backups;
possession of kit plus data is sufficient to decrypt. Require confirmation that the kit was saved.

Passphrase change: verify old passphrase/recovery; unwrap root temporarily; generate new salt and nonce;
derive approved new KEK; prepare/check new envelope; atomically replace the passphrase wrapper and
increment header revision under the writer lock. Keep the recovery wrapper valid. Crash before commit
leaves old wrapper valid; after commit new wrapper works. No bulk data rewrite is necessary.

Limit: an attacker retaining an older wrapper and its old passphrase can still obtain that same root
key. Rewrapping does not revoke old copies. To respond to compromise, rotate the root and every data
key, re-encrypt all retained records/shadows/outbox/history/staging and refresh the recovery kit.
Previously copied plaintext/ciphertext and backups cannot be recalled or remotely erased.

Rotation uses a new inactive generation and independently generated root/key IDs/nonces. Wrap both
old/new roots during transition, retain a resumable authenticated migration checkpoint, verify the new
generation completely, then atomically activate it. No deletion of old data/keys until verification
and recovery-kit confirmation. If quota is insufficient for both generations, stop with original intact.
Explicitly confirm later cleanup; ciphertext deletion is not guaranteed secure physical erasure.

## Phase 06 encrypted backup format contract (design only)

Backups must preserve more than accepted server records. Proposed format `DoableBackup/1` contains
an authenticated snapshot manifest, encrypted chunks and passphrase/recovery envelopes for a fresh
random 256-bit **backup key**. This is a separate key from the active vault root. No ZIP compression
or arbitrary executable content is needed. Packaging and the final export/restore interface remain
Phase 06 work; Phase 03B must retain the data needed by this contract.

Snapshot contents include effective records, server shadows, aliases, immutable audits, every pending
intent and its original UUID/digest, terminal rejected/superseded intents needed for provenance,
conflict base/local/server versions, dependency graph, owner binding, applied stream epoch/cursor,
canonical-ID contract version and schema versions. Include the snapshot's local generation/revision.
Preserve unacknowledged operations even when their server acceptance is uncertain. Exclude Google
tokens, cookies, CSRF tokens, device bearer secrets, sessions and runtime key handles. Device and
operation UUIDs inside ciphertext are provenance, not reusable enrolment credentials.

Acquire the writer Web Lock, read a consistent snapshot of all relevant stores in a readonly
IndexedDB transaction, then release it. Decryption/export encryption runs outside that transaction.
Later edits are explicitly outside this backup's cut; the UI must report its cut and pending count.
If a consistent in-memory snapshot exceeds the approved bound, use a separately reviewed encrypted
staging snapshot; never export stores independently while writes race. Lock/cancel during export
discards unfinished output and leaves the live vault unchanged.

The bounded public header carries only magic/version, random backup ID, algorithm/KDF identifiers,
salts, wrapped backup key, length framing and supported-reader versions. Wrap the backup key under
an approved passphrase KEK and/or a key derived from the separately saved recovery secret with a
**backup-specific** HKDF context and salt. The secret itself is never inside the backup. An existing
unlocked vault handle does not substitute for entering/confirming the selected backup secret. The
recovery kit identifies the matching recovery secret; its vault-root envelope alone does not unlock
an independently encrypted archive without that secret. Backups remain decryptable without Google
when the correct passphrase or recovery secret is available.

Decrypt snapshot packets transiently and re-encrypt logical export records under the fresh backup
key. Use AES-256-GCM with unique nonces, 128-bit tags and AAD binding format, backup ID, chunk index,
schema and total count. A final authenticated manifest binds the ordered ciphertext hashes, exact
lengths, total chunks/records, snapshot cut and all included stores. Encrypt the manifest separately
with a reserved distinct nonce/purpose. Hashes alone are not authentication. Missing, duplicated,
reordered, mixed-backup or truncated chunks fail full validation; do not restore a partial archive as
complete. A proposed first implementation cap is 64 MiB total, 512 KiB per chunk, with explicit
bounded counts/lengths and KDF costs checked before allocating. Validate the cap against representative
synthetic history; no silent truncation, decompression bombs or partial-success labels.

Restore first parses bounded headers, verifies the wrapping envelope, every chunk and the manifest,
then validates schema versions, UUID contracts, entity relationships, aliases, dependency DAG and
intent digests. Unsupported future formats remain untouched and produce a compatibility error.
Known older versions require explicit tested adapters that retain original intents and audit
provenance. A failed secret, integrity check or migration never overwrites the active vault.

Prepare a fresh vault ID, random root/derived keys and inactive generation; re-encrypt all restored
logical data before atomic activation. Never reuse the old nonce ledger/key combination for new
writes. Retain the source backup and any current pending data until verification and explicit owner
confirmation. Restore is not an implicit merge or erasure: if a current vault exists, first preserve
it through a verified backup or retain it intact while staging; quota failure stops the operation.
An explicit reconciliation design is needed before combining two independently edited local vaults.

Restore can be read locally without server authentication. To resume sync, enrol a new device with
fresh credentials, verify the same authorised owner, query durable receipts by original operation
UUID and explicitly adopt only unknown intents as specified in SYNC_PROTOCOL.md. An old receipt,
superseded intent or unresolved parent must not produce duplicate credit or orphan loss. Do not trust
an archived cursor as evidence that the server still retains its epoch; resnapshot when required
while preserving the restored queue. Stale/current snapshots are compared by revisions, not timestamps.

Changing the live passphrase or deleting a recovery wrapper does not change existing backups.
Compromised old secrets may still decrypt old copies. Backup rotation requires creating and verifying
new archives and explicit retirement of old copies; browser code cannot guarantee secure erasure.
Without a backup, an evicted/erased/lost device's unsynchronised records cannot be reconstructed by
a recovery key, Google or the server. The recovery key recovers keys, not absent data.

## Locking, throttling and multi-tab behaviour

Keys and plaintext live only in a dedicated worker and transient UI/domain memory. Import keys
nonextractable, clear typed buffers best-effort, terminate the worker on lock, clear derived indexes,
DOM/private route state and in-memory fetch bodies. JavaScript garbage collection and browser/OS
memory copies prevent a guarantee of perfect zeroisation. No key serialization to IndexedDB.

Propose five minutes without trusted keyboard/touch/pointer activity while visible, plus immediate
lock on pagehide/background and explicit lock. Network responses, animations and background timers
do not reset inactivity. Before resume/display, check elapsed time and lock epoch; timers may have
been suspended. Honest timers/clock checks cannot provide tamper-resistant time against the device owner.
Physical tests must inspect app-switcher snapshots, background transitions and suspended tabs.

Each tab unlocks independently; never broadcast a passphrase or CryptoKey. Web Locks serialize writers,
sync, migrations and rotation; BroadcastChannel carries only invalidate/lock signals. Every commit
checks a vault generation and lock-epoch fence, so a crypto result prepared before lock cannot commit
afterward. A tab that misses messages must recheck persistent fences on focus and before writes.
If Web Locks are unsupported, fail closed for writes/enrolment with an explicit compatibility message;
do not improvise an unsafe localStorage lock. IndexedDB revision CAS remains the last guard.

Manual lock/sign-out warns about an unsaved form; approved encrypted draft autosave should preserve
accepted edits before they are labelled saved. Background termination can still lose unsaved in-memory
keystrokes. Never discard committed records, pending operations, conflict snapshots or children on lock.
No background private sync while locked. Requests already accepted by the server may finish after lock;
keep their operation IDs and recover receipts on next unlock rather than persisting plaintext replies.

Wrong-passphrase policy proposal: after five failures, delay 30 seconds; exponential doubling to a
five-minute cap, persistent attempt hint, no destructive wipe or permanent lockout. One KDF job at a
time across tabs. A disk-copy attacker can reset hints or run guesses elsewhere, so this throttling
does **not** stop offline brute force; strong secrets and KDF cost provide the protection. Do not store
a fast unhasalted password hash. Use generic wrong-secret-or-corrupt-envelope errors with recovery help.

## PIN and biometric quick unlock

Do not include either in the initial proposal. A numeric PIN used to wrap a locally stored key remains
guessable offline, regardless of a UI attempt counter. Web Crypto does not expose a general mobile
Secure Enclave/Android Keystore-backed PIN unwrap facility to this PWA.

A later separately reviewed option could use WebAuthn PRF with user verification to derive a wrapping
key: require actual credential creation/get PRF output, UV flags and successful offline round-trip on
every target device. Availability depends on browser and authenticator; passkeys may sync and may use
device PIN rather than biometrics. A biometric-success flag or ordinary WebAuthn signature alone is
not a decryption key. Unsupported/cancelled/changed credentials must fall back to the strong passphrase
or recovery kit without reducing protection. No such option is implemented or claimed supported here.
[WebAuthn PRF specification overview](https://developer.mozilla.org/en-US/docs/Web/API/Web_Authentication_API/WebAuthn_extensions#prf).

## Storage, migrations and script risks

Request `navigator.storage.persist()` after clear user context and report its actual result; monitor
`estimate()` as an approximation. Persistence may be denied and is not a backup: user clearing,
private browsing, storage pressure/browser policy and device loss can remove data. Handle quota/IO
errors without clearing the queue or deleting history. Origin changes create a different storage
boundary; domain migration needs an explicit export/restore plan.
[Persistence API](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist),
[browser quotas and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria).

Plain headers reveal existence, packet sizes/counts, coarse queue states, key/profile versions and
opaque grouping; filesystem timing can reveal usage. Dates, ratings, goals, notes, server identity,
relationship IDs and cursor are encrypted. Padding/batching could reduce size leakage but is not a
complete traffic-analysis defence. Do not persist clear derived insight caches or error-report payloads.

Separate IndexedDB structural version, record payload version, crypto-envelope version and sync
protocol version. Small Dexie versionchange transactions change indexes/store structure only; close
other connections on versionchange, show blocked upgrades, and never await crypto there. Encrypted
payload migrations run after unlock into staging with resumable checkpoints and generation CAS.
Unknown newer formats open no writable path; preserve bytes and provide upgrade/recovery guidance.

XSS is a key security limit, not solved by encryption. Future web CSP must restrict scripts/connect/
workers, prohibit arbitrary HTML/eval, encode text and avoid third-party analytics; isolate the official
Google sign-in surface as far as feasible. The existing API CSP is not the final web CSP. Pin/audit
dependencies, bundle WASM/fonts/assets, review any Google-control CSP exceptions, and do not cache
private responses. A malicious trusted-origin bundle can still capture secrets; don't claim otherwise.

## Exact recovery scenarios

| Event | What remains possible | What cannot be recovered automatically |
| --- | --- | --- |
| Forgotten passphrase, recovery kit and local data available | Recover root locally, set new passphrase, preserve pending/conflicts; no Google needed for decryption | Recovery does not validate server identity or bypass device revocation |
| Forgotten passphrase, no kit, data only on locked phone | Keep encrypted bytes; authorised Google login can populate a separate new vault from server copies | Google cannot decrypt the old vault; unsynced-only records are unavailable without its key |
| Lost phone | New phone + explicit owner Google sign-in downloads accepted server data; revoke old device online | Unsynced records on lost phone require an existing encrypted backup plus its key/kit |
| Browser data cleared/evicted | Recover accepted server data after login; restore available encrypted backup | A recovery secret alone is not a copy of records; no backup means unsynced data is lost |
| Google unavailable or account access lost | Enrolled vault still unlocks locally; existing backups can restore offline with their keys | No new authorised download/sync after session expiry; no first-account owner replacement |
| Owner needs a new Google identity | Separately approved administrator/account-migration process with independently verified ownership | Local vault/recovery secret alone must not automatically change server owner allowlist |
| Local wrapper/ciphertext corrupt | Kit can bypass damaged wrapper if data intact; unaffected records/verified backup can be recovered in staging | AEAD cannot repair corrupted ciphertext; never silently replace damaged records with empty values |
| Passphrase, kit and all data copies lost | Only accepted server records remain recoverable with authorised identity | Local unsynchronised data and keys cannot be reconstructed |

Backups must include their recovery wrapper/format metadata; copying encrypted record blobs without
the key envelope is not a recoverable backup. Each device has its own vault key/kit, even when syncing
the same server account. Enrolling another device downloads server data and re-encrypts it locally.

## Minimal visual changes proposed for approval

Original files and integrity hashes remain untouched. Preserve fonts, palette, SVGs, five tabs and
existing mascots; no new visual identity or mascot asset. Proposed changes apply only when later UI
implementation is authorised:

| Approved screen | Minimal change requiring owner approval |
| --- | --- |
| 02B `02b-offline-unlock.html` | Replace Local PIN/Show PIN/Forgot PIN with passphrase equivalents; retain seated mascot and layout; truthful recovery help |
| 03A `03a-offline-access-setup.html` | Remove PIN alternative; passphrase+confirmation, recoverability explanation and recovery-kit save/verify step in the existing setup flow |
| 03B `03b-install-and-readiness.html` | Separate vault/data prepared from shell-cache/install readiness; don't show all Ready before Phase 06 verification |
| 18B `18b-settings.html` | Change PIN → Change passphrase; five-minute lock setting, explicit Lock/Sign out/device revocation/erase distinctions and pending-data warning |
| 19A `19a-offline-status.html` | Derive saved/pending/conflict/rejected counts from committed state; last acknowledged sync; avoid false saved or synced labels |
| 19B `19b-reauthentication.html` | Preserve Continue offline and official Google control; distinguish expired session from revoked device or owner mismatch; no data deletion |
| 24B `24b-conflict-review.html` | Reason required for correction/resolution; show base/local/server and blocked-child count; Keep local means reviewed retry against current revision, not forced overwrite |
| 24A `24a-backup-and-restore.html` | In Phase 06, distinguish encrypted backup from plaintext CSV, backup-key requirement, pending/conflict inclusion and staged restore warning; no final interface built now |

Approval of these security changes is required before modifying the corresponding product flows.
The architecture does not alter any protected reference or regenerate hashes.
