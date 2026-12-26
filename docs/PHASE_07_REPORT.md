# Phase 07 release-readiness review

**Release blocked · desktop checkpoint · 26 December 2026**

[Machine-readable results](verification/PHASE_07_RESULTS.json) · [Synthetic captures](verification/phase07/) · [Device tests](PHASE_07_DEVICE_PLAN.md) · [Deployment and recovery](../deploy/README.md)

## Handoff

The approved Phase 06 branch and GitHub matched `0ea2d4e`, and main matched `b2e826f`. The tree was clean. The last Phase 06 diff from `38f87a5` contained only its report, results and screenshots. The [earlier implementation evidence](PHASE_06_REPORT.md) remained valid up to the dependency change. Twelve foundation checks, whitespace, both repository scans (579 candidates each) and 837 historical blobs passed before handoff.

The SDK compatibility check failed and Expo Doctor passed 19/20. [PR #3](https://github.com/Candycran/doable/pull/3) stayed open while `7029b57` updated only the three direct pins and lockfile on the Phase 06 branch. Expo 58.1.5, expo-linking 58.0.18 and expo-router 58.1.2 passed compatibility and Doctor 20/20. An offline lock-only resolution from the prior lock produced the same package-change counts. No new direct dependencies. npm warned about esbuild install-script approval. No script approval or override was added. Worker compilation and the production export succeeded.

GitHub reported unprotected main, clean mergeability, zero check runs and zero commit statuses. No CI pass is inferred. After the local gates passed, GitHub created merge commit `92cc5b5` with parents `b2e826f` and `7029b57` and the exact patch tree. Local main fast-forwarded to it. `phase-07-release-qa` started there. Implementation checkpoint `bee69ea` adds the release factory, runbook, device plan and focused tests. This report and the results form the evidence checkpoint. No Phase 07 merge, release tag, paid resources, deployment or production data migration.

## Acceptance matrix

| ID | Verified with synthetic desktop data | Remaining gate |
| --- | --- | --- |
| AT-01, AT-12 | Installed desktop Chrome via CDP, confirmed standalone launch after process closure with the origin unavailable, unlocked and logged offline. Firefox and WebKit restarted browser profiles. Fresh Chrome import recovered pending data after deliberate origin clearing and online re-preparation. | No physical or hosted passes. Complete both phone matrices including device reboot and the entire first-use journey offline. |
| AT-02–05 | 129 unit tests, PostgreSQL domain checks, real WebKit 12-week offline restart and archive/copy, Chromium daily, planning, review and correction journeys. The WebKit fixture ended at 24/92, preserving history. | Device interaction and maximum-load comfort. |
| AT-06 | Production-mode FastAPI test client, PostgreSQL 18.7, negative identity and authorisation tests, reviewed grants, audits and desktop CSP probes. | Live issuer, Google button, TLS termination, infrastructure, security and operational approval. |
| AT-07 | Three-engine wrong kit/owner, tampering, framing, interrupted write, unpublished header and preserved source checks. Chrome quota refusal retained committed data. Two fresh vaults each imported an older archive against newer server state. Both recovered the same receipt and sent no operations. | Real file pickers, natural eviction, OS kills, maximal archives, managed database restore drill. |
| AT-08 | Secure access in three engines. Chromium visual captures, focus, target size, narrow layouts, keyboard simulation and reduced-motion events. All 54 original references and seven GIFs unchanged. | Physical zoom, input, screen readers, motion, touch, password managers and safe areas. |
| AT-09 | Compatible update retained all 12 encrypted outbox packets including one receipt. Missing worker and damaged icon detected. Interrupted candidate did not replace the active shell. Chromium recovery covered expiry, two lost replies, process restart, revocation, conflict, supersession and 113 verified receipts. | Hosted update, concurrent windows under resource pressure and live device loss. |
| AT-10–11 | Lock, sign-out, idle timeout, expired session, warm offline continuation and cold unlock. Google remains separate from the recovery kit. | Live sign-in, real account recovery and mobile privacy review. |

**Test accounting.** The broad PostgreSQL command passed 256 tests with 17 deselected and one failure. An attempted status note in the protected acceptance matrix changed its hash. The note was removed, restoring the original SHA-256 `484872dbdf82b75da7a70b5d6c82a277f32c1a35a1ead7e921e8abbe840559c8`. All 12 foundation tests passed on targeted rerun. No expected hash or assertion changed. The broad run includes the browser restore case. The WebKit limit and Chromium recovery selections each passed separately. These counts overlap the foundation and browser evidence and should not be added together. No full rerun of the other heavyweight combinations.

**Visual review.** Compared 103 refreshed PNGs with earlier desktop evidence. 66 matched byte for byte. The 37 differences spanned ten screen groups. Side-by-side 390 px review showed the restore entry, fuller readiness, More and Settings rows, the replacement of a development placeholder, synthetic list order, mascot frame differences and the updated version label. See [readiness at 320](verification/phase07/03B-320x568.png) and [update at 320](verification/phase07/25B-320x568.png). Lower actions require scrolling. Twelve representative captures are retained. No claim of a new pixel review of every reference.

## Performance

WebKit 27.2 desktop. Values are milliseconds. p95 uses nearest rank. Daily calls include durable local saves. Maximum history held 8,058 records.

| Workload | Samples | Median | p95 | Max | Phase 04B p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Record | 33 | 794 | 874 | 893 | 797 |
| Correct | 22 | 837 | 907 | 981 | 855 |
| Dashboard | 33 | 304 | 370 | 370 | 332 |
| Retained history edit | 20 | 694.5 | 701 | 742 | 683 |

All remain within the desktop targets. The 1 MiB snapshot took 3.71 s. The 64 MiB run took 163.11 s including query, up from 147.71 s. Both used 269 pages. Staging increased from 105.43 to 124.50 s, including commit time increasing from 56.89 to 67.11 s. Download time fell from 18.27 to 14.81 s. Activation took 5.39 s and the final read 4.13 s. These spans overlap. The largest bootstrap timer gap was 628 ms versus 380 ms. Sampled browser working set peaked at about 788 MiB versus 580 MiB. Ten-second samples can miss peaks and double-count shared pages. The 8 MiB group took 30.14 s versus 28.67 s. Both one-byte overflows and a failed activation preserved prior records. These are single runs. The data points to local staging and durable writes. It does not establish a causal SDK regression. Keep this a release risk. Measure on constrained hardware before choosing an optimisation.

Chromium resnapshotted 110 pending operations in 548 ms. The 113-receipt drain took 67.79 s with a 91 ms maximum timer gap. The [04B baseline](verification/PHASE_04B_RESULTS.json) included a 60 s backoff in 98.86 s. This run recorded no such window, so the wall times do not establish a speed improvement.

| Desktop engine | Update max interval | Restore max interval | Restore confirmation to locked UI |
| --- | ---: | ---: | ---: |
| Chrome | 67 ms | 52 ms | 1,472 ms |
| Firefox | 117 ms | 79 ms | 2,720 ms |
| WebKit | 209 ms | 82 ms | 7,965 ms |

One small synthetic restore per final sample. A nominal 50 ms pulse covers foreground work until navigation. It cannot measure blocked time after the last tick or replace interaction latency. Other local checks overlapped some runs. The slower WebKit restore and maximum imports remain material concerns.

## Production security review

The [release factory](../backend/app/release.py) and [runbook](../deploy/README.md) are unhosted. The synthetic production settings and generated export are the available configuration. No live settings were read.

| Control | Desktop finding and release condition |
| --- | --- |
| 1. Environment and secrets | Required settings fail closed. Production build used no live Google ID. Nine JS/HTML files had no selected test, key, database or session markers. Provision and rotate secrets separately. |
| 2. Admin and debug | Docs, OpenAPI, debug and admin disabled. No reload or access log in the proposed command. Verify edge behaviour. |
| 3. Identity | Google library verifies signature, audience and expiry. Issuer, authorised party, nonce and configured subject are checked. Synthetic tokens only. |
| 4. Permissions | Session owner and device checked server-side. Owner-scoped records and server validation survive restore. No automatic owner reassignment. |
| 5. Sessions | Opaque expiring tokens stored by digest. Production host-only Secure, HttpOnly, SameSite=Strict cookies. Test real browser redirects and expiry. |
| 6. CSRF | Mutation Origin and challenge/session tokens checked. Sign-out revokes the server session and locks locally. |
| 7. CORS | Exact allowlist with one HTTPS production origin. No wildcard credential path. |
| 8. TLS | HTTPS, host checks, HSTS and remote PostgreSQL verify-full configured. Real ingress, trusted proxy, CA chain and renewal unverified. |
| 9. Injection | Parameterised ORM and constraints, schema limits, plain text UI. Public file lookup uses preverified bytes, never request-derived disk paths. |
| 10. CSP and framing | Public CSP allows bundled scripts, WebAssembly and restricted Google endpoints. Inline style support remains for React Native Web. Frame denial and nosniff applied. Private API retains restrictive CSP. Verify live GIS under policy. |
| 11. Rate and cost | Database-backed auth, mutation, owner and device limits. Body and sync caps preserved. Provider budget caps and alerting pending. |
| 12. Database | Migration and runtime roles separated. Disposable rollback tested grant syntax and selected denials. Managed permissions, isolation and recovery rehearsal pending. |
| 13. Logging | Redacted validation and server errors, hidden SQL parameters. Verify proxy, process and provider logs before real use. |
| 14. Local security | Existing KDF profiles, Web Crypto, unique nonce ledger, writer fences and lock policy preserved. Real device background and storage risks remain. |
| 15. Files and recovery | Bounded authenticated archives only. No executable import. CSV stays plaintext. Prior vault retained. Deliberate clearing is a simulation, not natural eviction. |
| 16. Worker and updates | Public allowlist, hash verification, credential-free fetches and revalidation. A cookie-authenticated synthetic response was absent from Cache Storage and unavailable offline in all engines. No incompatible schema upgrade tested. |
| 17. Sync and revocation | Missing consent keeps the queue inert. Recent-session rejection tested. Only the individual 403 OPERATION_ADOPTION_REQUIRED permits audited authorisation with the original digest followed by the exact receipt query. No repeat upload of the accepted activity. Other provenance denials still require review. |
| 18. Privacy and terms | Development disclosures reviewed. Operator, jurisdiction, processors, retention, backups, deletion and contact terms remain unapproved. |

The [plist advisory](https://github.com/advisories/GHSA-rwwr-mcmf-whxp) still has conflicting text and structured metadata as documented in [Phase 05](PHASE_05_DEPENDENCIES.md). The structured range covers 5.0.0 up to but excluding 5.0.1. The description refers more broadly to earlier versions. The patched chain ends in simple-plist 1.3.1 → plist 3.1.1. Its binary path uses bplist-parser. npm and frozen Python audits reported zero known vulnerabilities. No suppression. Recheck before release.

## Reproduction

PowerShell from the repository root with cached browsers, PostgreSQL 18.7 and the frozen backend environment. The initial install command is the historical patch operation. On a clean checkout follow the runbook's frozen install. Run timed workloads separately. The logs under ignored `tmp/phase07`, `tmp/phase03b4` and `tmp/phase03b2/focused-D01` are local only. The committed JSON retains sanitised measurements.

```powershell
npm --prefix frontend install --save-exact expo@58.1.5 expo-linking@58.0.18 expo-router@58.1.2 --no-fund --fetch-retries=1
npm --prefix frontend ci --dry-run --ignore-scripts --offline --no-fund
npm --prefix frontend run check:expo
npm --prefix frontend run doctor
npm --prefix frontend run typecheck
npm --prefix frontend test
npm --prefix frontend audit --json
npm --prefix frontend ls plist simple-plist xcode --all
uv run --project backend --frozen pip-audit --timeout 35
$env:EXPO_NO_DOTENV='1'
$env:EXPO_PUBLIC_GOOGLE_CLIENT_ID=''
npm --prefix frontend run build:web
$env:PLAYWRIGHT_BROWSERS_PATH=(Resolve-Path tmp/phase03a/browsers).Path
foreach ($engine in 'chromium','firefox','webkit') { node frontend/tests/ui/pwa.mjs $engine }
$env:EXPO_PUBLIC_GOOGLE_CLIENT_ID='synthetic-ui-test.invalid'
npm --prefix frontend run build:web -- --output-dir ../tmp/phase04a/export
foreach ($engine in 'chromium','firefox','webkit') { node frontend/tests/ui/run.mjs $engine --access }
node frontend/tests/ui/run.mjs chromium --planning --reflection
node frontend/tests/ui/run.mjs chromium --daily
node frontend/tests/ui/run.mjs chromium --events
$env:EXPO_PUBLIC_GOOGLE_CLIENT_ID=''
$env:DOABLE_PROFILE='after'
$env:VAULT_ENGINE='webkit'
$env:VAULT_TEST='D01'
node frontend/tests/vault/run.mjs --domain
$env:VAULT_ENGINE=''
$env:VAULT_TEST=''
backend/.venv/Scripts/python.exe scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin --timeout 725 -- -q -k "combined_acceptance and limits and webkit"
backend/.venv/Scripts/python.exe scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin --timeout 500 -- -q -k "combined_acceptance and recovery and chromium"
$env:DOABLE_PROFILE=''
$env:DOABLE_TEST_EXPORT=(Resolve-Path frontend/dist).Path
backend/.venv/Scripts/python.exe scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin --timeout 495 -- -q -k "not test_sync_acceptance and not test_sync_browser or portable_restore"
$env:PYTHONPATH=(Resolve-Path backend).Path
$env:DOABLE_TEST_CSP=(backend/.venv/Scripts/python.exe -c "from app.release import CSP;print(CSP)")
foreach ($engine in 'chromium','firefox','webkit') { node frontend/tests/ui/pwa.mjs $engine }
node frontend/tests/ui/pwa.mjs chromium --eviction
$env:VAULT_ENGINE='chromium'
$env:VAULT_TEST='Chromium enforced'
node frontend/tests/vault/run.mjs
$env:VAULT_ENGINE=''
$env:VAULT_TEST='Portable backup'
node frontend/tests/vault/run.mjs --domain
node scripts/check_typescript_format.mjs
backend/.venv/Scripts/ruff.exe check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts
backend/.venv/Scripts/ruff.exe format --check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts
backend/.venv/Scripts/python.exe -m pytest tests/foundation -q -p no:cacheprovider
git diff --check
git diff --cached --check
python scripts/check_repository.py
python scripts/check_repository.py --staged
python scripts/check_history.py
```

Type checking passed. Formatting checks covered 52 TypeScript and 54 Python files. Ruff reported a local cache write warning. An early audit wrapper invocation lacked its PowerShell helper and was rerun successfully. The implementation checkpoint's staged scan reported zero findings across 583 candidates.

## Release blockers at the 59a7365 continuation

The local branch and GitHub matched `59a7365`. Both main references matched `92cc5b5`. The working tree started clean. The evidence checkpoint changed only the report, results and 12 captures after implementation `bee69ea`. The continuation adds procedures and proposals only. The desktop results above are reused. No new performance run or product change was warranted.

| Requirement | Status | Evidence or condition for closure |
| --- | --- | --- |
| Initial PostgreSQL run | **Failed, corrected on targeted rerun** | 256 passed, one protected-document integrity failure, 17 deselected. Original restored, 12 foundation tests passed. The initial run remains a failed run. |
| Desktop compatibility, package, selected security and recovery cases | **Verified on desktop** | See [recorded results](verification/PHASE_07_RESULTS.json). Previous repository and staged scans each covered 597 candidates, history covered 861 blobs, zero findings. These scans predate this documentation update. |
| Ordinary WebKit edits and reads | **Verified on desktop** | See measured p95 above. Phone targets and accessibility remain independent. |
| Constrained-phone responsiveness and recovery | **Untested** | Single desktop 64 MiB snapshot 163.11 s, sampled peak about 788 MiB. Measure queue, update, restore, input stalls, kills and storage pressure on hardware. No causal regression established. |
| Android Chrome and iPhone Safari | **Untested on both** | Owner supplies supported devices. Follow the [device plan](PHASE_07_DEVICE_PLAN.md) using the [operator checklist](PHASE_07_PHONE_CHECKLIST.md) and a separate [blank sheet](verification/PHASE_07_PHONE_TEMPLATE.csv) per run. Require installed offline reboot, real file selection, reconciliation, accessibility and natural eviction evidence. |
| Hosted HTTPS, Google, isolation and database recovery | **Untested, approval blocked** | Approve [private staging](../deploy/PHASE_07_STAGING_PROPOSAL.md), origin, test identities, budget and retention first. Verify live controls and restoration against an isolated database. |
| Future PR controls | **Proposed, untested** | [Four required checks and protection plan](PHASE_07_PR_CHECKS.md). No Actions workflow or settings changed. Review tooling availability, reviewer and costs before enabling. |
| Publication | **Blocked** | Review device and staging evidence, performance, security findings, privacy, terms, operational ownership and deletion. Obtain an explicit release decision separately. |

## Owner gate

No physical-device or hosted staging checks passed because neither environment was available. There is no live Google validation, hosting approval or production readiness claim. No unresolved desktop data loss or duplicate credit was observed in the selected scenarios. Large-load latency, memory, physical installation and eviction, live identity and infrastructure controls remain release blockers. The next decision is whether to authorise a private synthetic-only staging environment and nominate devices for the [hardware plan](PHASE_07_DEVICE_PLAN.md). Do not publish or merge Phase 07 without approval.
