"""No database URL or credentials are written into Alembic configuration."""

import os

from alembic import context
from app import (
    domain_models,  # noqa: F401 -- register execution metadata
    sync_models,  # noqa: F401 -- register sync metadata
)
from app.models import Base
from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool

config = context.config


def run(connection):
    context.configure(connection=connection, target_metadata=Base.metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


if context.is_offline_mode():
    raise RuntimeError("Offline SQL output is disabled; migrate the selected PostgreSQL database")
elif config.attributes.get("connection") is not None:
    run(config.attributes["connection"])
else:
    url = os.environ.get("DOABLE_DATABASE_URL")
    if not url or not url.startswith("postgresql+psycopg://"):
        raise RuntimeError(
            "Set DOABLE_DATABASE_URL to an explicitly authorised PostgreSQL database"
        )
    engine = create_engine(url, poolclass=NullPool, hide_parameters=True)
    with engine.connect() as connection:
        run(connection)
    engine.dispose()
