# Local development setup

The Phase 00 foundation is approved. Phase 01 adds the Python API described in
[PHASE_01_BACKEND.md](PHASE_01_BACKEND.md). The frontend entry still intentionally renders
nothing. Follow docs/DEVELOPMENT_ROADMAP.md one approved phase at a time.

## Requirements

- Git with Python available on PATH for the repository guard.
- Python 3.13.15, uv 0.12.15, Node 24.21.0 and npm 11.19.0 were verified on Windows.
- Network access for initial dependency installation only. No account, Docker, paid service,
  real Google credentials or database is needed for Phase 00 checks.
- A compatible desktop browser for the blank web-shell build. Physical-phone testing comes later.

From the repository root in PowerShell:

```powershell
git config core.hooksPath .githooks
uv sync --project backend --frozen
Set-Location frontend
npm ci --ignore-scripts
Set-Location ..
```

The hook configuration is local to each clone; install it again in new clones. It scans the
exact Git index for common secret patterns, ignored files and populated configuration examples.
It cannot recognize arbitrary personal information or every credential format, and hooks can
be bypassed. Always review `git diff --cached` and the names of staged files before committing.
Approved reference files include clearly illustrative values, not live application records.

## Configuration

Empty backend/.env.example and frontend/.env.example are the only allowed environment templates.
When a phase requires configuration, copy them to ignored .env files, then fill values locally.
Leave all template values empty. EXPO_PUBLIC_* values are bundled and readable by users; only
the public API origin and public Google client ID belong there. Database credentials, session
secrets, owner identifiers and tokens remain server-side/untracked. No .env is needed now.

The Phase 01 settings loader rejects missing/invalid configuration and has no default owner
or secret. It does not automatically load arbitrary .env files; use an explicit uv --env-file
path when running the API. See PHASE_01_BACKEND.md for local commands and the real-PostgreSQL
test runner. Production Google credentials and hosting remain separate approval gates.

## Checks

```powershell
uv lock --project backend --check
uv run --project backend --frozen pytest -c backend/pyproject.toml backend/tests tests/foundation -m "not postgres"
uv run --project backend --frozen ruff check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts
uv run --project backend --frozen ruff format --check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts
python scripts/check_repository.py
Set-Location frontend
npm run typecheck
npm test
npm run check:expo
npm run doctor
npm run build:web
npm audit
Set-Location ..
uv run --project backend --frozen pip-audit
```

The pytest command above runs only non-database checks. Phase 01 completion additionally
requires the full real-PostgreSQL runner in PHASE_01_BACKEND.md; mocked or deselected database
tests do not satisfy that gate. The audit and Expo Doctor commands use online metadata.
In a restricted automation sandbox,
uv caches and pytest cache permissions may require an approved execution outside that sandbox;
do not suppress failed checks or treat a cache-permission failure as a passing command.
For local runtime inspection use `npm start` from frontend. Bind local previews to localhost.
The exported build is frontend/dist (ignored). It is not an offline-ready PWA or a deployment.

## Updating dependencies and preserving references

Use `uv add --bounds exact` for intentional Python additions and `npm install --save-exact` for
JavaScript additions. Commit manifest and lockfile changes together after checks. Expo chooses
React/React Native and module compatibility; run its checker after every update. Keep the
documented minimatch security override until a verified Expo update removes the need.

APPROVED_FILES.json records the original package hashes. Tests enforce exact preservation of
approved files; README.md, docs/DECISIONS.md and owner-authorised V1.5_OVERRIDES.md
clarifications permit append-only notes. Do not regenerate the
manifest to hide a modification. Font hashes and source licenses are tracked separately.
Store personal data, test runs, screenshots and local databases only under ignored paths.
Shared fixtures must be synthetic and must never be imported by production code.

## Phase 02 execution checks

The backend now includes the execution engine described in PHASE_02_BACKEND.md.
Migrations 0001, 0002 and 0003 are required. Use Alembic upgrade head against an explicitly
authorised local database; never use ORM create_all. The disposable runner is the full gate:

```powershell
uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin
node scripts/check_typescript_format.mjs
python scripts/check_repository.py
python scripts/check_history.py
npm --prefix frontend run typecheck
npm --prefix frontend test
```

The PostgreSQL binary path above is this workspace's ignored portable test installation.
On a different machine supply its installed PostgreSQL 18.7 bin directory. The runner creates
new isolated databases and stops its instance; it never targets the application's configured DB.
The history scan uses the existing repository secret-pattern rules, emits no matching values
and scans reachable refs. Manual review still matters. The TypeScript formatter adds no dependency;
use `--write` only when intentionally formatting its two declared domain files.

No new environment variables, populated examples or dependency versions were introduced in
Phase 02. Production configuration and the offline vault remain subject to their approval gates.

## Phase 03B.3 synchronisation checks and database permissions

The current migration head is **0004**. Never run the API as the migration/DDL owner. The disposable
runner grants the runtime role SELECT/INSERT/UPDATE on mutable sync owner/device/conflict/bootstrap
tables, SELECT/INSERT only on immutable submissions/receipts/groups/events/aliases/resolutions/
adoptions/items, and DELETE only on temporary bootstrap tables (the item trigger permits expired
jobs only). Existing Phase 01/02 ownership and archive/history constraints remain. Replicate reviewed
least-privilege grants at a future deployment gate; no production database was provisioned.

The full PostgreSQL runner now also invokes real Chromium/Firefox/WebKit against an isolated FastAPI
server and synthetic signed Google identities. Only the public certificate fetch is substituted;
signature/issuer/audience/nonce validation still runs. Installed Playwright engines must match the
locked version. This workspace uses ignored `tmp/phase03a/browsers`; the runner supplies that path.

```powershell
uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin -- -q --tb=short
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) 'tmp/phase03a/browsers'
npm --prefix frontend run test:vault
npm --prefix frontend run test:offline
npm --prefix frontend test
npm --prefix frontend run typecheck
node scripts/check_typescript_format.mjs
```

Do not publish temporary browser profiles, PostgreSQL clusters, generated credentials or test logs.
All are under ignored tmp paths; the runner redacts database URLs and stops its own instance.
Browser tests are desktop engines, not evidence for physical Android/iOS or installed PWA support.
The TypeScript formatter now covers declared domain, sync, vault and related test sources.
See the [sync integration guide](../frontend/src/sync/README.md) and B.3 report before wiring future UI.
