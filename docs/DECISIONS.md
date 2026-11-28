# Decision register

Approved: phone-first PWA, Python backend, React Native frontend, Google first sign-in, offline local access; blueprint and design system V1.1, mobile wireframes V1.1, V1.5 UI, mascot placement (sleep excluded). See overrides.

Open: exact compatible dependency versions; hosting provider/cost and database selection (PostgreSQL preferred, SQLite only durable single-instance); Google client ID and owner identity allowlist; KDF parameters, vault security/recovery model and device/session lifecycle; conflict UX; supported target phones/browser versions; exact font rendering; GIF playback quality and replacement if needed. Record proposed choice, reason, owner approval and test evidence here before locking material decisions. Do not add email sign-in, social features, time-blocking or focus timer to V1 without approval.

## Phase 00 register update, 28 November 2026

- D00-01, established by owner: Python API and React Native/Expo/React Native Web client;
  installed mobile PWA is the target. No application development beyond Phase 00 foundation.
- D00-02, explicit precedence: V1.5 and current roadmap resolve older animation count, visual
  and phase-numbering conflicts. All approved originals preserved; hashes in APPROVED_FILES.json.
- D00-03, routine setup choice: Python 3.13.15, Node 24.21.0, npm 11.19.0, Expo 58.1.0 matched
  packages; frozen uv/npm locks. Exact versions and primary sources in PHASE_00_ARCHITECTURE.md.
- D00-04, build-only shell: Expo Router client output, no Node backend or feature routes.
  No database schema, authentication, encrypted vault or service worker implemented.
- D00-05, approved asset acquisition: official Fredoka and Plus Jakarta Sans variable fonts,
  OFL notices and pinned source/hash provenance are local. Actual phone font QA remains open.
- D00-06, security maintenance: targeted @expo/fingerprint -> minimatch 11.0.1 override for
  GHSA-g3hv-75wg-m249; retain until Expo's dependency is patched and verified.
- D00-07, source control: owner explicitly chose to leave Candycran/doable public. The audited
  initial specification/asset commit 07d8802 was pushed and remote equality verified. Phase 00
  changes remain local for review; no additional push is implied by this phase.
- OPEN-01, before Phase 01 persistence/auth implementation: approve PostgreSQL engine/version
  (driver preparation is not approval), local integration-test setup, eventual hosting/cost/region,
  Google OAuth origin/client configuration and exact owner issuer/sub supplied securely.
- OPEN-02, before Phase 03: approve vault KDF/key wrapping, PIN/passphrase and recovery policy,
  metadata threat model, device/session lifecycle and conflict resolution including rejected edits.
- OPEN-03, before Phase 04: 10B override says reflective static art, but HTML/placement says
  encourage. Recommendation is reflect; awaiting owner decision. No source files changed.
- OPEN-04, device/asset QA: confirm target phone/OS/browser versions, font weights, GIF one-shot
  control and actual offline persistence. No physical-device or release acceptance tests run.

See PHASE_00_ARCHITECTURE.md for the full risk register, ROUTE_MAP.md for screen coverage,
and PHASE_00_REPORT.md for executed checks. Phase 01 remains gated on explicit owner approval.

## Owner approval and Phase 01 baseline, 28 November 2026

The owner approved Phase 00, DEVELOPMENT_SETUP.md and PHASE_00_ARCHITECTURE.md.
PostgreSQL is now approved; select 18.7, a supported patched 18.x release compatible
with locked psycopg 3.3.9 and SQLAlchemy 2.1.9. Actual PostgreSQL integration and
migration tests are mandatory. No paid or remote production database will be created.
Sources: https://www.postgresql.org/support/versioning/ and
https://www.postgresql.org/about/news/postgresql-187-1712-1616-1520-1425-and-19-rc-2-released-3442/
and https://www.psycopg.org/install/.

OPEN-03 is resolved by the owner: 10B uses Reflective Do (`reflect`). The authoritative
V1.5 overrides receive an append-only clarification. Original source bytes and hashes
remain unchanged; preservation tests allow only an appended override section.
First-login ownership is expressly forbidden. Owner issuer/sub must be configured
explicitly; production Google configuration remains a later approval gate.
Phase 03 covers independent offline data operations; Phase 06 covers application
launch, service workers and installation. No other visual or product scope changes.
GitHub API confirmed Candycran/doable is public before further pushes; this is consistent
with the owner's earlier explicit instruction. Phase 00 will be committed, then Phase 01
will use a dedicated development branch.
