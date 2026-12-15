"""Explicit owner-serialized publication, shared by direct APIs and sync dispatch."""

import hashlib
import uuid

from fastapi import HTTPException
from sqlalchemy import event, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, object_session

from app import domain_models as dm
from app.domain_service import encoded
from app.models import Vision, VisionRevision
from app.offline_contracts import canonical, intent_digest
from app.sync_models import Alias, ChangeEvent, ChangeGroup, OwnerState, Resolution

DOMAIN = {
    Vision: "vision",
    dm.Cycle: "cycle",
    dm.Goal: "goal",
    dm.Habit: "habit",
    dm.Schedule: "schedule",
    dm.Week: "week",
    dm.Occurrence: "occurrence",
    dm.Activity: "activity",
    dm.Outcome: "outcome",
    dm.Journal: "journal",
    dm.Audit: "history",
    VisionRevision: "vision_history",
}
TABLES = {m.__tablename__ for m in DOMAIN}
MAX_EVENT = 64 * 1024
MAX_GROUP = 8 * 1024 * 1024
MAX_SNAPSHOT = 64 * 1024 * 1024


class PublicationSession(Session):
    """Fail closed if an API writer attempts to commit domain rows without publishing."""


@event.listens_for(PublicationSession, "before_flush")
def collect(db, context, instances):
    for row in set(db.new) | set(db.dirty) | set(db.deleted):
        if type(row) not in DOMAIN:
            continue
        if not db.info.get("owner_state") or row in db.deleted:
            raise RuntimeError("Domain write requires an owner publication unit of work")
        if row.owner_id != db.info["owner_state"].owner_id:
            raise RuntimeError("Publication owner mismatch")
        db.info.setdefault("changes", set()).add(row)


@event.listens_for(PublicationSession, "before_commit")
def guard_commit(db):
    if not db.in_nested_transaction():
        db.flush()
        if db.info.get("changes"):
            raise RuntimeError("Unpublished domain mutation")


@event.listens_for(PublicationSession, "do_orm_execute")
def guard_bulk(state):
    statement = state.statement
    if (state.is_update or state.is_delete or state.is_insert) and getattr(
        getattr(statement, "table", None), "name", None
    ) in TABLES:
        raise RuntimeError("Bulk domain writes bypass publication")


@event.listens_for(PublicationSession, "after_transaction_end")
def clear_transaction(db, transaction):
    if transaction.parent is None:
        for key in ["changes", "owner_state", "sync_dispatch", "late_declaration"]:
            db.info.pop(key, None)


def begin(db, owner_id):
    if db.info.get("owner_state"):
        if db.info["owner_state"].owner_id != owner_id:
            raise RuntimeError("Owner changed within transaction")
        return db.info["owner_state"]
    db.execute(
        insert(OwnerState)
        .values(owner_id=owner_id, stream_epoch=uuid.uuid4(), committed_seq=0, protocol_version=1)
        .on_conflict_do_nothing()
    )
    row = db.scalar(
        select(OwnerState)
        .where(OwnerState.owner_id == owner_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    db.info["owner_state"] = row
    db.info["changes"] = set()
    return row


def event_body(row):
    return _encoded_event(row)[0]


def _encoded_event(row):
    body = encoded(row)
    if isinstance(row, dm.Cycle):
        db = object_session(row)
        body["end_reason"] = db.scalar(
            select(dm.Audit.reason)
            .where(
                dm.Audit.owner_id == row.owner_id,
                dm.Audit.entity_id == row.id,
                dm.Audit.snapshot["status"].astext == "review",
            )
            .order_by(dm.Audit.revision)
            .limit(1)
        )
    if isinstance(row, dm.Week):
        db = object_session(row)
        prior = db.scalar(
            select(ChangeEvent.body)
            .where(
                ChangeEvent.owner_id == row.owner_id,
                ChangeEvent.body["kind"].astext == "week",
                ChangeEvent.body["id"].astext == str(row.id),
            )
            .order_by(ChangeEvent.seq)
            .limit(1)
        )
        identifiers = sorted(
            str(value)
            for value in db.scalars(select(dm.Occurrence.id).where(dm.Occurrence.week_id == row.id))
        )
        original = prior["data"]["original_ids"] if prior else identifiers
        body.update(
            original_ids=original,
            addition_ids=[value for value in identifiers if value not in original],
            membership_provenance="publication" if prior else "initial_confirmed_baseline",
        )
    # Vision history has a composite primary key and no standalone UUID.
    key = (
        str(row.vision_id) + ":" + str(row.revision)
        if isinstance(row, VisionRevision)
        else str(row.id)
    )
    result = {
        "schema_version": 1,
        "kind": DOMAIN[type(row)],
        "id": key,
        "revision": row.revision,
        "event_kind": "upsert",
        "data": body,
    }
    raw = canonical(result).encode()
    if len(raw) > MAX_EVENT:
        raise HTTPException(422, "SYNC_EVENT_TOO_LARGE")
    return result, raw


def publish(db, operation_id=None, actor_device_id=None, extra=None):
    db.flush()
    rows = db.info.get("changes", set())
    events = sorted(
        [event_body(row) for row in rows] + (extra or []), key=lambda e: (e["kind"], e["id"])
    )
    if not events:
        return None, []
    identities = {}
    for row in rows:
        if isinstance(row, (dm.Audit, VisionRevision)):
            continue
        if row.id in identities and identities[row.id] is not type(row):
            raise HTTPException(409, "DOMAIN_IDENTITY_COLLISION")
        identities[row.id] = type(row)
    if identities:
        for model in DOMAIN:
            if model in {dm.Audit, VisionRevision}:
                continue
            found = db.scalars(
                select(model.id).where(
                    model.owner_id == db.info["owner_state"].owner_id, model.id.in_(identities)
                )
            )
            if any(identities[value] is not model for value in found):
                raise HTTPException(409, "DOMAIN_IDENTITY_COLLISION")
    size = len(canonical(events).encode())
    if any(len(canonical(item).encode()) > MAX_EVENT for item in events):
        raise HTTPException(422, "SYNC_EVENT_TOO_LARGE")
    if size > MAX_GROUP or len(events) > 5000:
        raise HTTPException(422, "SYNC_GROUP_TOO_LARGE")
    state = db.info["owner_state"]
    state.committed_seq += 1
    group = ChangeGroup(
        owner_id=state.owner_id,
        stream_epoch=state.stream_epoch,
        seq=state.committed_seq,
        operation_id=operation_id,
        actor_device_id=actor_device_id,
        event_count=len(events),
        byte_count=size,
        digest=intent_digest(events),
    )
    db.add(group)
    db.flush()
    db.add_all(
        [
            ChangeEvent(
                owner_id=state.owner_id,
                stream_epoch=state.stream_epoch,
                seq=group.seq,
                event_index=i,
                body=e,
            )
            for i, e in enumerate(events)
        ]
    )
    db.flush()
    db.info["changes"] = set()
    return group, events


def metadata_events(db, owner_id, operation_id=None):
    result = []
    for model, kind in [(Alias, "alias"), (Resolution, "resolution_history")]:
        query = select(model).where(model.owner_id == owner_id)
        if operation_id is not None:
            query = query.where(
                (model.creation_operation_id if model is Alias else model.operation_id)
                == operation_id
            )
        for row in db.scalars(query):
            identifier = (
                f"{row.device_id}:{row.local_id}" if model is Alias else str(row.operation_id)
            )
            item = {
                "schema_version": 1,
                "kind": kind,
                "id": identifier,
                "revision": 1,
                "event_kind": "upsert",
                "data": encoded(row),
            }
            if len(canonical(item).encode()) > MAX_EVENT:
                raise HTTPException(422, "SYNC_EVENT_TOO_LARGE")
            result.append(item)
    return result


def finish(db):
    if db.info.get("sync_dispatch"):
        db.flush()
        return
    publish(db)
    db.commit()


def snapshot_events(db, owner_id):
    events, size = [], 2

    def append(item, raw):
        nonlocal size
        size += len(raw) + bool(events)
        if size > MAX_SNAPSHOT:
            raise HTTPException(422, "SYNC_SNAPSHOT_TOO_LARGE")
        events.append((item, raw))

    # Same owner lock as writers. Materialise immutable rows, never paginate live data.
    for model in DOMAIN:
        rows = db.scalars(
            select(model).where(model.owner_id == owner_id).execution_options(yield_per=128)
        )
        try:
            for row in rows:
                append(*_encoded_event(row))
        finally:
            rows.close()
    for item in metadata_events(db, owner_id):
        append(item, canonical(item).encode())

    # Hash the same canonical array without building or encoding it again.
    events.sort(key=lambda pair: (pair[0]["kind"], pair[0]["id"]))
    digest = hashlib.sha256(b"[")
    for index, (_, raw) in enumerate(events):
        if index:
            digest.update(b",")
        digest.update(raw)
    digest.update(b"]")
    return [item for item, _ in events], size, digest.hexdigest()
