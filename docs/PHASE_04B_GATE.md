# Phase 04B performance checkpoint

Planned only. Owner approval of 04A is required before work begins. This checkpoint
precedes the daily execution interfaces. The following findings are mandatory release
requirements from [03B.4](PHASE_03B4_REPORT.md).

| Desktop observation | Required investigation |
| --- | --- |
| WebKit local edit with maximum history took 118.33 s | Separate record selection, decryption, validation and commit time. Verify foreground responsiveness. |
| WebKit 64 MiB snapshot processing took 298.43 s including the retained query | Separate download, staging, activation and query time. Compare with the 1 MiB case. |
| Sampled browser working sets reached roughly 1.0 to 1.2 GiB | Measure peak allocation, pressure and interrupted recovery. Account for shared pages and sampling limits. |

First action after approval is to instrument the existing synthetic
`frontend/tests/sync/limits.mjs` workload around the retained-history command
and snapshot steps. Reproduce once on WebKit, compare the saved Chromium and
Firefox evidence, and identify which operation accounts for the delay before
changing implementation. Record before/after timings, memory, owner-reviewed
acceptance targets and residual risks before starting daily UI work.

Keep the 8 MiB group and 64 MiB snapshot limits. Preserve all encryption, KDF,
locking, receipt, validation, transaction and recovery properties. No persistent
plaintext cache, loss of historical or pending records, or broad redesign.
Desktop results cannot qualify mobile memory, storage eviction or installed launch.
Physical Android and iOS verification remains a release gate.
