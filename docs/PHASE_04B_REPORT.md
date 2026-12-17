# Phase 04B desktop performance

**Verified work in progress.** Branch `phase-04-core-mobile-ui`, implementation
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
in commit. Other daily p95s were within 1 s. Keep the concurrent result
when assessing the separate isolated run. These samples share a machine and
growing vault. They do not establish production tail latency.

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
No private fixture contents, profiles, credentials or databases are evidence.

Next, finish WebKit recovery, reconciliation and the final two-device lifecycle.
Run one isolated WebKit daily measurement, then finalise the decision, report,
history, security and protected-reference checks. Physical Android and iOS,
installed PWA, offline cold launch, live authentication and production
deployment remain outstanding.
