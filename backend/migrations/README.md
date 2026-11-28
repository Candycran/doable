# Database migration boundary

PostgreSQL 18.7 is the approved Phase 01 baseline. Revision 0001 creates users, hashed
sessions, one-use login challenges, rate-limit counters, owned visions and vision history.
Migration code explicitly defines the schema; application startup never calls create_all.

Supply DOABLE_DATABASE_URL through an untracked process environment. No URL belongs in
alembic.ini. The migration role owns the schema; the application role needs only CONNECT,
schema USAGE and SELECT/INSERT/UPDATE/DELETE on application tables. It must not be a
superuser or have CREATE/DROP privileges. The disposable test runner exercises this split.

Upgrade from backend/ with `uv run --env-file .env.migrations alembic upgrade head`.
The operator must verify the target database first. A downgrade removes the Phase 01
tables and is destructive; it is tested only on the runner's separate disposable migration
database. Do not downgrade a real database without a reviewed backup/migration plan.
No production or paid database has been provisioned.
