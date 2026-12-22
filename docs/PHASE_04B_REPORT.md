# Phase 04B desktop performance

**Desktop acceptance met. Awaiting owner review.** The follow-up starts at approved checkpoint `1fc2fcf` on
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

## Regression results

A second WebKit lifecycle confirmed recording, correction and dashboard
p95 of 795, 833 and 367 ms. Chromium reached 52.2, 44.6 and 43.9 ms.
Firefox reached 80, 84 and 65 ms. Counts per engine match the isolated
run. The two WebKit runs are separate observations.

| Engine | History edit median / p95 / max, ms | 64 MiB total, s | 8 MiB group, s | Queue, s | Sampled peak MiB |
| --- | --- | ---: | ---: | ---: | ---: |
| Chromium | 36.1 / 47.6 / 69.1 | 48.71 | 11.23 | 98.86 | 1247 |
| Firefox | 94 / 132 / 133 | 58.21 | 12.63 | 81.62 | 1379 |
| WebKit | 617.5 / 683 / 684 | 147.71 | 28.67 | 344.13 | 580 |

Each engine committed 20 edits across 8,058 retained rows. The 5 s p95
objective passed. The original WebKit observation was 118.33 s for one edit
and 298.43 s for one maximum snapshot. Snapshot totals include the retained
query. Exact limits, one-byte overflow rejection, cursor and record preservation
under quota failure and interrupted copy recovery passed. The 110-operation
WebKit resnapshot took 2.02 s. The 100-habit interrupted copy recovered in
1.81 / 2.27 / 10.12 s respectively. Queue, snapshot and copy timings are single
observations per engine.

The first Chromium recovery run exhausted the test harness's 12 attempts.
It polled at one-second intervals during backoff. The focused rerun observed
HTTP 429 and honoured the actual 60 s Retry-After header. That wait is
included in 98.86 s. Only the harness changed. The server limits, client
backoff, attempt cap and receipt assertions stayed intact. All three engines
verified 113 matching receipts.

## Verification scope

New checks on implementation `31d85b6` used serial browser workloads.
The Chromium harness wait correction followed that checkpoint.

- The disposable PostgreSQL runner executed 13 distinct regression cases
  covering recovery, conflicts, restart credit, limits and reconnection
  with 91 embedded scenarios, plus one WebKit short-queue diagnostic.
  Repeated diagnostics and the superseded failure are excluded.
- The vault runner passed 79 scenarios including repeated-key budget charging,
  nonce collision rollback, duplicate inserts and failure in the second write
  batch. The offline runner passed 24. Firefox and WebKit lack Chromium's
  quota override. Injected quota failures ran on every engine.
- TypeScript, 129 unit tests, formatting, Ruff and 12 foundation checks
  passed. The protected references and assets are unchanged.
- The production and synthetic web builds and 04A secure access checks
  passed on all three engines. WebKit timed out once waiting for the Today
  tab after ArrowRight at line 204 of the UI runner. An unchanged isolated
  rerun passed. The cause of that intermittent timeout is unconfirmed.
  npm and frozen Python audits found no known
  vulnerabilities.
- The server application and dependency locks match the approved checkpoint.
  The unaffected server-only evidence remains applicable. The earlier
  two-device 12-week combined suite is historical evidence only. It was
  outside this focused rerun. The daily lifecycle, multi-device recovery,
  receipt integrity and conflict checks above are fresh.

Reproduce the daily sample with `DOABLE_PROFILE=after`, `VAULT_ENGINE=webkit`,
`VAULT_TEST=D01` and `node frontend/tests/vault/run.mjs --domain` using the
cached Playwright browsers. For PostgreSQL use `scripts/run_postgres_tests.py`
with `DOABLE_PROFILE=after` and the individual filters `short_queue_profile`
and `combined_acceptance and recovery and webkit`. Run one at a time.
The timing probes collect counts and durations only.

## Release limitations

Windows working sets sum processes sampled every 10 s. Shared pages can be
counted twice and peaks missed. Chromium and Firefox samples exceeded the
previous 876 and 1192 MiB observations. The maximum bootstrap timer gaps
were 568, 254 and 380 ms respectively. Keep allocation profiling, interaction
latency during large imports and storage pressure as release checks.
Desktop verification cannot qualify physical Android or iOS, installed PWA,
offline cold launch, production authentication or deployment. Stop for owner
review before Phase 04C.
