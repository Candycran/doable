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


def test_checkpoint_upgrade_preserves_execution_rows(migration_engine):
    """Exercise the actual 0002 -> 0003 path, including legacy nullable schedule bounds."""
    from datetime import date, timedelta

    config = Config(str(BACKEND / "alembic.ini"))
    owner, cycle_id, goal_id, habit_id, schedule_id = [uuid.uuid4() for _ in range(5)]
    first = date(2028, 3, 24)
    with migration_engine.begin() as connection:
        config.attributes["connection"] = connection
        command.downgrade(config, "base")
        command.upgrade(config, "0002")
        connection.execute(
            User.__table__.insert().values(
                id=owner, issuer="https://accounts.google.com", subject="synthetic-checkpoint"
            )
        )
        values = dict(
            owner=owner,
            cycle=cycle_id,
            goal=goal_id,
            habit=habit_id,
            schedule=schedule_id,
            first=first,
            last=first + timedelta(days=83),
        )
        connection.execute(
            text("""
            INSERT INTO cycles(id,owner_id,vision_snapshot,title,mission,identity,color,
                timezone,start_date,end_date,status,revision)
            VALUES (:cycle,:owner,'{}','Synthetic','Synthetic','explorer','#4CAF50',
                'Europe/London',:first,:last,'draft',1)
        """),
            values,
        )
        connection.execute(
            text("""
            INSERT INTO goals(id,owner_id,cycle_id,title,motivation,baseline,target,unit,
                target_date,active,revision)
            VALUES (:goal,:owner,:cycle,'Synthetic','',0,1,'',:last,true,1)
        """),
            values,
        )
        connection.execute(
            text("""
            INSERT INTO habits(id,owner_id,cycle_id,goal_id,title,note,revision)
            VALUES (:habit,:owner,:cycle,:goal,'Synthetic','',1)
        """),
            values,
        )
        connection.execute(
            text("""
            INSERT INTO schedules(id,owner_id,habit_id,effective_week,kind,weekdays,
                quota,target_type,target,unit,enabled,revision)
            VALUES (:schedule,:owner,:habit,1,'quota','[]',2,'binary',1,'',true,1)
        """),
            values,
        )
        command.upgrade(config, "head")
        row = connection.execute(
            text("SELECT quota,target,start_date,end_date FROM schedules WHERE id=:schedule"),
            values,
        ).one()
        assert tuple(row) == (2, 1, None, None)
        assert connection.scalar(text("SELECT revision FROM cycles WHERE id=:cycle"), values) == 1
        command.downgrade(config, "0002")
        assert (
            connection.scalar(text("SELECT quota FROM schedules WHERE id=:schedule"), values) == 2
        )
        command.upgrade(config, "head")
        assert compare_metadata(MigrationContext.configure(connection), Base.metadata) == []


def test_populated_phase02_sync_baseline_preserves_revisions_and_sessions(migration_engine):
    from app.sync_models import OwnerState

    owner, vision = uuid.uuid4(), uuid.uuid4()
    config = Config(str(BACKEND / "alembic.ini"))
    with migration_engine.begin() as connection:
        config.attributes["connection"] = connection
        command.downgrade(config, "base")
        command.upgrade(config, "0003")
        connection.execute(
            User.__table__.insert().values(
                id=owner,
                issuer="https://accounts.google.com",
                subject="synthetic-sync-migration-owner",
            )
        )
        connection.execute(
            Vision.__table__.insert().values(
                id=vision,
                owner_id=owner,
                vision="Synthetic preserved vision",
                annual_direction="",
                reason="",
                revision=7,
            )
        )
        connection.execute(
            text(
                "INSERT INTO auth_sessions(token_hash,user_id,expires_at) "
                "VALUES (:token,:owner,now()+interval '1 hour')"
            ),
            {"token": uuid.uuid4().hex + uuid.uuid4().hex, "owner": owner},
        )
        command.upgrade(config, "head")
        assert connection.scalar(select(Vision.revision).where(Vision.id == vision)) == 7
        assert (
            connection.scalar(select(OwnerState.committed_seq).where(OwnerState.owner_id == owner))
            == 0
        )
        assert connection.execute(text("SELECT device_id,revoked_at FROM auth_sessions")).one() == (
            None,
            None,
        )
        assert compare_metadata(MigrationContext.configure(connection), Base.metadata) == []
        command.downgrade(config, "0003")
        assert connection.scalar(select(Vision.revision).where(Vision.id == vision)) == 7
        command.upgrade(config, "head")
