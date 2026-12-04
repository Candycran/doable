"""Controlled barriers exercise independent actual PostgreSQL transactions."""

import threading
import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest
from app.db import session_for
from app.models import User, Vision
from app.sync_models import ChangeGroup, OwnerState
from app.sync_publication import begin, publish
from sqlalchemy import select, text
from sqlalchemy.exc import ProgrammingError

pytestmark = pytest.mark.postgres


@pytest.mark.parametrize("rollback", [False, True])
def test_commit_order_cannot_overtake_locked_owner(admin_engine, rollback):
    owner_id = uuid.uuid4()
    with admin_engine.begin() as connection:
        connection.execute(
            User.__table__.insert().values(
                id=owner_id, issuer="https://accounts.google.com", subject="synthetic-order-owner"
            )
        )
    first_locked, second_started, release, second_locked = [threading.Event() for _ in range(4)]

    def first():
        with session_for(admin_engine) as db:
            begin(db, owner_id)
            db.add(Vision(owner_id=owner_id, vision="Synthetic first"))
            group, _ = publish(db)
            assert group.seq == 1
            first_locked.set()
            assert release.wait(10)
            db.rollback() if rollback else db.commit()

    def second():
        assert first_locked.wait(10)
        with session_for(admin_engine) as db:
            second_started.set()
            begin(db, owner_id)
            second_locked.set()
            db.add(Vision(owner_id=owner_id, vision="Synthetic second"))
            group, _ = publish(db)
            db.commit()
            return group.seq

    with ThreadPoolExecutor(max_workers=2) as pool:
        a, b = pool.submit(first), pool.submit(second)
        try:
            assert second_started.wait(10)
            assert not second_locked.wait(0.25)
            # A has allocated a counter but has not committed; independent readers see nothing.
            with admin_engine.connect() as reader:
                assert reader.scalar(select(ChangeGroup.seq)) is None
        finally:
            release.set()
        a.result(timeout=15)
        assert b.result(timeout=15) == (1 if rollback else 2)
    with admin_engine.connect() as reader:
        assert reader.scalar(select(OwnerState.committed_seq)) == (1 if rollback else 2)
        assert list(reader.scalars(select(ChangeGroup.seq).order_by(ChangeGroup.seq))) == (
            [1] if rollback else [1, 2]
        )


def test_application_session_refuses_unpublished_mutation(admin_engine):
    owner_id = uuid.uuid4()
    with admin_engine.begin() as connection:
        connection.execute(
            User.__table__.insert().values(
                id=owner_id, issuer="https://accounts.google.com", subject="synthetic-guard-owner"
            )
        )
    with session_for(admin_engine) as db:
        begin(db, owner_id)
        db.add(Vision(owner_id=owner_id, vision="Synthetic must rollback"))
        with pytest.raises(RuntimeError, match="Unpublished"):
            db.commit()
        db.rollback()
    with admin_engine.connect() as connection:
        assert connection.scalar(select(Vision.id)) is None
        assert connection.scalar(select(ChangeGroup.seq)) is None


def test_runtime_cannot_rewrite_receipts(settings):
    from app.db import make_engine

    engine = make_engine(settings)
    try:
        with engine.connect() as connection:
            with pytest.raises(ProgrammingError):
                connection.execute(text("UPDATE sync_receipts SET status='accepted'"))
            connection.rollback()
            with pytest.raises(ProgrammingError):
                connection.execute(text("DELETE FROM sync_change_events"))
    finally:
        engine.dispose()
