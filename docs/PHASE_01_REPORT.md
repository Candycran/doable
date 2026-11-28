# Phase 01 completion report

Prepared 28 November 2026. Phase 01 is complete for owner review. Phase 02 has not begun.
This is the Python backend foundation and its tests, not a complete or deployed application.

## Approved checkpoint and clarifications

The approved Phase 00 foundation was committed as **3c14f43**, `Establish approved Phase 00
development foundation`, after Python/frontend, lockfile, lint, format, asset-integrity,
secret-scan and whitespace checks. The GitHub API confirmed **Candycran/doable is public**
before pushing, consistent with the owner's earlier instruction. That commit was pushed on
main. Work then moved to **phase-01-backend-foundation**. Phase 01 changes remain local and
uncommitted on that branch for review; no Phase 01 application changes were pushed.

PostgreSQL is now approved; supported **18.7** was selected and tested with locked SQLAlchemy
2.1.9, psycopg 3.3.9 and Python 3.13.15. No paid hosting, cloud resources, remote production
database, real Google client or production owner configuration was created.

The authoritative V1.5 overrides now explicitly resolve screen **10B to Reflective Do**,
asset key `reflect`. The protected original placement map, HTML, artwork and integrity hashes
were not modified or regenerated. The override file's original bytes remain intact with an
owner-authorised appended section. The exact tagline remains **Turning your plans into habits.**
Five tabs, other approved placements, icons, fonts, palette and all design exclusions remain.
The frontend and design assets have no Phase 01 implementation changes.

Phase 03 remains responsible for testing independent offline data operations; Phase 06
separately tests offline application launch, service-worker caching, updates and installation.
Production hosting/Google configuration and vault encryption/recovery stay at their approval gates.

## Implemented behavior

- **Fail-closed settings:** explicit environment, PostgreSQL connection, Google client ID,
  authorised owner issuer/sub, random session secret and exact origins. No default owner,
  first-login ownership, debug authentication shortcut, or automatic .env discovery.
  Production requires one HTTPS origin and verified TLS for a remote database.
- **Actual PostgreSQL persistence:** explicit Alembic revision 0001 creates identity, session,
  challenge, rate-limit, vision and vision-history tables. Unique identities, owner foreign
  keys, composite history ownership, field bounds and positive revisions are enforced by SQL.
  Application startup never creates schema. The test runtime role cannot create/drop tables.
- **Server-verified Google identity:** google-auth verifies the token signature, issuer,
  audience and time claims; the API also checks authorised party and a browser-bound nonce.
  Only the configured owner subject can receive a session. Email and arrival order never grant ownership.
- **Sessions and CSRF:** five-minute, one-use login challenges; Origin and CSRF checks; random
  opaque sessions with only keyed hashes stored; host-only Secure/HttpOnly/SameSite cookies
  in production; login rotation, expiry, revocation and logout. Sessions default to eight hours.
  Private requests recheck the configured owner. Logout is available even after mutation throttling.
- **Protected CRUD:** owned vision records provide the narrow Phase 01 CRUD proof. Create,
  list, read, partial update, archive and bounded history are protected. Unknown/foreign-owner
  IDs return 404. Quoted ETag/If-Match revisions and row locks reject stale concurrent writes.
  Record/history changes are atomic; archive preserves prior values. No cycle or scoring engine was added.
- **HTTP protections:** exact credentialed CORS, trusted host checks, production HTTPS checks,
  no-store, restrictive API headers, disabled docs/debug/admin routes, 16 KiB request bounds,
  strict field allowlists, parameterised queries and errors without submitted values or SQL.
  Database-backed rate limits apply across workers, with hashed identifiers and stale-counter cleanup.
- **Reproducible tests:** a loopback-only SCRAM-protected PostgreSQL runner creates fresh
  databases and roles, applies migrations, runs tests and stops the instance in a finally block.
  Passwords are generated per run and never committed. The full suite refuses to run without
  the explicit disposable database environment; it does not silently mock or skip PostgreSQL.

## Files and structure

```text
backend/
  app/
    config.py          validated explicit settings
    db.py              bounded PostgreSQL engine and request sessions
    models.py          six Phase 01 tables and constraints
    security.py        Google verification, HMAC/CSRF and durable rate limits
    schemas.py         bounded input/output models
    main.py            app factory, HTTP protections and protected routes
  alembic.ini          no connection credentials
  migrations/
    env.py             explicit migration connection handling
    script.py.mako
    versions/0001_identity_and_visions.py
    README.md
  tests/
    conftest.py        disposable DB fixtures and generated signed tokens
    test_auth.py
    test_config.py
    test_environment.py
    test_http_security.py
    test_migrations.py
    test_visions.py
  pyproject.toml, uv.lock
scripts/
  check_repository.py   retained repository guard
  run_postgres_tests.py fresh-cluster test runner
docs/
  PHASE_01_BACKEND.md   API, settings, migration roles and reproduction guide
  PHASE_01_REPORT.md    this report
  DEVELOPMENT_SETUP.md updated current commands
  DECISIONS.md         append-only decisions/results
  TEST_PLAN.md         phase boundaries and current coverage
```

README now points to the backend guide/report. All example environment values remain empty.
The only dependency adjustment was replacing the Phase 00 HTTPX test dependency with exact
**httpx2 2.16.2**, required by the locked Starlette 1.10.0 test client. Its dependencies are locked;
the runtime framework/database versions were retained. Ruff recognises FastAPI's immutable
Depends/Query defaults. No warnings were globally suppressed to make tests pass.

## Verification commands and results

Commands use repository root unless otherwise noted.

| Verification | Result |
| --- | --- |
| `uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin` | **63 passed**, no failures/skips, final run 10.04 seconds of pytest execution |
| Authentication tests | 17 passed: owner-only enrolment, signed-token claims/signature/nonce/authorised-party failures, replay/expiry, CSRF/Origin, cookies/hashes, logout/rotation, provider failure and rate limits |
| Configuration tests | 10 passed: missing/insecure config fails, explicit owner/secret, exact origins, PostgreSQL-only settings, local HTTP restriction |
| Dependency tests | 6 passed |
| HTTP protection tests | 4 passed: headers/docs, CORS, host/HTTPS, request bounds and redacted validation errors |
| PostgreSQL migration/constraint tests | 3 passed: upgrade/repeated upgrade preserving data/downgrade/re-upgrade; ORM/schema agreement; foreign/unique/check/composite-owner constraints; limited role cannot create/drop tables |
| Protected CRUD tests | 11 passed: authorised lifecycle/history, unauthorised operations, owner isolation, CSRF, validation/injection handling, concurrent edit conflict, rollback on failed history write |
| Repository preservation tests | 12 passed: original bytes, official font hashes, empty templates, guard behavior and ignored paths |
| `uv lock --project backend --check` | Passed, 66-package resolution matches lockfile |
| `uv run --project backend --frozen ruff check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts` | Passed |
| `uv run --project backend --frozen ruff format --check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts` | Passed, 21 Python files formatted |
| `uv run --project backend --frozen pip-audit` | No known vulnerabilities found |
| `python scripts/check_repository.py` | Final candidate-source scan: zero findings |
| `git diff --check` | Passed |
| Phase 00 pre-commit frontend checks | TypeScript passed; two tests passed; Expo dependencies up to date; npm audit zero vulnerabilities |

The final full suite contains 35 PostgreSQL-marked tests and 28 configuration/environment/source
checks. Integration tests use real PostgreSQL processes, transactions, row locks and role privileges.
Migration tests use a separate disposable database. Google tests generate RSA keys/certificates
and signed synthetic tokens at runtime. Only the public-certificate transport is substituted;
production signature and claim verification are exercised. There are no real credentials in fixtures.

The actual test server was **PostgreSQL 18.7**, EDB Windows binary build 2. The downloaded archive
was verified against its [official SHA-256](https://get.enterprisedb.com/postgresql/postgresql-18.7-2-windows-x64-binaries.zip.sha256):
`74f3740a2e7844118857f297c2067d226f8f2b0652de96022ce54bb27cd60a79`.
All cluster files and logs reside in ignored tmp/. Every test cluster has been stopped; no
Windows database service was installed. See PHASE_01_BACKEND.md for exact reproduction instructions.

## Failures investigated and corrected

Docker Desktop's Linux engine returned local API 500 errors and could not pull/run the database
image. Instead of substituting mocked database tests, used the official portable Windows PostgreSQL
distribution. A newer EDB build with a published checksum was selected before executing the tests.

The first test collection exposed Starlette's HTTPX deprecation under warnings-as-errors. Updated
the development client to its documented HTTPX2 dependency and re-locked. The first full suite
passed 59 tests and failed on Alembic's deprecated path-separator setting plus connection cleanup
following that failure. Added path_separator=os and unconditional migration-engine cleanup, then
reran successfully. Tightened partial updates, ETag handling, history pagination and logout under
throttling, and reran the final 63-test suite. Ruff findings were fixed and checks repeated.

No failing tests are being represented as passed; no warnings or PostgreSQL tests were suppressed.

## Remaining gates and limitations

- **Live Google/browser sign-in is not tested.** Production OAuth configuration and the real
  authorised owner issuer/sub remain unset and require the owner's secure configuration gate.
  The official frontend Google control belongs to the UI phase. Until settings are supplied,
  the application factory intentionally fails closed.
- **No deployment or production TLS test.** API header/cookie logic is tested using ASGI HTTPS
  requests, not a deployed certificate/proxy. Hosting, region, budget, durable backups, runtime
  role provisioning, proxy trust, operational rate limits and session-retention maintenance
  need deployment review. The API CSP is not a completed Google-compatible web CSP.
- **No Phase 02 execution engine.** Cycle/goal constraints, recurrence, locked commitments,
  scoring, check-ins, reviews and Python/TypeScript golden parity are not implemented.
- **No Phase 03 vault or sync.** KDF/encryption/recovery, local data operations, device lifecycle,
  operation idempotency, outbox and conflict reconciliation await that gate. This backend does
  not erase or lock offline data when its session expires.
- **No Phase 06 packaging or physical-phone evidence.** Offline cold launch, service workers,
  caching, installation, updates, browser storage limits and Android/iOS testing remain future work.
  No new product UI exists in this phase, so mobile screenshots would not demonstrate its backend behavior.

The release acceptance matrix remains a release plan. Phase 01 supplies partial AT-06/AT-10/AT-11
evidence, not full release acceptance. Review this report and approve Phase 02 explicitly before
execution-engine work begins.
