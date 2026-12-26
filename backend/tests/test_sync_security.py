import copy
import uuid
from datetime import timedelta

import pytest
from app.models import AuthSession, Vision
from app.offline_contracts import intent_digest
from app.security import now
from app.sync_models import ChangeEvent, ChangeGroup, OwnerState, Receipt, Submission
from fastapi import HTTPException
from sqlalchemy import func, select, text, update
from sqlalchemy.orm import Session

from tests.test_sync import enrol, intent, push

pytestmark = pytest.mark.postgres


def test_restore_requires_explicit_adoption_and_replays_original(authenticated, login, monkeypatch):
    client = authenticated
    source = enrol(client)
    operation = intent(source)
    accepted = push(client, operation).json()["receipts"][0]
    signed = login()
    client.headers["X-CSRF-Token"] = signed.json()["csrf_token"]
    receiving = enrol(client)
    assert receiving["device_id"] != source["device_id"]
    assert push(client, operation).status_code == 403
    assert (
        client.post(
            "/api/v1/sync/receipts/query", json={"operation_ids": [operation["operation_id"]]}
        ).status_code
        == 403
    )
    adoption = {
        "operations": [
            {
                "operation_id": operation["operation_id"],
                "intent_sha256": intent_digest(operation),
                "provenance": "restored",
                "source_device_id": source["device_id"],
            }
        ],
        "reason": "Explicit synthetic recovery on a new device",
    }
    with monkeypatch.context() as later:
        later.setattr("app.sync_api.now", lambda: now() + timedelta(minutes=6))
        assert client.post("/api/v1/sync/adoptions", json=adoption).status_code == 401
    query = {"operation_ids": [operation["operation_id"]]}
    assert client.post("/api/v1/sync/receipts/query", json=query).status_code == 403
    assert client.post("/api/v1/sync/adoptions", json=adoption).status_code == 200
    assert client.post("/api/v1/sync/receipts/query", json=query).json()["receipts"] == [accepted]
    assert push(client, operation).json()["receipts"][0] == accepted
    assert (
        client.post(f"/api/v1/sync/devices/{source['device_id']}/revoke", json={}).status_code
        == 200
    )
    assert push(client, operation).json()["receipts"][0] == accepted


def test_previously_bound_unbound_intent_cannot_claim_fresh_enrolment(authenticated, login):
    client = authenticated
    first = enrol(client)
    operation = intent(first)
    operation.update(origin_device_id=None, enrolment_state="unbound")
    entry = {
        "operation_id": operation["operation_id"],
        "intent_sha256": intent_digest(operation),
        "provenance": "unbound",
        "source_device_id": None,
    }
    assert (
        client.post(
            "/api/v1/sync/adoptions",
            json={"operations": [entry], "reason": "Synthetic first association"},
        ).status_code
        == 200
    )
    accepted = push(client, operation).json()["receipts"][0]
    client.headers["X-CSRF-Token"] = login().json()["csrf_token"]
    enrol(client)
    assert (
        client.post(
            "/api/v1/sync/adoptions",
            json={"operations": [entry], "reason": "Synthetic incorrect provenance"},
        ).status_code
        == 409
    )
    entry.update(provenance="restored", source_device_id=first["device_id"])
    assert (
        client.post(
            "/api/v1/sync/adoptions",
            json={"operations": [entry], "reason": "Explicit restored transport provenance"},
        ).status_code
        == 200
    )
    assert push(client, operation).json()["receipts"][0] == accepted


def test_recent_auth_and_expired_session(authenticated, admin_engine):
    client = authenticated
    with admin_engine.begin() as db:
        db.execute(update(AuthSession).values(created_at=now() - timedelta(minutes=6)))
    assert client.post("/api/v1/sync/devices", json={}).status_code == 401
    with admin_engine.begin() as db:
        db.execute(update(AuthSession).values(created_at=now()))
    enrol(client)
    with admin_engine.begin() as db:
        db.execute(update(AuthSession).values(expires_at=now() - timedelta(seconds=1)))
    assert client.get("/api/v1/sync/status").status_code == 401


def test_batch_rate_accounting_precedes_any_domain_commit(authenticated, settings, admin_engine):
    device = enrol(authenticated)
    with admin_engine.begin() as db:
        db.execute(text("TRUNCATE rate_limits"))
    settings.mutation_rate_limit = 1
    result = push(authenticated, intent(device), intent(device))
    assert result.status_code == 429 and result.headers["Retry-After"] == "60"
    with Session(admin_engine) as db:
        for model in [Vision, Submission, Receipt, ChangeGroup, ChangeEvent]:
            assert db.scalar(select(func.count()).select_from(model)) == 0
        assert db.scalar(select(OwnerState.committed_seq)) == 0


@pytest.mark.parametrize("failure", ["after_domain", "after_publication", "after_receipt"])
def test_failure_rolls_back_domain_audit_receipt_and_watermark(
    authenticated, admin_engine, monkeypatch, failure
):
    from app import sync_operations

    device = enrol(authenticated)
    operation = intent(device)
    name = {"after_domain": "dispatch", "after_publication": "publish", "after_receipt": "receipt"}[
        failure
    ]
    original = getattr(sync_operations, name)

    def interrupted(*args, **kwargs):
        original(*args, **kwargs)
        raise HTTPException(503, "Synthetic interrupted transaction")

    monkeypatch.setattr(sync_operations, name, interrupted)
    assert push(authenticated, operation).status_code == 503
    with Session(admin_engine) as db:
        for model in [Vision, Submission, Receipt, ChangeGroup, ChangeEvent]:
            assert db.scalar(select(func.count()).select_from(model)) == 0
        assert db.scalar(select(OwnerState.committed_seq)) == 0
    monkeypatch.setattr(sync_operations, name, original)
    assert push(authenticated, operation).json()["receipts"][0]["status"] == "accepted"


@pytest.mark.parametrize(
    "change",
    [
        "version",
        "schema",
        "unknown",
        "dependencies",
        "oversize",
        "routing",
        "reference_null",
        "empty_date",
        "blank_declaration",
        "boolean_version",
        "numeric_trust",
    ],
)
def test_wire_bounds_and_identity_routing(authenticated, change):
    device = enrol(authenticated)
    operation = intent(device)
    if change == "version":
        operation["protocol_version"] = 2
    if change == "schema":
        operation["record_schema_version"] = 2
    if change == "unknown":
        operation["unapproved"] = True
    if change == "dependencies":
        operation["depends_on"] = [str(uuid.uuid4()) for _ in range(21)]
    if change == "oversize":
        operation["payload"]["command"]["vision"] = "x" * 17000
    if change == "routing":
        operation["payload"]["context"]["entity_id"] = str(uuid.uuid4())
    if change == "reference_null":
        operation["entity_ref"]["id"] = None
    if change == "empty_date":
        operation["payload"]["context"]["day"] = ""
    if change == "blank_declaration":
        operation["payload"]["late_offline_declaration"] = "   "
    if change == "boolean_version":
        operation["protocol_version"] = True
    if change == "numeric_trust":
        operation["payload"]["client_time_trusted"] = 0
    response = push(authenticated, operation)
    if change == "routing":
        assert response.json()["receipts"][0]["status"] == "rejected"
    else:
        assert response.status_code == (413 if change == "oversize" else 422)


def test_long_history_and_unrelated_branch_do_not_inherit_conflict(authenticated, settings):
    settings.mutation_rate_limit = 300
    settings.sync_device_rate_limit = 300
    settings.sync_owner_rate_limit = 600
    client, device = authenticated, enrol(authenticated)
    create = intent(device)
    assert push(client, create).json()["receipts"][0]["status"] == "accepted"
    predecessor = create["operation_id"]
    for number in range(205):
        edit = intent(
            device,
            "vision.edit",
            {"vision": f"Synthetic chain {number}"},
            create["entity_ref"]["local_ref"],
            None,
            predecessor,
        )
        response = push(client, edit).json()["receipts"][0]
        assert response["status"] == "accepted", response
        predecessor = edit["operation_id"]
    stale = intent(
        device,
        "vision.edit",
        {"vision": "Synthetic stale branch"},
        create["entity_ref"]["local_ref"],
        1,
    )
    assert push(client, stale).json()["receipts"][0]["status"] == "conflict"
    assert push(client, intent(device)).json()["receipts"][0]["status"] == "accepted"


def test_dependency_cycle_and_legacy_supersession(authenticated):
    client, device = authenticated, enrol(authenticated)
    a, b = intent(device), intent(device)
    a["depends_on"] = [b["operation_id"]]
    b["depends_on"] = [a["operation_id"]]
    assert push(client, a).json()["receipts"][0]["status"] == "blocked"
    assert push(client, b).json()["receipts"][0]["status"] == "rejected"
    replacement = copy.deepcopy(a)
    replacement.update(
        operation_id=str(uuid.uuid4()), operation_type="operation.supersede", depends_on=[]
    )
    replacement["payload"]["command"] = {
        "original_operation_id": a["operation_id"],
        "conflict_id": None,
        "observed_revision": 0,
        "action": "keep_local",
        "reason": "Explicitly reviewed removal of an unrelated legacy edge",
        "children": "preserve_blocked",
        "replacement": a["payload"]["command"],
    }
    outcome = push(client, replacement).json()["receipts"][0]
    assert outcome["status"] == "accepted", outcome
    assert push(client, a).json()["receipts"][0]["result"]["code"] == "EXPLICITLY_SUPERSEDED"
