# Phase 04B performance checkpoint

**Open for owner review.** [Desktop evidence and continuation](PHASE_04B_REPORT.md)
and [measurements](verification/PHASE_04B_RESULTS.json) cover the approved 04A
baseline and the current 04B implementation. No daily feature screens have begun.

| Desktop requirement | Evidence and disposition |
| --- | --- |
| History edit p95 at most 5 s | Passed across 20 edits per engine. WebKit p95 834 ms. Original WebKit single edit 118.33 s. |
| Routine dashboard p95 at most 1 s | Passed. Worst p95 369 ms. |
| Ordinary record and correction p95 at most 1 s | Open. Isolated WebKit 1010 and 1029 ms. Profile durable commit phases next. |
| Foreground responsiveness and recovery | WebKit 64 MiB total fell from 298.43 s to 172.16 s. Timer gaps reached 632 ms across engines. Investigate 1188.06 s WebKit queue recovery under load. |
| Storage and memory | Exact 8 MiB and 64 MiB limits and overflow rollback passed. Sampled working sets peaked at 754–1192 MiB. Verify peak allocation, pressure and foreground input on target devices. |

Before closing 04B, verify WebKit daily write p95 and resolve the long-queue
finding. Preserve all encryption, KDF, locking, receipt, validation, transaction
and recovery properties. Keep the 8 MiB change-group and 64 MiB snapshot limits.
No persistent plaintext cache or history pruning. Physical Android and iOS,
installed launch, storage eviction and production deployment remain release gates.
