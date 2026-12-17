# Phase 04B desktop performance

The follow-up starts at approved checkpoint `1fc2fcf` on
`phase-04-core-mobile-ui`. [Sanitised measurements](verification/PHASE_04B_RESULTS.json)
preserve the earlier run separately from the new `followUp` object.
All measurements use disposable synthetic desktop browser profiles.

## Isolated WebKit results

The same offline 12-week workload includes 92 commitments and a browser
process restart. The nearest-rank p95 objective is 1,000 ms. Each daily
measurement spans the real domain call through completion. Saves include
durable commit. The table reports milliseconds.

| Operation | n | Previous p95 | Median | New p95 | Maximum |
| --- | ---: | ---: | ---: | ---: | ---: |
| Record | 33 | 1010 | 686 | 797 | 798 |
| Correct | 22 | 1029 | 715 | 855 | 868 |
| Dashboard | 33 | 369 | 267 | 332 | 333 |

| Median commit component, ms | Record | Correct |
| --- | ---: | ---: |
| Preflight and serialisation | 31 | 51 |
| Durable nonce reservation | 184 | 183.5 |
| Worker sealing | 66 | 66 |
| Revision reads and checks | 15 | 30 |
| Packet write requests | 67 | 66 |
| Atomic transaction including header check and completion | 114 | 119 |
| End-to-end commit | 393 | 418.5 |

Revision and write requests are inside the atomic transaction. Insert-only
uniqueness is checked during the write. Component medians do not add to the
median total. The previous commit medians were 596 and 609.5 ms. Nonce
reservation is now the largest component and remains a separate transaction.

## Two focused rounds

The short WebKit fixture uses one acknowledged vision followed by eight
dependent offline edits and real PostgreSQL acknowledgements. Times are
seconds for a single pass on each revision. All digests and receipt
identities matched. Selection, opening and commit are parts of the drain.

| Stage | Eight offline commits | Drain | Selection | Opening | Commit during drain | Packets opened |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Approved WIP | 4.16 | 22.62 | 5.42 | 1.81 | 9.28 | 1683 |
| Round 1 | 4.18 | 20.72 | 4.72 | 1.33 | 8.82 | 983 |
| Round 2 | 3.53 | 19.39 | 2.07 | 1.50 | 8.78 | 983 |

1. Group nonce budget charges by purpose key, account for each attempt and
   batch database requests inside the existing transactions. Select the
   requested sync state or outbox row directly. Resolution still reads the
   original operation. Full activation and receipt validation continue
   without reading unrelated local records, history and conflicts. Ordinary
   offline commit time barely changed in round 1.
2. Enforce expected revision zero with IndexedDB insert-only writes. Updates
   still authenticate the previous packet and compare revisions inside the
   final transaction. A failed insert can consume reserved nonces but cannot
   overwrite data. Read contiguous shadow keys in bounded ranges, checking
   each address. Sparse page selections retain exact-key reads.

The original vault format, KDF profiles, AAD, writer lock, epoch fencing,
immutable intents, full server validation and cursor/receipt semantics
remain in force. No durable plaintext or historical pruning. The encrypted
activation directory and shared daily projection from the approved checkpoint
remain in use. Profile probes run only in isolated test bundles.

## Controlled 113-operation recovery

A single WebKit run with no competing browser jobs drained the queue in
**344.125 s** after response loss and a browser restart. Prior observations
were 1188.056 s with competing jobs at `1fc2fcf` and 507.03 s in 03B.4.
The code and load changed together, so the difference cannot be attributed
entirely to either. The isolated short runs independently show that reducing
database requests and authenticated reads helped.

The 552 commit calls took 109.83 s, including 49.67 s for nonce reservation.
Selection took 65.62 s and authenticated packet opening took 86.08 s across
135,537 packets. Projection and validation took 0.339 s together. Staging
took 112.80 s, receipt acknowledgement 83.67 s and activation 85.97 s.
Those storage calls include the database and worker timings. Network, retries
and scheduling are also inside the drain. Repeated reads and durable
transactions remain significant costs for long dependency chains.

All 113 receipts matched the original operation IDs and recomputed intent
digests. Pending work and audit history survived session expiry, renewed
authorisation and epoch resnapshot. The same case checked conflicts, child
supersession, independent progress, revocation and authorised recovery.
The browser handled 35 synthetic clicks during the drain. The longest gap
on a 50 ms timer was 99 ms. These observations do not measure input-to-paint
or the waiting time of a concurrent vault writer.

## Continuation

The daily and controlled queue checks passed. TypeScript, 129 unit tests,
formatting, Ruff and 12 foundation checks passed. Finish the serial vault,
offline, sync and boundary regressions before closing the gate. Reuse the
saved queue and isolated daily timings in the results file. Keep physical
device performance, allocation pressure, installed launch and live deployment
open for release verification.
