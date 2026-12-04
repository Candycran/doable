"""Protocol boundaries and cross-device checks using actual PostgreSQL."""

import copy
import uuid
from datetime import timedelta

import pytest
from app.db import session_for
from app.domain_models import Journal
from app.models import User
from app.offline_contracts import canonical
from app.security import digest, now, random_token
from app.sync_models import Alias, Bootstrap, BootstrapItem, ChangeGroup, Device, OwnerState
from app.sync_publication import begin, publish
from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from tests.test_sync import enrol, push
from tests.test_sync_domain import definitions, domain_intent

pytestmark = pytest.mark.postgres


def test_foreign_device_cannot_cross_owner_boundary(authenticated, settings, admin_engine):
    enrol(authenticated)
    foreign_owner, foreign_device, secret = uuid.uuid4(), uuid.uuid4(), random_token()
    with Session(admin_engine) as db:
        db.add(
            User(
                id=foreign_owner,
                issuer="https://accounts.google.com",
                subject="synthetic-foreign-owner",
            )
        )
        db.flush()
        db.add(
            Device(
                id=foreign_device,
                owner_id=foreign_owner,
                secret_hash=digest(settings, "device", secret),
            )
        )
        db.commit()
    assert (
        authenticated.get(
            "/api/v1/sync/status",
            headers={"X-Doable-Device": str(foreign_device), "X-Doable-Device-Secret": secret},
        ).status_code
        == 403
    )


def test_reauthentication_retains_device_and_old_cursor_is_device_bound(
    authenticated, login, admin_engine
):
    client = authenticated
    first = enrol(client)
    cut = client.post("/api/v1/sync/bootstrap", json={}).json()
    client.headers["X-CSRF-Token"] = login().json()["csrf_token"]
    assert client.get("/api/v1/sync/status").status_code == 403
    resumed = client.post("/api/v1/sync/devices/resume", json={})
    assert resumed.status_code == 200 and resumed.json()["device_id"] == first["device_id"]
    assert (
        client.get("/api/v1/sync/pull", params={"applied_cursor": cut["cut_cursor"]}).status_code
        == 200
    )
    with admin_engine.begin() as db:
        db.execute(update(OwnerState).values(stream_epoch=uuid.uuid4(), committed_seq=0))
    assert (
        client.get("/api/v1/sync/pull", params={"applied_cursor": cut["cut_cursor"]}).json()[
            "detail"
        ]
        == "RESNAPSHOT_REQUIRED"
    )
    client.headers["X-CSRF-Token"] = login().json()["csrf_token"]
    enrol(client)
    assert (
        client.get("/api/v1/sync/pull", params={"applied_cursor": cut["cut_cursor"]}).status_code
        == 409
    )
    assert (
        client.get(
            "/api/v1/sync/bootstrap/page", params={"page_token": cut["page_token"]}
        ).status_code
        == 409
    )


def test_bootstrap_session_bound_and_expired_only_cleanup(authenticated, admin_engine):
    client = authenticated
    enrol(client)
    assert (
        client.post("/api/v1/visions", json={"vision": "Synthetic snapshot retention"}).status_code
        == 201
    )
    snapshots = [client.post("/api/v1/sync/bootstrap", json={}).json() for _ in range(3)]
    assert client.post("/api/v1/sync/bootstrap", json={}).status_code == 409
    with admin_engine.begin() as db:
        db.execute(
            update(Bootstrap)
            .where(Bootstrap.id == uuid.UUID(snapshots[0]["snapshot_id"]))
            .values(expires_at=now() - timedelta(seconds=1))
        )
    assert client.post("/api/v1/sync/bootstrap", json={}).status_code == 200
    with Session(admin_engine) as db:
        assert (
            db.get(
                Bootstrap,
                (uuid.UUID(snapshots[0]["owner_id"]), uuid.UUID(snapshots[0]["snapshot_id"])),
            )
            is None
        )
        assert db.scalar(select(func.count()).select_from(BootstrapItem)) == 6
    for snapshot in snapshots[1:]:
        assert (
            client.get(
                "/api/v1/sync/bootstrap/page", params={"page_token": snapshot["page_token"]}
            ).status_code
            == 200
        )


def test_cross_device_journal_natural_key_conflicts_without_overwrite(api, login, admin_engine):
    cycle, _, _ = definitions(api)
    first = enrol(api)

    def journal(device, note):
        identifier = str(uuid.uuid4())
        raw = domain_intent(
            device,
            "journal",
            "journal.save",
            identifier,
            {"data": {"note": note}, "reason": ""},
            {"cycle_id": cycle["id"], "day": "2028-03-24", "kind": "note", "entity_id": identifier},
        )
        raw["entity_ref"] = {"local_ref": identifier}
        raw["local_date"] = "2028-03-24"
        return raw

    original = journal(first, "Synthetic first-device note")
    accepted = push(api, original).json()["receipts"][0]
    assert accepted["status"] == "accepted", accepted
    api.headers["X-CSRF-Token"] = login().json()["csrf_token"]
    second = enrol(api)
    competing = journal(second, "Synthetic second-device note")
    result = push(api, competing).json()["receipts"][0]
    assert result["status"] == "conflict", result
    detail = api.get(f"/api/v1/sync/conflicts/{result['result']['conflict_id']}").json()
    assert detail["versions"]["local_intent"] == competing
    with Session(admin_engine) as db:
        records = list(db.scalars(select(Journal)))
        assert len(records) == 1 and records[0].data["note"] == "Synthetic first-device note"
    resolution = copy.deepcopy(competing)
    resolution.update(
        operation_id=str(uuid.uuid4()), operation_type="conflict.resolve", base_revision=1
    )
    resolution["payload"]["command"] = {
        "original_operation_id": competing["operation_id"],
        "conflict_id": result["result"]["conflict_id"],
        "observed_revision": 1,
        "action": "keep_server",
        "reason": "Synthetic explicitly reviewed journal choice",
        "children": "preserve_blocked",
        "replacement": None,
    }
    resolved = push(api, resolution).json()["receipts"][0]
    assert resolved["status"] == "accepted", resolved
    with Session(admin_engine) as db:
        alias = db.get(
            Alias,
            (
                uuid.UUID(second["owner_id"]),
                uuid.UUID(second["device_id"]),
                uuid.UUID(competing["entity_ref"]["local_ref"]),
            ),
        )
        assert str(alias.canonical_id) == accepted["result"]["primary"]["id"]


def test_exact_eight_mib_group_and_one_byte_over_roll_back(authenticated, admin_engine):
    device = enrol(authenticated)
    owner = uuid.UUID(device["owner_id"])
    # 129 individually bounded synthetic audit events, with an independently calculated total.
    events = [
        {
            "schema_version": 1,
            "kind": "history",
            "id": str(uuid.uuid4()),
            "revision": 1,
            "event_kind": "upsert",
            "data": {"synthetic": ""},
        }
        for _ in range(129)
    ]
    remaining = 8 * 1024 * 1024 - len(canonical(events).encode())
    for index, event in enumerate(events):
        width = remaining // (len(events) - index)
        event["data"]["synthetic"] = "x" * width
        remaining -= width
    assert len(canonical(events).encode()) == 8 * 1024 * 1024
    assert all(len(canonical(event).encode()) <= 64 * 1024 for event in events)
    with session_for(admin_engine) as db:
        begin(db, owner)
        group, _ = publish(db, extra=events)
        assert group.byte_count == 8 * 1024 * 1024
        db.commit()
    events[0]["data"]["synthetic"] += "x"
    with session_for(admin_engine) as db:
        begin(db, owner)
        with pytest.raises(HTTPException, match="SYNC_GROUP_TOO_LARGE"):
            publish(db, extra=events)
        db.rollback()
    with Session(admin_engine) as db:
        assert db.scalar(select(OwnerState.committed_seq)) == 1
        assert db.scalar(select(func.count()).select_from(ChangeGroup)) == 1
