# Phase 04B desktop performance

**Verified work in progress. Owner review required.** WebKit daily writes
exceeded the 1 s objective even in isolation. Phase 04B remains open. Branch `phase-04-core-mobile-ui`, implementation
`3d519ac`, starting point `b011aa9`. [Sanitised measurements](verification/PHASE_04B_RESULTS.json).
No screens or later phases. The desktop objectives are engineering targets.

## Daily work

Each cell gives median / nearest-rank p95 / maximum in milliseconds. The offline
test spans 12 weeks, a browser process restart and 92 commitments. It checks
that each dashboard reflects the last committed log. The separate maximum test
edits 20 distinct visions across 8,058 retained rows after a 64 MiB snapshot
and 8 MiB group. Each edit includes durable commit. Setup and the initial
full list query are outside the edit clock, as in 03B.4.

| Engine | Record, n=33 | Correct, n=22 | Dashboard, n=33 | Maximum history, n=20 |
| --- | --- | --- | --- | --- |
| Chromium | 24.2 / 43.9 / 48.9 | 21.5 / 33.4 / 55.5 | 16.1 / 28.9 / 39.2 | 39.7 / 51.3 / 58.8 |
| Firefox | 106 / 189 / 204 | 104.5 / 166 / 285 | 65 / 155 / 266 | 142.5 / 229 / 235 |
| WebKit | 851 / 1002 / 1075 | 899.5 / 981 / 988 | 273 / 369 / 500 | 769 / 834 / 840 |

All retained edits met the 5 s target. Under overlapping test load WebKit
recording missed the 1 s target by 2 ms at p95. That sample spent 663 ms
in commit. Other daily p95s in that run were within 1 s.

A second WebKit lifecycle ran with no competing test jobs. Its recording
latencies were **948 / 1010 / 1014 ms** (33 samples), corrections were
**968 / 1029 / 1034 ms** (22) and dashboard reads were **305 / 369 / 369 ms**
(33). Median commit took 596 ms for records and 609.5 ms for corrections.
The preliminary batch experiment reached 952 / 950 ms p95 for writes. It
used an earlier revision and cannot qualify the final implementation.
These samples share a machine and growing vault. They do not establish
production tail latency.

## Diagnosis and changes

03B.4 measured single maximum edits at 26.95 / 26.82 / 118.33 s for
Chromium / Firefox / WebKit. The one instrumented WebKit reproduction took
42.77 s. Opening 330 packets took 38.81 s, selection 1.75 s, projection
113 ms, validation 1.40 s and commit 599 ms. Planning includes projection
and validation. Worker time includes messaging, HKDF, GCM, decoding and parsing.

- Twelve 240 KiB WebKit conversions took 539 ms to encode and 1,020 ms to decode.
  Native hex conversion with a bounded portable fallback took 3 and 7 ms.
  Both paths enforce the same lowercase alphabet, length and format.
- Selection resolves aliases and the active generation inside the vault writer.
  Validated encrypted activations carry optional page ranges. A missing selected
  packet aborts planning. Legacy or fragmented directories above 1,024 pages
  fall back to full reads. No durable plaintext index or decrypted cache.
- Vision edits and archive use the selected pages. `LocalQueries.dashboard`
  returns the cycle, daily data and score in one read. Today shares the same
  projection. Daily reads can still include other cycles and local overlays.
  The existing tabs do not issue a historical query on navigation.
- Read shadow ciphertext and preflight writes in groups of 16. The serial
  worker derives one purpose key per bounded batch of up to 32 packets and
  512 KiB. It authenticates every packet and settles the whole batch before
  returning. Epoch, writer, nonce reservation, revision, recovery and atomic
  commit checks remain in place. No history, generations or intents are pruned.
- Staging reuses the canonical byte length. Activation hashes canonical page
  contents as one flat array, yields between chunks and still validates the
  complete generation before advancing the cursor. Full projection remains
  necessary at activation. The temporary digest buffer is bounded and cleared.
- The new maximum edit opened 11–68 packets as pending work grew. WebKit
  median opening fell to 62.5 ms. Median commit was 532.5 ms.

## Snapshot and pressure observations

Seconds, one run per engine and size. Total includes the retained query.
Download sums intercepted page fetch and body time. Stage and activation
include nested database and crypto work. Server setup, protocol overhead
and scheduling also affect the total. Baseline totals come from 03B.4.

| Engine | MiB | Before total | After total | Download | Stage | Activate | Query |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chromium | 1 | 3.09 | 1.25 | 0.46 | 0.11 | 0.05 | 0.04 |
| Chromium | 64 | 145.16 | 73.14 | 30.38 | 10.29 | 4.30 | 3.52 |
| Firefox | 1 | 2.85 | 1.65 | 0.55 | 0.17 | 0.05 | 0.04 |
| Firefox | 64 | 190.07 | 105.75 | 32.45 | 35.74 | 5.75 | 4.20 |
| WebKit | 1 | 4.69 | 4.00 | 0.28 | 2.33 | 0.52 | 0.30 |
| WebKit | 64 | 298.43 | 172.16 | 21.63 | 119.61 | 8.02 | 6.84 |

The instrumented WebKit baseline was 259.66 s including 131.89 s staging,
49.05 s activating and 37.35 s querying. The final 269-page bootstrap still
spent 68.03 s in nested commits. The retained 8 MiB group took 12.63 /
22.43 / 38.87 s. Exact limits, one-byte overflow rejection, storage failure,
unchanged applied cursor, preserved records and missing-page rejection passed
on all three engines. Maximum fixtures ran sequentially alongside smaller tests.

| Engine | 03B.4 MiB | Final MiB | Samples | Longest 64 MiB bootstrap timer gap |
| --- | ---: | ---: | ---: | ---: |
| Chromium | 1037.5 | 875.8 | 13 | 632 ms |
| Firefox | 1231.8 | 1192.3 | 21 | 400 ms |
| WebKit | 1066.8 | 754.1 | 46 | 518 ms |

Windows working sets sum browser descendants at 10 s intervals. They can
double-count shared memory and miss peaks. These are not allocation traces.
The 50 ms foreground timer stayed active but the largest gaps remain visible.
WebKit's maximum bootstrap gap fell from 4,234 to 518 ms. Input-to-paint
and competing writes waiting on the writer remain unqualified. Profile
durable IndexedDB writes, full projection and per-process allocation under
real storage pressure before release. Preserve durable nonces and atomicity.

## Integration and recovery

| Desktop scenario | Chromium | Firefox | WebKit |
| --- | ---: | ---: | ---: |
| Resnapshot with 110 pending, seconds | 1.15 | 0.65 | 2.58 |
| Sync with 113 queued, seconds | 86.80 | 125.36 | 1188.06 |
| 03B.4 sync with 113 queued, seconds | 166.36 | 185.56 | 507.03 |
| Interrupted 100-habit copy recovery, seconds | 3.19 | 3.81 | 15.64 |

Each timing is one observation. The WebKit queue took over twice as long as
the prior run. Other browser processes were active. The cause is unresolved.
No queue timing is a percentile. Recovery preserved the chain, receipts,
audit evidence and scores. Chromium reported the same rounded 24.5 MB heap
at both snapshot sizes. Firefox and WebKit exposed no heap counter. Precise
peak allocation remains unverified.

All 16 distinct FastAPI/PostgreSQL browser cases passed on the final
implementation, including the 100 embedded scenarios counted once. They
covered two independently enrolled devices, offline weeks and reconnection,
Python/TypeScript score parity, conflict and supersession, failed transactions,
receipt retries, auth expiry, revocation, archive and definition-only copy.
One earlier WebKit lifecycle ran before worker batching and was superseded.
Reused 253 server cases from [03B.4](verification/PHASE_03B4_RESULTS.json).
The entire backend tree, tests and Python lock are unchanged from `86d9185`.
No repeat of the unaffected server suite.

## Verification and continuation

TypeScript and formatting passed, with 129 unit tests. All 76 vault and
24 offline cases passed. Chromium supports the real quota override. Firefox
and WebKit used injected quota failures. A long disposable Windows profile
path produced an IndexedDB open error once. A shorter path passed. An early
overlap left about 375 MiB free and raised Firefox recording p95 to 1,519 ms.
The focused rerun measured 334 ms before worker batching.

Expo Doctor initially passed 19/20. Updating the existing Expo and Router pins
to 58.1.4 and 58.1.1 restored 20/20 and SDK compatibility. Test client and
worker hashes matched before and after. Both vulnerability audits passed.
Both web builds and 04A secure-access regressions passed on all three engines.
The 12 foundation checks passed. The 54 protected references, approved assets
and backend tree are unchanged. `python scripts/check_repository.py` found
zero issues in 366 candidates. `python scripts/check_history.py` found zero
in 521 reachable blobs through the preceding checkpoint. The staged hook
checks the final evidence again before commit. No private fixture contents,
profiles, credentials or databases are evidence.

Reproduction used `npm --prefix frontend run typecheck`, `npm --prefix frontend test`,
`node scripts/check_typescript_format.mjs`, `npm --prefix frontend audit --audit-level=low`,
`uv run --project backend --frozen pip-audit`, Expo `check:expo`, `doctor` and
`build:web`. A separate synthetic export used the 04A UI runner per engine.
Browser harnesses used `DOABLE_PROFILE=after` and the cached Playwright engines.
Run `node frontend/tests/vault/run.mjs` with and without `--domain`.
The focused daily filter is `VAULT_TEST=D01` and `VAULT_ENGINE=webkit`.
PostgreSQL used `uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin`
with bounded filters for `combined_acceptance`, `real_browser_reconnection`
and `activity_receipt_restarts`. Source digests beginning `129cef7` and
`6b11c03` straddle the Expo patch update. Both produced the same browser
bundles. The isolated WebKit baseline began at `feffa8b`.

**Exact next action after review** is to instrument `Vault.commit` on a small
WebKit fixture. Time preflight, durable nonce reservation, sealing and final
revision checks and writes separately. Compare a bounded read of prior
revisions inside the same atomic transaction with the current individual
reads. Repeat a short queued acknowledgement chain with and without competing
load to separate re-projection and write costs. Keep both durability barriers,
per-record authentication, lock fences and all rollback assertions. Recheck
the isolated 12-week distribution before closing 04B.

Physical Android and iOS, installed PWA, offline cold launch, storage pressure,
live authentication and production deployment remain outstanding. No Phase 04C
work is authorised by this report.
