"""Sync acceptance uses the disposable real PostgreSQL runtime and signed owner sessions."""

import copy
import uuid

import pytest
from app.models import Vision
from app.offline_contracts import intent_digest
from app.sync_models import ChangeEvent, ChangeGroup, OwnerState, Receipt
from sqlalchemy import select
from sqlalchemy.orm import Session

pytestmark = pytest.mark.postgres


def enrol(client):
    response = client.post("/api/v1/sync/devices", json={})
    assert response.status_code == 201, response.text
    device = response.json()
    client.headers.update(
        {"X-Doable-Device": device["device_id"], "X-Doable-Device-Secret": device["device_secret"]}
    )
    return device


def intent(device, operation="vision.create", value=None, entity_id=None, base=0, predecessor=None):
    entity_id = entity_id or str(uuid.uuid4())
    return {
        "protocol_version": 1,
        "record_schema_version": 1,
        "operation_id": str(uuid.uuid4()),
        "origin_device_id": device["device_id"],
        "enrolment_state": "bound",
        "entity_type": "vision",
        "entity_ref": {"local_ref": entity_id},
        "operation_type": operation,
        "base_revision": base,
        "base_from_operation": predecessor,
        "depends_on": [predecessor] if predecessor else [],
        "client_recorded_at": "2028-03-24T12:00:00.000Z",
        "local_date": None,
        "payload": {
            "command": value
            or {
                "vision": "Synthetic offline vision",
                "annual_direction": "Synthetic direction",
                "reason": "",
            },
            "context": {
                "entity_id": entity_id,
                "cycle_id": None,
                "week": None,
                "day": None,
                "kind": None,
            },
            "late_offline_declaration": None,
            "client_time_trusted": False,
        },
    }


def push(client, *operations):
    return client.post(
        "/api/v1/sync/push", json={"protocol_version": 1, "operations": list(operations)}
    )


def test_enrol_requires_device_secret_session_csrf_and_origin(authenticated):
    client = authenticated
    device = enrol(client)
    assert client.get("/api/v1/sync/status").status_code == 200
    assert (
        client.get("/api/v1/sync/status", headers={"X-Doable-Device-Secret": ""}).status_code == 403
    )
    assert (
        client.post("/api/v1/sync/bootstrap", json={}, headers={"X-CSRF-Token": ""}).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/sync/bootstrap", json={}, headers={"Origin": "https://untrusted.invalid"}
        ).status_code
        == 403
    )
    assert client.post("/api/v1/sync/devices", json={}).status_code == 409
    assert (
        client.post(f"/api/v1/sync/devices/{device['device_id']}/revoke", json={}).json()[
            "offline_erasure"
        ]
        is False
    )
    assert client.get("/api/v1/sync/status").status_code in {401, 403}


def test_durable_receipt_alias_replay_and_changed_uuid(authenticated, admin_engine):
    client = authenticated
    device = enrol(client)
    op = intent(device)
    first = push(client, op)
    assert first.status_code == 200, first.text
    accepted = first.json()["receipts"][0]
    assert accepted["status"] == "accepted", accepted
    assert push(client, op).json()["receipts"][0] == accepted
    changed = copy.deepcopy(op)
    changed["payload"]["command"]["vision"] = "Different immutable content"
    assert push(client, changed).status_code == 409
    lookup = client.post(
        "/api/v1/sync/receipts/query", json={"operation_ids": [op["operation_id"]]}
    )
    assert lookup.json()["receipts"][0] == accepted
    with Session(admin_engine) as db:
        assert len(list(db.scalars(select(Vision)))) == 1
        assert len(list(db.scalars(select(Receipt)))) == 1
        assert len(list(db.scalars(select(ChangeGroup)))) == 1
        assert len(list(db.scalars(select(ChangeEvent)))) == 3


def test_unbound_adoption_preserves_digest(authenticated):
    client = authenticated
    device = enrol(client)
    op = intent(device)
    op.update(origin_device_id=None, enrolment_state="unbound")
    assert push(client, op).status_code == 403
    adoption = {
        "operations": [
            {
                "operation_id": op["operation_id"],
                "intent_sha256": intent_digest(op),
                "provenance": "unbound",
                "source_device_id": None,
            }
        ],
        "reason": "Explicit synthetic local enrolment",
    }
    assert client.post("/api/v1/sync/adoptions", json=adoption).status_code == 200
    answer = push(client, op).json()["receipts"][0]
    assert answer["status"] == "accepted", answer
    assert answer["digest"] == intent_digest(op)


def test_bootstrap_cut_and_direct_writer_publication(authenticated, admin_engine):
    client = authenticated
    enrol(client)
    old = client.post("/api/v1/visions", json={"vision": "Synthetic before cut"})
    assert old.status_code == 201, old.text
    snapshot = client.post("/api/v1/sync/bootstrap", json={})
    assert snapshot.status_code == 200, snapshot.text
    cut = snapshot.json()
    new = client.post("/api/v1/visions", json={"vision": "Synthetic after cut"})
    assert new.status_code == 201, new.text
    page = client.get("/api/v1/sync/bootstrap/page", params={"page_token": cut["page_token"]})
    assert page.status_code == 200, page.text
    assert page.json()["next_page"] is None
    assert len(page.json()["items"]) == cut["count"] == 2
    assert intent_digest(page.json()["items"]) == cut["digest"]
    change = client.get("/api/v1/sync/pull", params={"applied_cursor": cut["cut_cursor"]})
    assert change.status_code == 200, change.text
    data = change.json()
    assert data["group"]["seq"] == 2
    assert intent_digest(data["items"]) == data["group"]["digest"]
    assert (
        client.get("/api/v1/sync/pull", params={"applied_cursor": data["completed_cursor"]}).json()[
            "group"
        ]
        is None
    )
    with Session(admin_engine) as db:
        assert db.scalar(select(OwnerState.committed_seq)) == 2


def test_predecessor_and_revision_conflict_preserve_terminal_receipt(authenticated):
    client = authenticated
    device = enrol(client)
    create = intent(device)
    accepted = push(client, create).json()["receipts"][0]
    edit = intent(
        device,
        "vision.edit",
        {"vision": "Synthetic edited"},
        create["entity_ref"]["local_ref"],
        None,
        create["operation_id"],
    )
    updated = push(client, edit).json()["receipts"][0]
    assert updated["status"] == "accepted", updated
    stale = intent(
        device,
        "vision.edit",
        {"vision": "Synthetic competing"},
        create["entity_ref"]["local_ref"],
        None,
        create["operation_id"],
    )
    answer = push(client, stale).json()["receipts"][0]
    assert answer["status"] == "conflict", answer
    assert push(client, create).json()["receipts"][0] == accepted
    assert push(client, stale).json()["receipts"][0] == answer
