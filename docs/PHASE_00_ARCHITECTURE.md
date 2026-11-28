# Phase 00 architecture and scope

Status: foundation only, prepared 28 November 2026. Phase 01 needs explicit owner approval.
No application API, database schema, authentication, vault, sync, feature screens or deployment
has been implemented. The root README and approved documents retain their original content.

## Authority and scope

The owner's current request controls scope. AGENTS.md and prompts/00-project-setup.md define
the requested setup workflow. Explicit V1.5 overrides take precedence over older V1.1
contradictions; otherwise the functional and security requirements remain binding. The
DEVELOPMENT_ROADMAP.md phase numbering controls delivery: Phase 01 is backend foundation.
HTML references illustrate appearance and sample states; they are not production code or data.

Doable is a single-owner, mobile-first installable HTTPS web application. It supports vision,
84-day cycles, up to five active goals, recurring habits, locked weekly commitments, daily
activity, separate morning/evening check-ins, reviews, insights, archive and encrypted recovery.
One active cycle, unique planned occurrences and an unweighted execution score are invariant.
Check-ins and outcome progress do not change execution scores. There is no social system,
email authentication, subscription, external analytics, AI, focus timer or V2 time-blocking.

## Runtime and source boundaries

The browser runs Expo, React Native, React Native Web and TypeScript. Expo Router is in
client-only mode (`web.output: single`); deployment must provide safe route fallback. This
produces a static web bundle, with no Node server, server components or Expo API routes.
The Python FastAPI service owns /api/v1, Google verification, session enforcement and
authoritative domain validation. Production should serve both under one HTTPS origin.
Node/npm exist only for development, compilation and tests. Metro/Expo Go are not the phone's
production runtime. Initial online enrolment is required; enrolled local use must be independent
of Google availability, the Python API and any desktop computer.

Current backend/app contains only a package boundary. Phase 01 will add config, db, models,
schemas, API, services and security modules, plus Alembic migrations after the database choice.
Frontend app contains only a layout and intentionally blank index needed to exercise the bundler.
Frontend src will contain shared theme/components, features, domain, storage, sync and API code
in their approved phases. Root assets and design remain the canonical supplied sources.
Only needed UI derivatives and approved local fonts will enter production bundles.

## Domain inventory and integrity

| Entities | Required relationships and invariants |
| --- | --- |
| User, Session, Device, Settings | Google issuer/sub identity; one owner; hashed opaque session token, expiry/revocation; device ID and sync cursor; preferences |
| Vision, Cycle | Historical vision preserved; cycle timezone and inclusive 84 days; one active cycle; one of five independent identities |
| Goal, OutcomeLog | Maximum five active goals per cycle; dated outcome history separate from execution |
| Habit, ScheduleVersion | Primary goal, binary/count/duration/quantity target, daily/weekday/flexible quota schedules; future-only changes |
| WeeklyPlan, Occurrence | Twelve cycle weeks; confirmed snapshot; stable unique occurrences and locked denominator; explicit revisions |
| ActivityLog | Planned or unscheduled; target determines completion; partial/missed/skipped stay in denominator; no duplicate counting |
| CheckIn, DailyNote | One morning and one evening check-in per owner/local date; editable optional reflection; no extra scored completion |
| WeeklyReview, CycleReview | Unique cycle/week or cycle review, outcome references, audit history; copying a cycle never copies completions |
| AuditEvent, PlaybackEvent | Correction reason and history; animation event deduplication after successful local persistence |
| SyncOperation, Revision, Tombstone | UUID operation ID, device, base revision, encrypted local payload and queue state; recoverable rejection/conflict |

Use UTC instants for timestamps and explicit local calendar dates plus cycle timezone for
scheduling. Never compute cycle dates by adding fixed millisecond days across DST.
Cycle score is total completed / total committed occurrences, not the mean of weekly percentages.
The acceptance matrix's phrase "weighted cycle aggregate" means occurrence-count aggregation,
not weighted habits. Zero commitments is Not scored. Round only at display boundaries.
Python and TypeScript must consume the same synthetic golden fixtures in Phase 02.

## Offline security and data lifecycle

1. Online Google enrolment: official Google control, server validation of signature, issuer,
   audience, expiry and relevant nonce/CSRF; exact issuer/sub owner allowlist. No real credentials
   are configured in Phase 00. A public client ID is not a client secret.
2. Enrol a local vault: choose an approved KDF/key-wrapping/recovery design, derive keys locally,
   and encrypt records plus outbox payloads with authenticated encryption and unique nonces.
   Keep decrypted keys in memory only; never store PINs, private tokens or plaintext records in
   localStorage/AsyncStorage. Metadata leakage must be part of the vault threat review.
3. Atomic local save: record and outbox entry commit in one IndexedDB transaction. Only then
   show Saved on device. Unlock never grants server authorization. Lock preserves encrypted
   records and queue; sign-out, revoke-device and erase-device are distinct operations.
4. Foreground/reconnect/manual sync: server validates ownership and constraints transactionally,
   deduplicates operation IDs and checks base revisions. Only acknowledgement means Synced.
   Retain both conflict versions; no silent last-write-wins. Expired sessions pause sync without
   blocking local access. Independent devices can create temporarily conflicting cycles/goals
   offline; reconciliation must preserve rejected work and enforce server constraints.
5. Recovery/update: encrypted backups include pending changes; validate and preview imports,
   retain a pre-restore copy, migrate atomically. Service-worker updates preserve vault/outbox.
   Cache only public shell/assets/legal pages, never private API/auth responses. Verify cache,
   fonts and vault before saying offline-ready. Browser eviction and forgotten keys can lose
   unsynced data; persistent-storage requests do not guarantee retention.

Server protections planned for Phase 01: fail-closed settings, expiring host-only Secure,
HttpOnly, SameSite cookies, CSRF and Origin validation, exact development CORS, owner checks,
parameterized queries, rate limits, bounded inputs/sync batches, no sensitive logs, disabled
production debug/docs, HTTPS and tested security headers. No security compliance claim yet.

## Dependencies and compatibility

Python 3.13.15 and Node 24.21.0/npm 11.19.0 were present and selected. .python-version and
.node-version record them. Python is constrained to 3.13; Node to 24. Exact direct versions and
all resolved dependencies are in backend/pyproject.toml + uv.lock and frontend/package.json +
package-lock.json. Use frozen installs. uv 0.12.15 was used to resolve the backend.

| Layer | Locked direct versions |
| --- | --- |
| Python API | FastAPI 0.165.0, Uvicorn 0.55.0, Pydantic Settings 2.16.3 |
| Database tooling | SQLAlchemy 2.1.9, Alembic 1.20.1, psycopg 3.3.9 (driver installed; no database provisioned) |
| Identity library | google-auth 2.63.1 with requests transport (no OAuth configured) |
| Python checks | pytest 9.2.0, HTTPX 0.29.0, Ruff 0.17.6, pip-audit 2.10.1 |
| Web platform | Expo 58.1.0, React/React DOM 19.3.0, React Native 0.88.1, React Native Web 0.21.4 |
| Expo modules | Router 58.0.33, Asset 58.0.21, Constants 58.0.16, Font 58.0.12, Linking 58.0.17 |
| Navigation support | safe-area-context 5.11.1, screens 4.30.1 |
| Web checks | TypeScript 6.0.3, Vitest 5.1.2, Playwright 1.65.1, Expo Doctor 1.21.9 |

Compatibility was derived from the installed Expo 58.1.0 bundledNativeModules.json and
validated with Expo's commands. The latest TypeScript 7 was rejected by Expo's checker and
replaced by its supported 6.0.3. @expo/fingerprint's minimatch dependency is narrowly overridden
to 11.0.1 to address GHSA-g3hv-75wg-m249; keep this override under review when Expo updates.
The audit's proposed downgrade to Expo 52 was not used.

Deferred dependencies: Dexie/IndexedDB transaction layer in Phase 03; vetted browser crypto/KDF
only after the vault decision; react-native-svg and compatible Reanimated when building Phase 04
components; service-worker tooling in Phase 06. Browser Web Crypto alone does not select the
vault design. No speculative crypto package or cloud SDK was added.

Primary sources checked: [Expo SDK reference](https://docs.expo.dev/versions/latest/),
[Expo web workflow](https://docs.expo.dev/workflow/web/),
[Expo PWA guidance](https://docs.expo.dev/guides/progressive-web-apps/),
[Google ID token verification](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token),
[Fredoka official source](https://github.com/google/fonts/tree/main/ofl/fredoka), and
[Plus Jakarta Sans official source](https://github.com/google/fonts/tree/main/ofl/plusjakartasans).
The lockfiles and package manifests preserve the exact versions even as latest documentation changes.

## Conflicts, risks and approval decisions

| Item | Phase 00 treatment / decision required |
| --- | --- |
| Older eight-GIF/sleep references | Explicit V1.5 resolves this to seven active GIFs and no sleeping pose. Originals remain unchanged. |
| 10B evening-success art | V1.5 text says reflective static art; placement JSON and HTML select encourage. Flagged before UI work. Recommend reflect, but do not alter source assets or implement this screen until owner confirms. |
| 02A tagline | HTML says "Turn your plans into habits."; explicit override requires "Turning your plans into habits." Follow the override in implementation. |
| Accepted illustration vs V1.5 | Illustration shows four tabs, gradients, rounded controls and decorative marks. Use V1.5 five tabs, flat surfaces, allowed radii, approved icon paths and accessibility constraints. Do not copy phone hardware/status bars. |
| Static identity samples | builder/explorer placements in sample cycle views must resolve to the user's actual selected cycle identity, not hardcoded sample data. |
| Conflict/correction reasons | 24B shows optional explanation, while backdated corrections require a reason. Keep reason mandatory for corrections; finalize conflict-resolution and audit rules before Phase 03. |
| Database | PostgreSQL preferred and driver prepared. Owner must approve engine/version and provider; no SQLite fallback or remote database silently created. |
| Hosting | Same-origin HTTPS proposed. Provider, region, cost ceiling, backup retention and domain need approval before deployment. No paid service selected. |
| Google/owner | Need OAuth origins/client configuration and exact owner issuer/sub through untracked configuration. Never paste client secrets into frontend or commit credentials. |
| Vault | Approve passphrase/PIN policy, KDF and calibrated parameters, key wrapping, recovery secret, auto-lock/throttle semantics and threat model before Phase 03. Short PIN protection cannot defeat unrestricted offline guessing. |
| Target phones | Confirm actual Android/iOS models and browser versions. Playwright or a desktop viewport cannot prove installed-phone offline behavior. |
| PWA limitations | Google first sign-in is online; iOS background work is not guaranteed; storage may be evicted; HTTPS is required on phone, with localhost exception only on the development machine. |
| GIFs | Seven GIFs decode, each with six frames and infinite source looping. One-shot events need runtime stop/static fallback and reduced motion. Browser playback quality remains future QA. |
| Font rendering | Official variable fonts and licenses are local. Actual UI weights, alignment and phone rendering remain Phase 04 acceptance work. |

No material security/product decision above is silently accepted by installing a dependency.
Phase 01 begins only after the owner reviews this foundation and confirms its immediate
database/auth requirements. Later decisions stay open until their relevant implementation gate.

## Approval update, 28 November 2026

The owner approved this architecture. PostgreSQL is selected, using supported 18.7
for local Phase 01 integration and migration tests. Production provider/hosting remain
open. The 10B conflict is resolved to Reflective Do in V1.5_OVERRIDES.md; original
references and integrity hashes remain unchanged. Explicit owner authorisation is
required, with no first-login ownership. Phase 03 tests offline data operations and
Phase 06 tests offline application launching, service-worker caching and installation.
