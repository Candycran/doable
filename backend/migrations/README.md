# Database migration boundary

Alembic is installed, but no database, schema or migration is created in Phase 00.
Phase 01 must confirm the database decision, define SQLAlchemy metadata and configure
Alembic using untracked settings. Do not put a database URL into alembic.ini.
Integration tests must exercise the selected database engine, including constraints,
transactions, ownership and upgrades. SQLite smoke tests cannot establish PostgreSQL parity.
