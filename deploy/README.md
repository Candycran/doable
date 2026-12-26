# Doable release configuration

**Unpublished.** These instructions require separate approval of the host, region, origin, storage, budget and deployment window. No user data belongs in this repository or in build artifacts.

## Dedicated PostgreSQL

Use durable managed PostgreSQL with private networking, verified TLS, encrypted storage, point-in-time recovery and a tested retention policy. Create separate migration and restricted API logins. Deny public database access. Grant CONNECT for this database only. Pre-create a clean NOLOGIN role named `doable_runtime` without elevated attributes or inherited memberships. The API login inherits this role only. Keep migration credentials outside the running application.

Run Alembic from the repository root using the migration role and a separately injected `DOABLE_DATABASE_URL`. Review `uv run --project backend --frozen alembic -c backend/alembic.ini current` and `heads` before applying `upgrade head` in a maintenance window. Require a verified pre-migration snapshot and a successful isolated rehearsal first. Stop on drift. At head 0004 apply the following grants in one transaction as schema owner. Check effective permissions, including inherited and PUBLIC privileges, before opening traffic.

```sql
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO doable_runtime;

GRANT SELECT, INSERT, UPDATE ON
    public.users, public.auth_sessions, public.login_challenges, public.rate_limits,
    public.visions, public.cycles, public.goals, public.outcomes, public.habits,
    public.schedules, public.weekly_plans, public.occurrences, public.activities, public.journals,
    public.sync_devices, public.sync_owner_state, public.sync_conflicts, public.sync_bootstraps
    TO doable_runtime;

GRANT SELECT, INSERT ON
    public.vision_revisions, public.domain_audit, public.sync_submissions, public.sync_receipts,
    public.sync_change_groups, public.sync_change_events, public.sync_aliases,
    public.sync_resolutions, public.sync_adoptions, public.sync_bootstrap_items
    TO doable_runtime;

GRANT DELETE ON public.login_challenges, public.rate_limits, public.sync_bootstraps,
    public.sync_bootstrap_items TO doable_runtime;
```

## Build once on an isolated runner

Use a clean checkout at the approved commit. Use Python 3.13 with uv, Node 24.21 and npm 11.19. Start without local environment files. Inject only the intended public Google web client ID into the frontend build. From the repository root run

```sh
uv sync --project backend --frozen --no-dev
npm --prefix frontend ci --ignore-scripts
npm --prefix frontend run check:expo
npm --prefix frontend run doctor
npm --prefix frontend run typecheck
EXPO_NO_DOTENV=1 npm --prefix frontend run build:web
```

Store the reviewed commit, lock hashes, immutable backend and complete `frontend/dist` together. Validate the origin, public client ID, dependency scans, worker version, compiled secret scan and tests first. Never package the checkout, local settings or test outputs into the public directory. Set `DOABLE_WEB_ROOT` to the absolute read-only dist path. The factory verifies the shell manifest at startup and holds public bytes in memory per worker. A hash checks consistency. It cannot authenticate an untrusted publisher.

## Serve from one origin

Use one dedicated HTTPS origin with no unrelated scripts, sibling apps or redirects on asset paths. Use a managed TLS ingress forwarding to the **loopback only** listener on the same host. Redirect HTTP to HTTPS before accepting any credentials. Require a trusted renewable certificate, TLS 1.2 or newer and exact Host validation. Replace forwarded headers at the ingress. Send the original Host, `X-Forwarded-Proto: https` and a verified client IP. Never trust client-provided forwarded IPs. Block direct external access to port 8000. Restrict request sizes and timeouts. Preserve the API's 16 KiB limit. Do not serve a catch-all SPA page for failed API paths.

Inject the seven settings in [the empty backend template](../backend/.env.example) from the authorised runtime secret manager. Use production mode, a separate least-privilege `postgresql+psycopg` URL with `sslmode=verify-full` and a trusted root, one exact HTTPS origin in the JSON list, a cryptographically random session secret of at least 32 bytes, the public ID, the canonical Google issuer and independently verified owner subject. No credentials in shell history, source, frontend, logs or diagnostic reports. Rotate by creating a new secret version, testing it, then invalidating old sessions and superseded credentials. Keep the runtime account separate from the migration account.

Run from the repository root under an unprivileged process supervisor. After a frozen sync, use

```sh
uv run --project backend --frozen --no-dev uvicorn app.release:create_release --app-dir backend --factory --host 127.0.0.1 --port 8000 --proxy-headers --forwarded-allow-ips 127.0.0.1 --no-access-log --no-server-header
```

Monitor `/api/v1/health` for process liveness. Check database connectivity and migration revision separately. The factory exposes public files and known navigation paths only. It requires revalidation of the worker, manifest and shell. Disable CDN/proxy caches, content rewriting and edge fallback pages. Preserve CSP, HSTS, nosniff, host-only cookies and private API `no-store`. Verify identity flows with the real CSP. Do not add inline scripts, analytics or a service-worker API cache.

## Identity and legal approval

Follow [Google web client registration](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid). Verify the domain and approve consent-screen name, contact, privacy and terms URLs. Create a Web client for exactly the approved origin with no path. The GIS callback sends a credential to the same-origin FastAPI endpoint. No OAuth client secret belongs in JavaScript. Match `EXPO_PUBLIC_GOOGLE_CLIENT_ID` to `DOABLE_GOOGLE_CLIENT_ID`. Verify the approved issuer/sub independently before enrolment. Never bootstrap ownership from the first login or an email address. Confirm challenge, owner denial, expiry, logout and revocation with authorised test accounts before admitting the owner.

The current terms and privacy screens describe a development service. They disclose local encryption, Google identity, readable server data, exports and retention. Before publishing, approve the operator and contact, purposes, processor/region details, actual log and backup retention, deletion and access procedure, consent requirements and incident contact. Check these against the selected provider. A local wipe or archive does not delete server data.

## Operations and recovery

- Collect request counts by route template, error status, latency, failed sign-ins, rate-limit counts, sync failures, database capacity, backup age and certificate expiry. Disable request body, cookies, credentials, query strings and SQL parameter logging. Redact provider and crash logs and restrict access. Assign on-call contacts, alert thresholds and spending caps before enabling any billable service.
- Agree recovery time and data loss limits first. Require encrypted automated backups with restricted access and independent retention. For a logical rehearsal use `pg_dump --format=custom --no-owner --no-acl` with a protected service configuration and encrypted output outside the repository. Check the archive with `pg_restore --list`. Restore with `pg_restore --exit-on-error --single-transaction --no-owner --no-acl` into a **new isolated empty** database at a compatible version. Reapply roles and grants. Validate Alembic head, owner isolation, foreign keys, receipts, immutable history, publication sequences, snapshots, score parity and reconnect behaviour. Record the recovery duration and cut. Never point live clients at a rehearsal.
- On suspected rollback, freeze mutations and retain both server states, transaction logs and local vaults. Reconcile missing receipt/feed history before resuming. Require reviewed epoch recovery and resnapshot if necessary. An old cursor is insufficient. Never replay blindly, discard pending operations or repair by resetting the owner.
- Publish a complete compatible artifact atomically only after separate approval. Keep the previous release available for rollback. Verify installed clients can finish saves and close before activation. Roll back only to a build compatible with the active database, vault and queued intent formats. Otherwise pause, preserve evidence and plan a forward recovery. No automatic database downgrade.

References include [Uvicorn proxy settings](https://www.uvicorn.org/settings/), [Google token verification](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) and [PostgreSQL backup guidance](https://www.postgresql.org/docs/current/backup-dump.html).
