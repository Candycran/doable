# Independent offline domain services (Phase 03B.2)

Use `LocalDomain` and `LocalQueries` with the existing unlocked `Vault`. These are browser TypeScript
services for future reusable React Native TSX screens. They contain no fetch, server runtime,
authentication, transport, service worker or feature UI. Python/FastAPI remains authoritative online.

```ts
const domain = new LocalDomain(vault);
const queries = new LocalQueries(vault);
const command = {
  command_id: crypto.randomUUID(), // Allocate once; retain until receipt/retry is resolved.
  type: "vision.create" as const,
  entity_id: crypto.randomUUID(),
  payload: { vision: "Owner-entered vision", annual_direction: "Owner-entered direction" },
};
const receipt = await domain.execute(command);
// Only now may a caller show Saved on device. A rejected promise is not a save acknowledgement.
```

The example is documentation, not seed data. Do not put private input in a URL, analytics, log,
localStorage, AsyncStorage or a second persistence system. Bind `vault.onLock` to clear UI state and
query results. Services hold no long-lived decrypted index. Caller-owned copies cannot be erased by
the vault; JavaScript reference clearing is not guaranteed physical memory erasure.

## Modules and contracts

| File | Responsibility |
| --- | --- |
| `entities.ts` | Entity types, discriminated command inputs, local revision/audit contracts |
| `validation.ts` | Shared allowlisted request metadata plus equivalent local semantic validation |
| `calculations.ts` | Unchanged 46-fixture Phase 02 calendar, recurrence and exact scoring calculations |
| `planning.ts` | Transient entity index, relationship checks, canonical immutable occurrence proposals |
| `commands.ts` | Lifecycle validation, multi-record change sets, aliases, audits and immutable intents |
| `queries.ts` | Records/archives, proposed/confirmed weeks, today, scores, insights, history and pending order |
| `contracts.ts` | Canonical JSON/digest, UUIDv5 identity, dependency ordering and blocked representation |

All mutations require a fresh `command_id` except an exact retry of the same command. Existing-entity
edits require `expected_revision`, which is a **local** revision. Journal creation uses zero; subsequent
revisions require a reason and preserve the original local journal ID. `entity_id` identifies the
parent for activity/outcome creation, the activity/outcome for corrections, and the source for copy.
`cycle_id`, `week`, `day` and `kind` provide typed command context; runtime validation remains mandatory.
No success result includes a fabricated server revision, alias assignment, acknowledgement or credential.

Commands: vision create/edit/archive; cycle create/edit/start/end/archive/copy; goal create/edit;
habit create/edit/archive; schedule append; week confirm/revise; activity record/extra/correct;
outcome record/correct; journal save (morning/evening/note/review/retrospective); late declaration.
Goal `active` changes provide activation/deactivation. Schedule `enabled` versions provide prospective
pause/resume. Retrospective `reset_week` is an optional unscored reset reflection flag with reflection
fields, not a thirteenth execution week. No new feature is implied by the command surface.

## Transactions and encrypted addresses

`Vault.transact` holds the same origin-wide writer Web Lock from decrypt/read through validation,
nonce reservation, encryption and commit. It checks the authenticated header and lock epoch and
rechecks every packet revision inside the final IndexedDB transaction. No API call occurs inside it.
Cooperating tabs rebuild transient indexes from fresh encrypted records inside that lock, including
the one-active-cycle, five-active-goal and journal/occurrence uniqueness checks.

The final atomic transaction contains all affected records, before/after audits, immutable outbox
intents, aliases, command receipt and causal head. Failure retains the previous state; consumed nonce
reservations remain. Nonces are reserved in bounded groups **before any packet encryption**. Maximum
5,000 writes and 8 MiB combined plaintext per command; existing per-packet and encryption-attempt
budgets still apply. Weekly confirmation is bounded to 2,200 occurrences. No destructive generation
cleanup is added. No async crypto is performed within a live IndexedDB write transaction.

Domain IDs (especially predictable UUIDv5 occurrences), dates, relationships, aliases, values and
derived insights are encrypted. Record/alias packet addresses are independently random UUIDs.
The permitted opaque outbox operation UUID, purpose, ciphertext length and envelope revision remain
observable under the B.1 metadata contract. There are no plaintext domain/date indexes.

## Identities, revisions and operations

Canonical namespace: `103a989a-5338-4c7d-8499-09e1ecdd762f`. Plan name: `cycleId:week:number`;
occurrence name: `cycleId:habitId:effectiveWeek:week:day:YYYY-MM-DD` or
`cycleId:habitId:effectiveWeek:week:slot:number`, exactly as Phase 02. UUIDv5 uses the RFC byte layout
and UTF-8 name. One-offs and client-owned definitions use allocated UUIDs. Vision/journal aliases
have `canonical_id: null` until B.3 receives a real mapping.

New entities use `base_revision: 0`; updates use `base_revision: null` plus `base_from_operation`.
Local revisions increment independently; all accepted server revisions remain null in this checkpoint.
Each intent records protocol/schema versions, unbound device provenance, entity reference, command
type, validated payload and routing context, client UTC timestamp, applicable record date, dependency
IDs and SHA-256 digest. Client time is explicitly untrusted; audit receipt time is null.

The encrypted vault-wide causal head provides a conservative total order. Each command depends on
that head and its primary predecessor; additional parent edges are bounded to twenty. All older
parents remain transitively included through the head. This avoids dropping parent causality but can
block unrelated later work behind an unresolved earlier operation. B.3 must preserve this evidence
and offer explicit, audited resolution; it must not bypass dependencies or silently drop children.

Copy produces fresh definitions and an immutable manifest of allocated IDs. At most thirty entries
per `cycle.copy.manifest` intent are chained; the final copy references their IDs and full digest.
Manifest staging has no independent domain effect. B.3 must validate/assemble it before one atomic
server copy, map all affected entity revisions, and retain incomplete manifests for recovery.
All local copy records, manifest parts and the final intent commit in one vault transaction.

`late.declare` adds a separately identified supplemental intent linked to the original UUID/digest.
It never mutates that original intent. An already declared late command carries its reason from the
start. Neither implies server acceptance. Confirmed occurrences and original/additive denominators
remain immutable; later schedules cannot alter them. Corrections retain before/after history.

## Parity, bounds and disconnected limits

The wire profile is deliberately strict: allowlisted fields, valid Unicode, code-point lengths,
exact lowercase UUIDs, exact calendar dates, safe integer counters and decimal **strings** with up
to twelve integer and six fractional digits. No exponent/leading-plus/leading-zero decimal spelling.
Negative zero is normalised without losing fractional precision. Partial vision edits preserve absent
versus explicit null. Canonical JSON sorts UTF-16 keys, preserves Unicode without NFC, rejects
unpaired surrogates/undefined/sparse arrays/floats, and encodes valid strings as UTF-8 for hashing.
This is the safe-integer subset of [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785.html), not a general
JCS library. Identity follows [RFC 9562](https://www.rfc-editor.org/rfc/rfc9562.html).

`shared/contracts/domain-inputs.json` is checked against the real Pydantic models. Python's
`offline_contracts.validate_wire` applies strict wire types then those existing semantic validators;
it is a future-sync/test helper, not a new endpoint or replacement server validator. Direct Phase 02
APIs retain their earlier coercions and HTTP errors. Shared fixture validity is independently written;
UUID known answers use Python's standard RFC implementation, not copied TypeScript outputs.

The 12 KiB full-intent UTF-8 bound can reject a command whose individual Unicode fields are valid;
it fails before committing anything. No silent truncation. Browser Intl must support the selected
exact Python/IANA timezone name; runtime tzdata differences still need DST/device verification.
UUIDs share one local entity namespace, a stricter cross-type collision rule than separate SQL tables.

Local validation cannot prove server receipt time, cross-device uniqueness, current remote revisions,
owner/device authorisation, or eventual acceptance. B.3 handles these without deleting rejected local
records. All operations are `awaiting_enrolment`; missing dependencies yield `blocked_dependency`.
Enrolment must attach transport/adoption evidence without changing an unbound immutable intent.
There is no synchronisation success claim in B.2.

The implementation decrypts snapshots per command/query. This makes concurrency and locking explicit
but costs time proportional to local history. Large archives/physical phones require profiling before
release; do not infer phone responsiveness from desktop engines. Offline launching/installation and
packaged encrypted backup remain Phase 06; local at-rest encryption is not end-to-end encryption.

## Phase 03B.3 integration

The preceding B.2-only status is historical. See [sync/README.md](../sync/README.md) for implemented
transport and reconciliation. Commands/queries remain network-independent and use the same vault.
They now project validated encrypted server generations, retain canonical IDs on imported records,
use real accepted revisions and overlay newer pending local edits. Journals/visions created locally
retain encrypted aliases; aliases are never fabricated from a presumed server acknowledgement.

New commands depend on actual parents/predecessors and required lifecycle definitions, not the old
vault-wide head. Immutable bounded dependency-join trees preserve large fan-in. Existing old intents
are untouched and can only lose a conservative edge through explicit new-UUID supersession.
New weekly confirmation intents specify `proposal_encoding: decimal-canonical-v1` to avoid SQL
decimal-padding differences. The server still verifies the original B.2 digest profile for old intents.
Archived habit edits are now refused, matching the existing Phase 02 PostgreSQL archive trigger.
