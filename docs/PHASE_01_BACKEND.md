# Phase 01 backend foundation

The API implements configuration, Google identity verification, an explicit owner allowlist,
server sessions, CSRF protection and a narrow owned-vision CRUD slice. No execution engine,
cycles/goals/habit scheduling, offline vault, outbox, sync or frontend authentication control
is implemented. Phase 02 requires approval. Production Google credentials and hosting are not set up.

## PostgreSQL and migration roles

Baseline: PostgreSQL **18.7**, compatible with locked SQLAlchemy 2.1.9 and psycopg 3.3.9,
and tested with Python 3.13.15. PostgreSQL 18 is a supported major version; 18.7 is its
current supported patch selected for this task. PostgreSQL 19 is not needed to satisfy this
baseline. Review future security patches before adopting them; rerun the migration suite.
Sources: [PostgreSQL version policy](https://www.postgresql.org/support/versioning/),
[18.7 release](https://www.postgresql.org/about/news/postgresql-187-1712-1616-1520-1425-and-19-rc-2-released-3442/),
[Psycopg support](https://www.psycopg.org/install/).

Alembic 0001 creates users, auth_sessions, login_challenges, rate_limits, visions and
vision_revisions. It enforces unique issuer/sub identities, owner foreign keys, positive
revisions, bounded vision text and a composite history foreign key that prevents attaching
another owner's history to a vision. There is no schema creation during application startup.
No business tables from Phase 02 have been added.

Use a schema-owning migration role and a separate non-superuser application role. Grant the
application only database CONNECT, schema USAGE and SELECT/INSERT/UPDATE/DELETE on the six
application tables. Revoke PUBLIC CREATE on the schema. Do not grant application DDL privileges.
The real database tests exercise this permission split, not just an ORM approximation.

## Reproduce the actual database suite

Install or unpack PostgreSQL 18.7 from the [officially linked Windows binaries](https://www.postgresql.org/download/windows/).
The environment used here could not start Docker's Linux engine, so tests used the portable
EDB build in ignored tmp/. No Windows service or system PostgreSQL installation was created.

Verified binary archive: `postgresql-18.7-2-windows-x64-binaries.zip`, from
[EDB's binaries page](https://www.enterprisedb.com/download-postgresql-binaries).
Its [published SHA-256](https://get.enterprisedb.com/postgresql/postgresql-18.7-2-windows-x64-binaries.zip.sha256)
is `74f3740a2e7844118857f297c2067d226f8f2b0652de96022ce54bb27cd60a79`.
The earlier build-1 archive was not used to execute the database tests.

From the repository root:

```powershell
uv sync --project backend --frozen
uv run --project backend --frozen python scripts/run_postgres_tests.py --pg-bin tmp/postgres-runtime-18.7-2/pgsql/bin
```

Point --pg-bin at your own 18.7 bin directory if it is elsewhere. The runner creates a fresh
cluster in ignored tmp/, uses SCRAM authentication and random passwords, listens only on
127.0.0.1 at an available port, and creates two explicitly disposable test databases. It
applies migrations with the bootstrap role and grants a limited application role. Test
connection strings are passed in child-process environment variables, not saved in tracked
files or displayed. The initdb password file is removed after use. The cluster is stopped
in a finally block. Synthetic data/logs remain under ignored tmp/ for diagnosis.

The full suite refuses to run without the runner's explicit disposable environment and
loopback database names. It does not silently substitute SQLite, mock the database or skip
integration tests. The separate migration database exercises upgrade, repeated upgrade
without data loss, metadata agreement, downgrade and fresh re-upgrade. Downgrade is tested
only against that disposable database. No application/production database is reset.

For only configuration/source checks, use the explicitly partial command:

```powershell
uv run --project backend --frozen pytest -c backend/pyproject.toml backend/tests tests/foundation -m "not postgres"
```

## Explicit configuration and local startup

Copy backend/.env.example to ignored backend/.env only when ready to supply local settings.
All tracked example values must remain empty. Required fields are environment, PostgreSQL
psycopg URL, public Google web client ID, canonical owner issuer, exact authorised owner sub,
random session secret of at least 32 characters, and a JSON list of exact allowed origins.
Obtain the owner's sub through an explicitly reviewed Google identity process; never adopt
the first account seen by the app. Do not place real identifiers or credentials in repository
documentation, fixtures, screenshots or chat. A separate ignored .env.migrations may contain
the migration-role database URL; no real configuration has been created in this task.

Production requires one HTTPS origin; remote production PostgreSQL requires sslmode=verify-full.
Development permits HTTP only for localhost/loopback origins. Use a cryptographically random
session secret, kept server-side. Changing it invalidates sessions and outstanding challenges.
Cookies are host-only, HttpOnly, SameSite=Strict, Path=/, and Secure with __Host- names in
production. Session lifetime defaults to eight hours, bounded to 15 minutes–24 hours. Local
HTTP development uses unprefixed, non-Secure cookies; it is not a production mode.

After selecting an explicitly authorised **local** database and filling untracked settings:

```powershell
Set-Location backend
uv run --frozen --env-file .env.migrations alembic upgrade head
uv run --frozen --env-file .env uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log
```

Do not use the migration role to run the API. No reload/debug or public OpenAPI/docs endpoints
are enabled. /health is a liveness endpoint, not a claim that the database or Google is ready.
A missing/unavailable database fails private operations safely; startup never silently creates it.
Behind a future HTTPS proxy, trust forwarded headers only from an explicitly selected proxy,
never arbitrary clients. Hosting, TLS termination, browser CSP/Google integration and production
configuration must be verified at the deployment gate. The current CSP protects JSON API responses;
it is not the eventual web application's Google-compatible CSP.

## Authentication protocol

1. Same-origin client fetches GET /api/v1/auth/challenge with credentials. The server stores
   hashes of a five-minute challenge and nonce, sets an HttpOnly browser-binding cookie and
   returns the nonce plus a CSRF token. Responses must not be cached.
2. The future official Google Identity Services control must use that nonce. Its callback
   POSTs the credential to /api/v1/auth/google with credentials, the exact permitted Origin
   and X-CSRF-Token. The client must not fabricate a Google button or send credentials in URLs.
3. The server checks browser binding, Origin, CSRF, one-use expiry and then google-auth's
   signature, issuer, audience and time validation. It checks nonce and authorised party
   and matches the explicitly configured owner subject. Email and sign-in order grant no access.
   A failed/expired challenge needs a new challenge; provider certificate requests time out at five seconds.
4. Only the configured owner may get a user row/session. The opaque session cookie is rotated
   on login; only its keyed hash is stored in PostgreSQL. GET /auth/session returns current
   authentication status and a session-bound CSRF token, with no owner identity disclosure.
5. All private operations independently require an unexpired, unrevoked session belonging to
   the configured owner. Mutations additionally require Origin and X-CSRF-Token. Logout
   revokes the session and clears its cookie even after the mutation rate limit is exhausted.

Challenge and login endpoints each allow ten requests/minute per direct client address by
default; authenticated mutations allow sixty/minute per owner. Atomic PostgreSQL counters
work across processes and survive application restarts. Identifiers are keyed hashes, and
stale rate-limit rows are pruned. No arbitrary X-Forwarded-For trust. Google tokens, nonce
values, raw session cookies and plaintext CSRF tokens are not stored in database records.
Expired session rows are denied immediately; maintenance/retention policy is documented as a
deployment decision rather than silently erasing audit data. Local vault lock/sign-out semantics
remain Phase 03 work; this API does not lock or erase the phone's future offline vault.

## API contract

| Method and path | Behavior |
| --- | --- |
| GET /api/v1/health | Public liveness only |
| GET /api/v1/auth/challenge | Rate-limited nonce and login CSRF challenge |
| POST /api/v1/auth/google | Server-verified owner login |
| GET /api/v1/auth/session | Protected status and session CSRF token |
| POST /api/v1/auth/logout | Protected CSRF-checked revocation, 204 |
| POST /api/v1/visions | Create owned vision, revision 1, 201 and ETag |
| GET /api/v1/visions | Owner-only active records; bounded limit/offset |
| GET /api/v1/visions/{id} | Owner-only record and ETag |
| PATCH /api/v1/visions/{id} | Partial non-null field update; matching If-Match required |
| DELETE /api/v1/visions/{id} | Archive, preserving history; matching If-Match required; 204 |
| GET /api/v1/visions/{id}/history | Owner-only bounded revision history, including archived records |

Use the quoted ETag returned by the server as If-Match (for example `"1"`). Missing revision
returns 428; stale revision returns 409. A row lock serialises competing updates. A record
and its history snapshot commit atomically; rejected writes roll back both. Delete is archival,
not physical erasure, preserving the approved history requirement. Foreign-owner IDs return
404; unauthenticated requests return 401 and unauthorised identities return 403.

Only vision, annual_direction and reason are writable. Extra fields/owner IDs are rejected.
Payloads are bounded to 16 KiB; field validation and JSON/plain-text handling prevent SQL or
HTML execution. Queries are parameterised. Validation/database errors omit submitted tokens,
personal field values and SQL arguments. Private API responses always carry no-store.
This is the Phase 01 CRUD proof; sync operation IDs, duplicate replay and domain constraints
such as five goals/one cycle belong to the execution/sync phases.

## Verification boundary

Tests use generated RSA keys and signed synthetic ID tokens. Only Google's certificate-fetch
transport is substituted; the real production verifier validates signatures and claims.
There is no fake-login route, test flag or first-owner shortcut in application code. Database
operations use actual PostgreSQL. Live Google/browser consent and production TLS have not
been tested because their configuration is still gated. See PHASE_01_REPORT.md for results.

## Phase 02 extension

The execution engine now extends this foundation; see PHASE_02_BACKEND.md for its routes,
UUID/revision contract, migrations and domain rules, and PHASE_02_REPORT.md for verification.
PUT is now included in exact-origin CORS and the existing CSRF/mutation-rate enforcement for
check-ins, notes and reviews. All Phase 01 authentication and vision regression tests still pass.
Domain integrity conflicts return sanitised 409 responses through their own dependency;
the Phase 01 API's error behaviour is unchanged. Offline sync remains a later phase.
