# Phase 04B performance work in progress

Desktop evidence only. The starting point is b011aa9. Instrumentation lives in the
isolated sync test bundle. WebKit processed 64 MiB through the retained query in
259.66 s. Staging took 131.89 s and activation took 49.05 s. The retained read
spent 33.91 s opening encrypted packets, 1.56 s selecting them and 1.85 s planning.
These nested timings cannot be added together across phases.

Twelve synthetic 240 KiB conversions on WebKit took 539/1020 ms encode/decode
before and 3/7 ms after the byte conversion change. The ciphertext representation,
size checks, lowercase alphabet, crypto and KDF are unchanged. String validation
counts Unicode code points once. TypeScript passed, 128 unit tests passed and
the formatter found zero differences.

Next, finish the single original WebKit limits run and retain its edit timings.
Bound shadow reads, select authenticated pages inside the existing writer and
measure repeated commands and daily queries. Run browser integration, maximum
limits, secure access, build, audit, history and reference checks before review.
Physical devices, installed launch and deployment remain unverified.
