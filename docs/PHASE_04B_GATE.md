# Phase 04B performance checkpoint

**Desktop criteria met. Awaiting owner review.** [Report](PHASE_04B_REPORT.md)
and [sanitised results](verification/PHASE_04B_RESULTS.json) distinguish the
approved baseline from the follow-up. No Phase 04C work has started.

| Requirement | Desktop result |
| --- | --- |
| Record and correct at p95 within 1 s | Isolated WebKit 797 / 855 ms. Repeat 795 / 833 ms. Chromium and Firefox also passed. |
| Dashboard p95 within 1 s | Isolated WebKit 332 ms. Highest regression p95 367 ms. |
| Retained-history edit p95 within 5 s | 20 committed edits per engine. Chromium 47.6 ms, Firefox 132 ms, WebKit 683 ms. |
| Investigate 1188.06 s queue | Short isolated diagnostics identified database and repeated opening costs. Controlled WebKit 344.13 s, all 113 receipts matched, 35 clicks and longest timer gap 99 ms. Load and implementation both changed. |
| Guard storage and recovery | Exact 8 MiB groups and 64 MiB snapshots, overflow rejection, failed transaction recovery, lock and receipt checks passed. |

Release still requires physical Android and iOS measurements, allocation and
eviction tests under pressure, installed offline cold launch, real identity
and deployment checks. Sampled browser working sets reached 1379 MiB and
bootstrap timer gaps reached 568 ms. Large imports and long queues remain
material usability risks. Preserve all cryptographic and durability guarantees.
