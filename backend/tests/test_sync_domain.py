import copy
import uuid
from datetime import date, timedelta

import pytest
from app.domain_models import Cycle, Habit, Occurrence
from app.domain_service import NAMESPACE
from app.offline_contracts import intent_digest
from app.sync_models import OwnerState, Receipt, Submission
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from tests.test_execution import confirmed, expect, log_payload, revision, setup, totals
from tests.test_sync import enrol, intent, push

pytestmark = pytest.mark.postgres


def test_archived_habit_read_only_preserves_history_and_publication(api, admin_engine):
    cycle, _, habit = setup(api)
    cid, hid = cycle["id"], habit["id"]
    occurrences = confirmed(api, cid)
    expect(api.post(f"/api/v1/occurrences/{occurrences[0]['id']}/log", json=log_payload()), 201)
    expect(
        api.post(
            f"/api/v1/habits/{hid}/archive",
            json={"reason": "Synthetic archive"},
            headers=revision(),
        )
    )
    device = enrol(api)

    def preserved():
        paths = [
            f"/api/v1/cycles/{cid}/records/habits",
            f"/api/v1/cycles/{cid}/records/activities",
            f"/api/v1/cycles/{cid}/history/{hid}",
            f"/api/v1/weeks/{cid}/1",
        ]
        with Session(admin_engine) as db:
            watermark = db.scalar(select(OwnerState.committed_seq))
        return [expect(api.get(path)) for path in paths], totals(api, cid), watermark

    before = preserved()
    patch = {"title": "Synthetic forbidden correction", "note": "Synthetic changed note"}
    assert api.patch(f"/api/v1/habits/{hid}", json=patch, headers=revision(2)).status_code == 409
    assert preserved() == before
    raw = domain_intent(device, "habit", "habit.edit", hid, patch, context={"entity_id": hid})
    raw["base_revision"] = 2
    receipt = expect(push(api, raw))["receipts"][0]
    assert receipt["status"] == "conflict"
    assert receipt["result"]["code"] == "AUTHORITATIVE_DOMAIN_CONFLICT"
    assert expect(push(api, raw))["receipts"][0] == receipt
    assert preserved() == before


def domain_intent(device, kind, operation, identifier, command, context=None, dependencies=None):
    raw = intent(device)
    raw.update(
        entity_type=kind,
        entity_ref={"id": str(identifier)},
        operation_type=operation,
        depends_on=dependencies or [],
    )
    raw["payload"]["command"] = command
    raw["payload"]["context"] = {
        "entity_id": None,
        "cycle_id": None,
        "week": None,
        "day": None,
        "kind": None,
    } | (context or {})
    return raw


def definitions(api, count=1):
    cycle_id, goal_id = str(uuid.uuid4()), str(uuid.uuid4())
    definition = {
        "id": cycle_id,
        "title": "Synthetic sync cycle",
        "mission": "Synthetic mission",
        "identity": "builder",
        "color": "#E24A33",
        "start_date": "2028-03-24",
        "timezone": "Europe/London",
        "vision_id": None,
    }
    assert api.post("/api/v1/cycles", json=definition).status_code == 201
    goal = {
        "id": goal_id,
        "title": "Synthetic goal",
        "baseline": "0",
        "target": "100",
        "target_date": "2028-06-15",
    }
    assert api.post(f"/api/v1/cycles/{cycle_id}/goals", json=goal).status_code == 201
    habits = []
    for _ in range(count):
        habit = {
            "id": str(uuid.uuid4()),
            "title": "Synthetic daily",
            "goal_id": goal_id,
            "schedule": {
                "id": str(uuid.uuid4()),
                "effective_week": 1,
                "kind": "daily",
                "target_type": "count",
                "target": "2",
            },
        }
        response = api.post(f"/api/v1/cycles/{cycle_id}/habits", json=habit)
        assert response.status_code == 201, response.text
        habits.append(habit)
    return definition, goal, habits


def test_late_supplement_precedes_terminal_decision(api, admin_engine, clock):
    definition, goal, habits = definitions(api)
    device = enrol(api)
    cycle_id, habit = definition["id"], habits[0]
    week_id = str(uuid.uuid5(NAMESPACE, f"{cycle_id}:week:1"))
    proposed = []
    for offset in range(7):
        day = (date(2028, 3, 24) + timedelta(days=offset)).isoformat()
        key = f"{habit['id']}:1:1:day:{day}"
        proposed.append(
            {
                "id": str(uuid.uuid5(NAMESPACE, f"{cycle_id}:{key}")),
                "data": {
                    "cycle_id": cycle_id,
                    "week_id": week_id,
                    "habit_id": habit["id"],
                    "goal_id": goal["id"],
                    "schedule_id": habit["schedule"]["id"],
                    "key": key,
                    "title": habit["title"],
                    "scheduled_date": day,
                    "due_date": day,
                    "slot": 0,
                    "target_type": "count",
                    "target": "2",
                    "unit": "",
                },
            }
        )
    original = domain_intent(
        device,
        "week",
        "week.confirm",
        week_id,
        {
            "one_offs": [],
            "number": 1,
            "cycle_id": cycle_id,
            "proposal_encoding": "decimal-canonical-v1",
            "proposal_digest": intent_digest(proposed),
        },
        {"cycle_id": cycle_id, "week": 1},
    )
    clock(date(2028, 3, 25))
    waiting = push(api, original).json()["receipts"][0]
    assert waiting["status"] == "awaiting_declaration", waiting
    with Session(admin_engine) as db:
        assert (
            db.get(Receipt, (uuid.UUID(device["owner_id"]), uuid.UUID(original["operation_id"])))
            is None
        )
        assert db.scalar(select(func.count()).select_from(Occurrence)) == 0
    declaration = copy.deepcopy(original)
    declaration.update(
        operation_id=str(uuid.uuid4()),
        operation_type="late.declare",
        base_revision=None,
        base_from_operation=original["operation_id"],
        depends_on=[original["operation_id"]],
    )
    reason = "Synthetic plan prepared offline before reconnecting; client time is untrusted"
    declaration["payload"].update(
        command={
            "supplements_operation_id": original["operation_id"],
            "reason": reason,
            "original_intent_digest": intent_digest(original),
            "reconciliation_required": True,
        },
        late_offline_declaration=reason,
    )
    assert push(api, declaration).json()["receipts"][0]["status"] == "accepted"
    accepted = push(api, original).json()["receipts"][0]
    assert accepted["status"] == "accepted", accepted
    assert push(api, original).json()["receipts"][0] == accepted
    with Session(admin_engine) as db:
        assert db.scalar(select(func.count()).select_from(Occurrence)) == 7
        assert (
            db.get(
                Submission, (uuid.UUID(device["owner_id"]), uuid.UUID(original["operation_id"]))
            ).intent
            == original
        )


def test_large_copy_manifest_is_atomic_and_paged(api, admin_engine):
    definition, _, habits = definitions(api, 100)
    source = definition["id"]
    assert (
        api.post(
            f"/api/v1/cycles/{source}/archive",
            json={"reason": "Synthetic archived source"},
            headers={"If-Match": '"1"'},
        ).status_code
        == 200
    )
    device = enrol(api)
    copy_id, destination, new_goal = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    entries = [
        {
            "source": h["id"],
            "goal": new_goal,
            "habit": str(uuid.uuid4()),
            "schedule": str(uuid.uuid4()),
        }
        for h in habits
    ]
    parts = []
    for index in range(4):
        op = str(uuid.uuid5(NAMESPACE, f"{copy_id}:manifest:{index}"))
        part = domain_intent(
            device,
            "cycle",
            "cycle.copy.manifest",
            destination,
            {"copy_id": copy_id, "index": index, "entries": entries[index * 30 : (index + 1) * 30]},
            {"entity_id": source},
            parts[-1:],
        )
        part["operation_id"] = op
        accepted = push(api, part).json()["receipts"][0]
        assert accepted["status"] == "accepted", accepted
        assert push(api, part).json()["receipts"][0] == accepted
        parts.append(op)
    with Session(admin_engine) as db:
        assert db.get(Cycle, uuid.UUID(destination)) is None
    payload = definition | {
        "id": destination,
        "start_date": "2028-07-01",
        "source_cycle_id": source,
        "manifest_parts": parts,
        "manifest_digest": intent_digest(entries),
    }
    final = domain_intent(
        device, "cycle", "cycle.copy", destination, payload, {"entity_id": source}, parts[-1:]
    )
    final["operation_id"] = copy_id
    result = push(api, final).json()["receipts"][0]
    assert result["status"] == "accepted", result
    assert push(api, final).json()["receipts"][0] == result
    with Session(admin_engine) as db:
        assert (
            db.scalar(
                select(func.count())
                .select_from(Habit)
                .where(Habit.cycle_id == uuid.UUID(destination))
            )
            == 100
        )
    events, next_page, pages = [], None, 0
    while True:
        page = api.get(
            f"/api/v1/sync/receipts/{copy_id}/events",
            params={"continuation": next_page} if next_page else {},
        )
        assert page.status_code == 200, page.text
        page = page.json()
        assert page["start"] == len(events)
        events.extend(page["items"])
        pages += 1
        next_page = page["continuation"]
        if not next_page:
            break
    assert pages > 1 and intent_digest(events) == result["result"]["group"]["digest"]
    assert {e["id"] for e in events if e["kind"] == "habit"} == {e["habit"] for e in entries}


def test_reviewed_resolution_keeps_receipts_and_children(authenticated):
    client = authenticated
    device = enrol(client)
    create = intent(device)
    accepted = push(client, create).json()["receipts"][0]
    local_id = create["entity_ref"]["local_ref"]
    edit = intent(
        device,
        "vision.edit",
        {"vision": "Synthetic concurrent server value"},
        local_id,
        None,
        create["operation_id"],
    )
    assert push(client, edit).json()["receipts"][0]["status"] == "accepted"
    stale = intent(
        device,
        "vision.edit",
        {"vision": "Synthetic retained local value"},
        local_id,
        None,
        create["operation_id"],
    )
    conflicting = push(client, stale).json()["receipts"][0]
    child = intent(
        device,
        "vision.edit",
        {"vision": "Synthetic blocked child"},
        local_id,
        None,
        stale["operation_id"],
    )
    assert push(client, child).json()["receipts"][0]["status"] == "blocked"

    resolution = intent(
        device,
        "conflict.resolve",
        {
            "original_operation_id": stale["operation_id"],
            "conflict_id": conflicting["result"]["conflict_id"],
            "observed_revision": 2,
            "action": "keep_local",
            "reason": "Synthetic reviewed correction",
            "children": "preserve_blocked",
            "replacement": stale["payload"]["command"],
        },
        local_id,
        2,
    )
    resolved = push(client, resolution).json()["receipts"][0]
    assert resolved["status"] == "accepted", resolved
    assert resolved["result"]["primary"]["revision"] == 3
    assert push(client, stale).json()["receipts"][0] == conflicting
    assert push(client, create).json()["receipts"][0] == accepted
    assert push(client, child).json()["receipts"][0]["status"] == "blocked"


@pytest.mark.parametrize("fault", ["digest", "missing", "duplicate_identifier", "part_owner"])
def test_invalid_copy_parts_never_publish_partial_cycle(api, admin_engine, fault):
    definition, _, habits = definitions(api, 2)
    source = definition["id"]
    assert (
        api.post(
            f"/api/v1/cycles/{source}/archive",
            json={"reason": "Synthetic archive"},
            headers={"If-Match": '"1"'},
        ).status_code
        == 200
    )
    device = enrol(api)
    operation, destination, goal = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    entries = [
        {"source": h["id"], "goal": goal, "habit": str(uuid.uuid4()), "schedule": str(uuid.uuid4())}
        for h in habits
    ]
    if fault == "duplicate_identifier":
        entries[1]["habit"] = entries[0]["habit"]
    part = domain_intent(
        device,
        "cycle",
        "cycle.copy.manifest",
        destination,
        {"copy_id": operation, "index": 0, "entries": entries},
        {"entity_id": source},
    )
    part["operation_id"] = str(uuid.uuid5(NAMESPACE, f"{operation}:manifest:0"))
    assert push(api, part).json()["receipts"][0]["status"] == "accepted"
    changed = copy.deepcopy(part)
    changed["payload"]["command"]["entries"][0]["habit"] = str(uuid.uuid4())
    assert push(api, changed).status_code == 409
    final = domain_intent(
        device,
        "cycle",
        "cycle.copy",
        destination,
        definition
        | {
            "id": destination,
            "source_cycle_id": source,
            "manifest_parts": [part["operation_id"]],
            "manifest_digest": intent_digest(entries),
        },
        {"entity_id": source},
    )
    final["operation_id"] = operation
    if fault == "digest":
        final["payload"]["command"]["manifest_digest"] = "0" * 64
    if fault == "missing":
        final["payload"]["command"]["manifest_parts"] = [str(uuid.uuid4())]
    if fault == "part_owner":
        final["operation_id"] = str(uuid.uuid4())
    result = push(api, final).json()["receipts"][0]
    assert result["status"] in {"conflict", "rejected"}, result
    with Session(admin_engine) as db:
        assert db.get(Cycle, uuid.UUID(destination)) is None
        assert not list(db.scalars(select(Habit).where(Habit.cycle_id == uuid.UUID(destination))))
