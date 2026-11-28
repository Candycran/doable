import uuid
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from app.models import Base, User, Vision, VisionRevision
from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.exc import IntegrityError, ProgrammingError
from sqlalchemy.orm import Session

from tests.conftest import disposable_url

pytestmark = pytest.mark.postgres
BACKEND = Path(__file__).resolve().parents[1]


@pytest.fixture
def migration_engine():
    engine = create_engine(disposable_url("DOABLE_TEST_MIGRATION_URL"), hide_parameters=True)
    try:
        yield engine
    finally:
        engine.dispose()


def test_upgrade_downgrade_and_metadata_match(migration_engine):
    engine = migration_engine
    config = Config(str(BACKEND / "alembic.ini"))
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "head")
        assert compare_metadata(MigrationContext.configure(connection), Base.metadata) == []
        user_id = uuid.uuid4()
        connection.execute(
            User.__table__.insert().values(
                id=user_id,
                issuer="https://accounts.google.com",
                subject="synthetic-migration-owner",
            )
        )
        command.upgrade(config, "head")
        assert connection.scalar(select(User.id)) == user_id
        command.downgrade(config, "base")
        assert inspect(connection).get_table_names() == ["alembic_version"]
        command.upgrade(config, "head")
        assert compare_metadata(MigrationContext.configure(connection), Base.metadata) == []
        assert connection.execute(text("SHOW server_version")).scalar().startswith("18.7")


def test_actual_postgresql_constraints(admin_engine):
    owner, other, vision_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    with Session(admin_engine) as db:
        db.add_all(
            [
                User(id=owner, issuer="https://accounts.google.com", subject="synthetic-one"),
                User(id=other, issuer="https://accounts.google.com", subject="synthetic-two"),
            ]
        )
        db.commit()
        db.add(User(issuer="https://accounts.google.com", subject="synthetic-one"))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        db.add(Vision(owner_id=uuid.uuid4(), vision="Synthetic"))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        db.add(Vision(id=vision_id, owner_id=owner, vision="Synthetic"))
        db.commit()
        db.add(
            VisionRevision(
                vision_id=vision_id,
                revision=1,
                owner_id=other,
                vision="Synthetic",
                annual_direction="",
                reason="",
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        db.add(Vision(owner_id=owner, vision="Synthetic", revision=0))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        db.add(Vision(owner_id=owner, vision="x" * 4001))
        with pytest.raises(IntegrityError):
            db.commit()


def test_runtime_role_cannot_create_schema_or_drop_tables(settings):
    engine = create_engine(settings.database_url.get_secret_value(), hide_parameters=True)
    with engine.connect() as connection:
        assert (
            connection.execute(
                text("SELECT rolsuper FROM pg_roles WHERE rolname=current_user")
            ).scalar()
            is False
        )
        connection.rollback()
        with pytest.raises(ProgrammingError):
            connection.execute(text("CREATE TABLE public.forbidden_test (id int)"))
        connection.rollback()
        with pytest.raises(ProgrammingError):
            connection.execute(text("DROP TABLE visions"))
        connection.rollback()
    engine.dispose()
