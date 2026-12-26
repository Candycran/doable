# Phase 06 · Packaging and recovery

**Desktop development handoff** · [Results](verification/PHASE_06_RESULTS.json) · [Screenshots](verification/phase06/) · [Decisions](DECISIONS.md)

## Phase 05 handoff

The clean local and remote Phase 05 branch matched `5637951`. The final diff from `a8887c7` included reports, captures and nine added lines of offline test coverage. Application and dependency inputs were unchanged, so the [Phase 05 evidence](PHASE_05_REPORT.md) remains applicable to that implementation. Repository and staged scans covered 557 candidates and history covered 789 blobs with zero findings. Whitespace and 12 foundation checks passed. [PR #2](https://github.com/Candycran/doable/pull/2) preserved both parents, `a81bf48` and `5637951`, in `b2e826f` with the approved tree. The branch `phase-06-packaging-and-recovery` started there.

[GHSA-rwwr-mcmf-whxp](https://github.com/advisories/GHSA-rwwr-mcmf-whxp) narrowed on 23 December to versions from 5.0.0 up to but excluding 5.0.1. The narrative remains broader. Installed plist 3.1.1 handles XML. The separate binary parser path and fresh clean audit support closing D05-05 for this lockfile. See the [dependency path and recheck](PHASE_05_DEPENDENCIES.md). No dependency changes, overrides or audit suppression.

## Implementation

- `eb6bc81` added the Expo export wrapper, manifest, local 180/192/512 icons, public asset list, service worker, readiness and 25B. Build with `npm --prefix frontend run build:web`. Serve the complete output at the origin root. A raw Expo export omits packaging.
- The worker checks 52 public files against SHA-256 hashes and fetches without credentials. API requests, query strings and foreign URLs stay outside the cache. Corruption triggers repair or an offline recovery message. Readiness is a point-in-time check. Worker eviction requires reconnecting. Hashes cannot defend against a compromised publisher.
- Updates wait for controlled windows to close. Finish saving, lock each window, close and reopen. The worker makes no vault writes. Tests used compatible synthetic versions of the same build. Incompatible schema changes need migration and recovery tests before distribution.
- `f1e505e` added portable encrypted archives. `38f87a5` integrated 24A, authenticated staging, restored sync and local preferences. Display name, new-cycle time zone, optional check-in times, reduced motion and a one-, three- or five-minute idle limit stay encrypted locally. Existing cycles and the 85% target stay unchanged. Privacy and terms describe the development service.

## Recovery procedure and integrity

1. Open **More → Settings → Backup and restore**. Select the current vault's recovery kit. Save the encrypted file separately from the kit. Import the saved copy to verify its cut, entry count and outstanding work. Cancel at the preview to finish verification. A download alone cannot establish durable external storage. Plaintext CSV cannot restore the vault.
2. Import from Settings or choose **Restore encrypted backup** on a fresh device. Select the backup and original kit. Existing vaults require local unlock and a matching owner. With no local account, the kit authenticates offline archive access. It confers no server authority.
3. Choose a new local passphrase, save the new kit separately and select it to confirm. Retry an interruption from the original files. Staging preserves the existing vault intact. Incomplete encrypted databases can consume space. There is no automatic destructive cleanup. The latest completed restore opens first. Lock and use **Switch local vault** to select an earlier one.
4. Continue offline or choose **Authorise restored sync** and sign in again. Enrol a new device, verify the owner, resnapshot and reconcile original UUIDs and digests. The owner approved audited authorisation for an individual 403 OPERATION_ADOPTION_REQUIRED receipt denial. A second query must find the receipt. A pending receipt pauses recovery. Other owner or provenance mismatches fail closed. Previously adopted work from a different transport actor may require manual review.

DoableBackup/1 takes a consistent encrypted snapshot under the writer lock. The recovery kit protects a fresh 256-bit archive key with a separate HKDF context. Indexed AES-GCM chunks and an encrypted ordered manifest authenticate metadata, counts, lengths, hashes and cut. The cap is 64 MiB with 512 KiB chunks. Oversize archives fail without partial export. Device credentials are omitted. Existing sync limits remain unchanged.

Restore checks framing, tags, owner, schema, identifiers, relationships, operation digests, dependencies and receipts. It re-encrypts in batches with fresh keys and durable nonce reservations. An authenticated staging header prevents a discovery-marker edit from publishing a partial database. After readback, one transaction publishes the normal header and activation marker. Existing active header bindings remain compatible. A valid archive may be stale. Processing holds bounded logical data in memory and provides no secure-erasure guarantee.

## Verification

All browser data was synthetic. Browser runs took place on 24 December. Audits were rechecked on 26 December.

| Check | Outcome |
| --- | --- |
| `node frontend/tests/ui/pwa.mjs ENGINE` | Chrome installed through CDP and launched standalone with the test origin unavailable after process closure. Firefox and WebKit restarted persistent desktop browser profiles. All three unlocked offline and recorded a local activity. |
| Cache and update | Detected a corrupt icon and missing crypto worker offline and repaired online. An incomplete install failed. Verified the waiting replacement, locked and closed, then reopened offline. All 12 encrypted outbox packets matched across activation, including 11 pending changes and one synthetic receipt. No API or query URLs in cache. |
| 24A and Settings | All three engines exported and imported actual files, rejected a truncated file, validated preferences, activated fresh keys and reopened restored and original vaults with the same pending count and 1/23 execution result. Offline privacy and terms loaded. |
| `VAULT_TEST="Portable backup" node frontend/tests/vault/run.mjs --domain` | Three engines passed multi-chunk verification, wrong kit and owner, damaged header/body/manifest, truncation, reordering, extra bytes, credential exclusion, lock rejection, interrupted second batch, marker tampering, successful retry and intent preservation. |
| `backend/.venv/Scripts/python.exe scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin --timeout 300 -- -k portable_restore -q` | One Chromium integration against FastAPI and PostgreSQL 18.7. Dropped an accepted activity response. Restore retrieved the identical receipt without a repeat activity upload. An unknown vision synced. Local and server scores agreed at 1/1. Embedded browser counted once. |
| `node frontend/tests/ui/run.mjs chromium` with `--access`, `--daily`, `--events` and `--planning --reflection` separately | All passed on the isolated export using synthetic Google sign-in. Includes validation, idle lock, sign-out, expiry, failed saves, conflict choice and motion. These checks preceded provisional header hardening. Active bindings and UI inputs were unchanged. Final portable, production lifecycle and server tests exercised the new staging header. |
| `npm --prefix frontend test`, `npm --prefix frontend run typecheck`, `node scripts/check_typescript_format.mjs` | 129 tests passed. Type check and formatting passed. Ruff check and format passed on the changed Python test after wrapping its call. |
| `backend/.venv/Scripts/python.exe -m pytest tests/foundation -q -p no:cacheprovider` | 12 passed. Protected assets and original references unchanged. Unaffected business rules and earlier maximum workload evidence reused. No exhaustive backend or performance rerun. |
| Build and dependencies | Production export passed without live Google configuration. `npm --prefix frontend audit --json` and `uv run --project backend --frozen pip-audit --timeout 35` reported zero known vulnerabilities. PyPI timed out once. **Expo compatibility check failed**. `npm --prefix frontend run check:expo` recommended expo ~58.1.5, expo-linking ~58.0.18 and expo-router ~58.1.2. Installed versions are 58.1.4, 58.0.17 and 58.1.1. Verify supported patches in isolation before release. |

### Visual and accessibility review

Compared the protected HTML renders at 390 px with [24A](verification/phase06/24A-390x844.png) and [25B](verification/phase06/25B-390x844.png). Both retain the canvas, typography, dividers, green action, outlined controls and five tabs. The lock control replaces the sample save indicator. No simulated OS status bar. 24A offers file verification in place of an unverified last-backup date. 25B shows the verified version, real pending count, close-window instructions and a manual check. At 320 × 568 scroll for the lower actions. Chrome captures cover 320, 360, 390 and 430 px. Browser checks include labels, focus, horizontal fit and 44 px targets. Physical assistive technology remains untested.

### Failures and corrections

- Mixed-purpose decryption batches were rejected. Export now groups by authenticated purpose and size. A cleared transaction view lost preference values on reload. The reader now returns the selected value and revision separately.
- The server rejected enrolment on an already-bound session. The test now signs in afresh. The receipt endpoint then required the approved D06-04 exception.
- A long Windows profile path blocked WebKit installation. A short disposable path worked. Early Chrome runs closed the process too soon, compared an outbox still changing during sync or allowed a failed candidate to retry after an asset returned. The final harness waits for a redundant worker, isolates the missing version-specific asset, verifies the waiting version and compares encrypted packets across the locked transition. Returning to a previous vault retains the current route. The test now navigates to Home explicitly.
- Development checks caught a JSX delimiter and a Python line-length error. Both were corrected.

## Release gates and hosting proposal

- Test Android and iOS installation, offline cold launch, file pickers, eviction, keyboards, password managers, zoom, screen readers, touch and motion. A mobile picker can hide the app and trigger a protective lock. Verify the fresh-device import UI, repeated restore provenance, revocation, multi-tab upgrades, OS interruption, maximum archive size, storage and memory pressure. Retain long queue, large-load responsiveness and WebKit timing gates.
- Consider a same-origin HTTPS FastAPI service serving the static export and API, with separate managed PostgreSQL. Review [Render free service limits](https://render.com/docs/free) and [Neon plans](https://neon.com/pricing) for a synthetic pilot. Approve region, retention, cost, durable backups, restore drills and availability before real use. Keep the database off ephemeral application storage. Serve the worker without stale HTTP caching and never cache private responses.
- Follow [Google's web client setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) with the exact approved HTTPS origin. Configure only the public web client ID in the build. Keep owner allowlisting, token verification, nonce, session and CSRF controls on FastAPI. Verify live headers, CSP, cookie flags, throttling, logging, deletion and privacy terms before release. No live credentials, paid services or deployment were used.

Stop for owner review on the development branch. Phase 06 remains unmerged.
