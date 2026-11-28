"""Synthetic end-to-end domain scenarios against the disposable actual PostgreSQL."""

import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta

import pytest
from app import domain_service
from app.domain_models import Audit, Cycle, Goal
from app.models import User
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

pytestmark = pytest.mark.postgres
START = date(2028, 3, 24)


def identifier():
    return str(uuid.uuid4())


def expect(response, status=200):
    assert response.status_code == status, response.text
    return response.json() if response.content else None


def revision(value=1):
    return {"If-Match": f'"{value}"'}


@pytest.fixture
def clock(monkeypatch):
    state = [datetime(2028, 3, 24, 12, tzinfo=UTC)]
    monkeypatch.setattr(domain_service, "now", lambda: state[0])

    def move(day):
        state[0] = datetime.combine(day, datetime.min.time(), tzinfo=UTC) + timedelta(hours=12)

    return move


@pytest.fixture
def api(authenticated, settings, clock):
    settings.mutation_rate_limit = 300
    return authenticated


def cycle(api, **overrides):
    data = dict(
        id=identifier(),
        title="Synthetic cycle",
        mission="Synthetic mission",
        identity="explorer",
        color="#4CAF50",
        start_date=str(START),
        timezone="Europe/London",
    )
    return expect(api.post("/api/v1/cycles", json=data | overrides), 201)


def goal_payload(**overrides):
    return (
        dict(
            id=identifier(),
            title="Synthetic goal",
            baseline="0",
            target="12",
            target_date=str(START + timedelta(days=83)),
            unit="units",
        )
        | overrides
    )


def goal(api, cycle_id, **overrides):
    return expect(api.post(f"/api/v1/cycles/{cycle_id}/goals", json=goal_payload(**overrides)), 201)


def schedule_payload(**overrides):
    return (
        dict(id=identifier(), effective_week=1, kind="daily", target_type="binary", target="1")
        | overrides
    )


def habit(api, cid, gid, **schedule):
    return expect(
        api.post(
            f"/api/v1/cycles/{cid}/habits",
            json=dict(
                id=identifier(),
                goal_id=gid,
                title="Synthetic action",
                schedule=schedule_payload(**schedule),
            ),
        ),
        201,
    )


def setup(api, **schedule):
    c = cycle(api)
    g = goal(api, c["id"])
    h = habit(api, c["id"], g["id"], **schedule)
    return c, g, h


def confirmed(api, cid, week=1, **body):
    expect(api.post(f"/api/v1/weeks/{cid}/{week}/confirm", json=body))
    return expect(api.get(f"/api/v1/weeks/{cid}/{week}"))["occurrences"]


def log_payload(day=START, **overrides):
    return (
        dict(id=identifier(), local_date=str(day), value="1", reason="Synthetic backdated entry")
        | overrides
    )


def totals(api, cid, week=None):
    return expect(
        api.get("/api/v1/scores", params=dict(cycle_id=cid) | ({"week": week} if week else {}))
    )


def test_cycle_dates_vision_snapshot_and_lifecycle(api, clock):
    vision = expect(api.post("/api/v1/visions", json={"vision": "Synthetic original vision"}), 201)
    c = cycle(api, vision_id=vision["id"])
    assert c["end_date"] == str(START + timedelta(days=83))
    expect(
        api.patch(
            f"/api/v1/visions/{vision['id']}",
            json={"vision": "Synthetic changed vision"},
            headers=revision(),
        )
    )
    assert (
        expect(api.get(f"/api/v1/cycles/{c['id']}"))["vision_snapshot"]["vision"]
        == "Synthetic original vision"
    )
    assert api.post(f"/api/v1/cycles/{c['id']}/start", headers=revision()).status_code == 409
    goal(api, c["id"])
    expect(api.post(f"/api/v1/cycles/{c['id']}/start", headers=revision()))
    assert (
        api.patch(
            f"/api/v1/cycles/{c['id']}", headers=revision(2), json={"start_date": "2028-01-01"}
        ).status_code
        == 422
    )
    assert (
        api.post(
            f"/api/v1/cycles/{c['id']}/archive", json={"reason": "Synthetic"}, headers=revision(2)
        ).status_code
        == 409
    )
    clock(START + timedelta(days=84))
    expect(
        api.post(
            f"/api/v1/cycles/{c['id']}/end",
            json={"reason": "Completed 84 days"},
            headers=revision(2),
        )
    )
    assert expect(api.get("/api/v1/insights", params={"cycle_id": c["id"]}))["elapsed"] == dict(
        elapsed_days=84, day=None, week=None
    )


def test_concurrent_active_cycles_and_goal_limit(api, admin_engine):
    first, second = cycle(api), cycle(api)
    goal(api, first["id"])
    goal(api, second["id"])
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(
            pool.map(
                lambda c: api.post(f"/api/v1/cycles/{c['id']}/start", headers=revision()),
                [first, second],
            )
        )
    assert sorted(r.status_code for r in responses) == [200, 409]
    cid = first["id"]
    with ThreadPoolExecutor(max_workers=6) as pool:
        responses = list(
            pool.map(
                lambda _: api.post(f"/api/v1/cycles/{cid}/goals", json=goal_payload()), range(6)
            )
        )
    assert sorted(r.status_code for r in responses) == [201, 201, 201, 201, 409, 409]
    with Session(admin_engine) as db:
        assert (
            db.scalar(select(func.count()).select_from(Cycle).where(Cycle.status == "active")) == 1
        )
        owner_id = db.scalar(select(Cycle.owner_id).where(Cycle.id == uuid.UUID(cid)))
        db.add(
            Goal(
                id=uuid.uuid4(),
                owner_id=owner_id,
                cycle_id=uuid.UUID(cid),
                title="Sixth",
                baseline=0,
                target=1,
                target_date=START,
                active=True,
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()


def test_quota_identity_duplicate_and_correction(api, clock):
    c, _, _ = setup(api, kind="quota", quota=3, target_type="duration", target="30")
    cid = c["id"]
    occurrences = confirmed(api, cid)
    assert len(occurrences) == 3 and all(row["scheduled_date"] is None for row in occurrences)
    assert [row["id"] for row in confirmed(api, cid)] == [row["id"] for row in occurrences]
    payload = log_payload(value="15")
    endpoint = f"/api/v1/occurrences/{occurrences[0]['id']}/log"
    first = expect(api.post(endpoint, json=payload), 201)
    expect(api.post(endpoint, json=payload), 201)
    assert totals(api, cid)["completed"] == 0
    assert (
        api.post(f"/api/v1/occurrences/{occurrences[1]['id']}/log", json=payload).status_code == 409
    )
    assert api.post(endpoint, json=log_payload()).status_code == 409
    clock(START + timedelta(days=1))
    assert (
        api.patch(
            f"/api/v1/logs/{first['id']}",
            json=payload | {"value": "30", "reason": ""},
            headers=revision(),
        ).status_code
        == 422
    )
    expect(
        api.patch(f"/api/v1/logs/{first['id']}", json=payload | {"value": "30"}, headers=revision())
    )
    assert totals(api, cid)["completed"] == 1 and totals(api, cid)["total"] == 3
    assert (
        api.patch(f"/api/v1/logs/{first['id']}", json=payload, headers=revision()).status_code
        == 409
    )
    history = expect(api.get(f"/api/v1/cycles/{cid}/history/{first['id']}"))
    assert [row["revision"] for row in history] == [1, 2]
    assert all(row["reason"] for row in history)


def test_schedule_revisions_locked_denominator_and_week_addition(api, clock, admin_engine):
    c, g, h = setup(api)
    cid = c["id"]
    original = confirmed(api, cid)
    assert len(original) == 7
    new = expect(
        api.post(
            f"/api/v1/habits/{h['id']}/schedules",
            json=schedule_payload(effective_week=2, kind="quota", quota=2),
            headers=revision(),
        ),
        201,
    )
    assert new["habit_revision"] == 2
    assert (
        api.post(
            f"/api/v1/habits/{h['id']}/schedules",
            json=schedule_payload(effective_week=1),
            headers=revision(2),
        ).status_code
        == 409
    )
    assert len(confirmed(api, cid, 2)) == 2
    assert (
        api.post(
            f"/api/v1/habits/{h['id']}/schedules",
            json=schedule_payload(effective_week=2),
            headers=revision(2),
        ).status_code
        == 409
    )
    item = dict(
        id=identifier(),
        goal_id=g["id"],
        title="Synthetic one-off",
        scheduled_date=str(START + timedelta(days=1)),
        target_type="binary",
        target="1",
    )
    expect(
        api.post(
            f"/api/v1/weeks/{cid}/1/revise",
            json={"reason": "Synthetic addition", "one_offs": [item]},
            headers=revision(),
        )
    )
    assert totals(api, cid, 1)["total"] == 8
    clock(START + timedelta(days=10))
    assert totals(api, cid, 1)["total"] == 8
    today = expect(api.get("/api/v1/today", params={"cycle_id": cid, "day": str(START)}))
    assert today["scheduled"][0]["status"] == "missed"
    with admin_engine.begin() as db:
        with pytest.raises(IntegrityError):
            db.execute(text("DELETE FROM occurrences WHERE id = :id"), {"id": original[0]["id"]})


@pytest.mark.parametrize(
    "kind,data",
    [
        ("morning", {"mood": 3, "sleep_quality": 4, "energy": 5}),
        ("evening", {"went_well": "Synthetic", "productivity": 2}),
        ("note", {"note": "Synthetic note"}),
    ],
)
def test_journals_unique_editable_audited_and_never_scored(api, kind, data):
    c, _, _ = setup(api)
    path = f"/api/v1/daily-notes/{START}" if kind == "note" else f"/api/v1/check-ins/{START}/{kind}"
    payload = dict(cycle_id=c["id"], data=data)
    row = expect(api.put(path, json=payload, headers=revision(0)))
    assert api.put(path, json=payload, headers=revision(0)).status_code == 409
    assert api.put(path, json=payload, headers=revision(1)).status_code == 422
    changed = expect(
        api.put(path, json=payload | {"reason": "Synthetic correction"}, headers=revision(1))
    )
    assert changed["id"] == row["id"] and changed["revision"] == 2
    assert totals(api, c["id"])["state"] == "not_scored"
    assert len(expect(api.get(f"/api/v1/cycles/{c['id']}/history/{row['id']}"))) == 2


def test_put_csrf_and_period_schemas(api):
    c = cycle(api)
    payload = dict(cycle_id=c["id"], data={"energy": 3})
    path = f"/api/v1/check-ins/{START}/morning"
    assert (
        api.put(path, json=payload, headers=revision(0) | {"X-CSRF-Token": "incorrect"}).status_code
        == 403
    )
    assert (
        api.put(
            path, json=payload | {"data": {"went_well": "wrong period"}}, headers=revision(0)
        ).status_code
        == 422
    )
    assert (
        api.put(path, json=payload | {"data": {"energy": 6}}, headers=revision(0)).status_code
        == 422
    )
    expect(api.put(path, json=payload, headers=revision(0)))
    expect(api.put(f"/api/v1/check-ins/{START}/evening", json=payload, headers=revision(0)))


def test_archive_copy_preserves_original_and_has_no_completions(api, clock):
    c, _, h = setup(api, kind="quota", quota=1)
    cid = c["id"]
    occurrences = confirmed(api, cid)
    expect(api.post(f"/api/v1/cycles/{cid}/start", headers=revision()))
    expect(api.post(f"/api/v1/occurrences/{occurrences[0]['id']}/log", json=log_payload()), 201)
    expect(
        api.post(
            f"/api/v1/cycles/{cid}/end", json={"reason": "Explicit early end"}, headers=revision(2)
        )
    )
    expect(
        api.put(
            f"/api/v1/retrospectives/{cid}",
            json={"data": {"lessons": "Synthetic lessons", "reset_week": True}},
            headers=revision(0),
        )
    )
    expect(
        api.post(
            f"/api/v1/cycles/{cid}/archive",
            json={"reason": "Preserve completed review"},
            headers=revision(3),
        )
    )
    assert totals(api, cid)["percent"] == 100
    assert api.post(f"/api/v1/cycles/{cid}/goals", json=goal_payload()).status_code == 409
    assert (
        api.post(f"/api/v1/occurrences/{occurrences[0]['id']}/log", json=log_payload()).status_code
        == 409
    )
    new = dict(
        id=identifier(),
        title="Copied draft",
        mission="New mission",
        start_date="2028-07-01",
        identity="scholar",
        color="#FFF975",
        timezone="Europe/London",
        habit_ids=[h["id"]],
    )
    copied = expect(api.post(f"/api/v1/cycles/{cid}/copy", json=new), 201)
    assert copied["status"] == "draft"
    assert len(expect(api.get(f"/api/v1/cycles/{copied['id']}/records/habits"))) == 1
    assert expect(api.get(f"/api/v1/cycles/{copied['id']}/records/activities")) == []
    assert totals(api, copied["id"])["state"] == "not_scored"
    assert expect(api.get("/api/v1/archive"))[0]["id"] == cid


def test_transaction_rollback(api, admin_engine):
    c = cycle(api)
    with admin_engine.begin() as db:
        db.execute(
            text(
                "ALTER TABLE domain_audit ADD CONSTRAINT test_reject_goal "
                "CHECK (entity_type <> 'goals')"
            )
        )
    try:
        assert api.post(f"/api/v1/cycles/{c['id']}/goals", json=goal_payload()).status_code == 409
        with Session(admin_engine) as db:
            assert db.scalar(select(func.count()).select_from(Goal)) == 0
            assert (
                db.scalar(
                    select(func.count()).select_from(Audit).where(Audit.entity_type == "goals")
                )
                == 0
            )
    finally:
        with admin_engine.begin() as db:
            db.execute(text("ALTER TABLE domain_audit DROP CONSTRAINT test_reject_goal"))


def test_owner_isolation_and_composite_foreign_keys(api, admin_engine):
    c, g, h = setup(api)
    other_id, other_cycle_id = uuid.uuid4(), uuid.uuid4()
    with Session(admin_engine) as db:
        db.add(User(id=other_id, issuer="https://accounts.google.com", subject="synthetic-other"))
        db.flush()
        db.add(
            Cycle(
                id=other_cycle_id,
                owner_id=other_id,
                title="Synthetic foreign",
                mission="Private",
                identity="zen",
                color="#4CAF50",
                timezone="UTC",
                start_date=START,
                end_date=START + timedelta(days=83),
            )
        )
        db.commit()
    for path in [
        f"cycles/{other_cycle_id}",
        f"weeks/{other_cycle_id}/1",
        f"cycles/{other_cycle_id}/records/goals",
        f"scores?cycle_id={other_cycle_id}",
        f"insights?cycle_id={other_cycle_id}",
    ]:
        assert api.get(f"/api/v1/{path}").status_code == 404
    assert (
        api.post(f"/api/v1/cycles/{other_cycle_id}/goals", json=goal_payload()).status_code == 404
    )
    with Session(admin_engine) as db:
        db.add(
            Goal(
                id=uuid.uuid4(),
                owner_id=other_id,
                cycle_id=uuid.UUID(c["id"]),
                title="Wrong owner",
                baseline=0,
                target=1,
                target_date=START,
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()


def test_all_domain_routes_require_authentication(client):
    # Route coverage grows with the router; valid-looking path values avoid false 404s.
    from fastapi.routing import APIRoute

    for route in client.app.routes:
        if not isinstance(route, APIRoute) or route.endpoint.__module__ != "app.domain_api":
            continue
        path = route.path
        for key in route.param_convertors:
            value = {"number": "1", "day": str(START), "kind": "goals"}.get(key, identifier())
            path = path.replace("{" + key + "}", value)
        method = sorted(route.methods)[0]
        response = client.request(method, path, json={} if method != "GET" else None)
        assert response.status_code == 401, (method, path, response.text)


def test_concurrent_corrections_one_wins(api):
    c, _, _ = setup(api, kind="quota", quota=1)
    occurrence = confirmed(api, c["id"])[0]
    payload = log_payload()
    row = expect(api.post(f"/api/v1/occurrences/{occurrence['id']}/log", json=payload), 201)
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(
            pool.map(
                lambda _: api.patch(
                    f"/api/v1/logs/{row['id']}", json=payload | {"value": "0"}, headers=revision()
                ),
                range(2),
            )
        )
    assert sorted(r.status_code for r in responses) == [200, 409]


def test_full_twelve_week_synthetic_cycle(api, clock):
    c, g, h = setup(api, kind="quota", quota=2)
    cid = c["id"]
    expect(api.post(f"/api/v1/cycles/{cid}/start", headers=revision()))
    completed = denominator = 0
    habit_rev = 1
    for number in range(1, 13):
        start = START + timedelta(days=(number - 1) * 7)
        # Prepare before next week starts; version 4 pauses, version 5 resumes with a new target.
        if number in {4, 5, 9}:
            clock(start - timedelta(days=1))
            response = expect(
                api.post(
                    f"/api/v1/habits/{h['id']}/schedules",
                    headers=revision(habit_rev),
                    json=schedule_payload(
                        effective_week=number,
                        kind="quota",
                        quota=3,
                        enabled=number != 4,
                        target_type="count",
                        target="2",
                    ),
                ),
                201,
            )
            habit_rev = response["habit_revision"]
        clock(start)
        rows = confirmed(api, cid, number)
        denominator += len(rows)
        for index, row in enumerate(rows):
            if number in {2, 7}:
                continue  # Whole missed weeks retain their committed denominator.
            value = row["target"] if index == 0 or number in {1, 12} else "0"
            status = "skipped" if number == 6 and index == 1 else "recorded"
            if status == "skipped":
                value = "0"
            payload = log_payload(start, value=value, status=status)
            endpoint = f"/api/v1/occurrences/{row['id']}/log"
            expect(api.post(endpoint, json=payload), 201)
            expect(api.post(endpoint, json=payload), 201)
            completed += int(value == row["target"] and status == "recorded")
        expect(
            api.post(f"/api/v1/cycles/{cid}/activities", json=log_payload(start, habit_id=h["id"])),
            201,
        )
        expect(
            api.put(
                f"/api/v1/check-ins/{start}/morning",
                json={"cycle_id": cid, "data": {"energy": 3}},
                headers=revision(0),
            )
        )
        clock(start + timedelta(days=6))
        expect(
            api.put(
                f"/api/v1/reviews/{cid}/{number}",
                json={"data": {"wins": "Synthetic review", "lessons": "Keep learning"}},
                headers=revision(0),
            )
        )
        assert totals(api, cid)["completed"] == completed
        assert totals(api, cid)["total"] == denominator
        if number == 4:
            assert totals(api, cid, 4)["state"] == "not_scored"
    clock(START + timedelta(days=83))
    expect(
        api.post(
            f"/api/v1/goals/{g['id']}/outcomes",
            json={"id": identifier(), "local_date": str(START + timedelta(days=83)), "value": "12"},
        ),
        201,
    )
    final = totals(api, cid)
    assert final["percent"] == 100 * completed / denominator
    clock(START + timedelta(days=84))
    expect(
        api.post(
            f"/api/v1/cycles/{cid}/end",
            json={"reason": "Twelve weeks complete"},
            headers=revision(2),
        )
    )
    expect(
        api.put(
            f"/api/v1/retrospectives/{cid}",
            json={"data": {"lessons": "Synthetic retrospective", "reset_week": True}},
            headers=revision(0),
        )
    )
    before = expect(api.get("/api/v1/insights", params={"cycle_id": cid}))
    assert len(before["weeks"]) == 12 and before["outcomes"][0]["progress_percent"] == 100
    expect(
        api.post(
            f"/api/v1/cycles/{cid}/archive",
            json={"reason": "Synthetic archive"},
            headers=revision(3),
        )
    )
    after = totals(api, cid)
    assert (after["completed"], after["total"], after["percent"]) == (
        completed,
        denominator,
        final["percent"],
    )
    journals = expect(api.get(f"/api/v1/cycles/{cid}/records/journals", params={"limit": 100}))
    assert len([row for row in journals if row["kind"] == "review"]) == 12
    assert len([row for row in journals if row["kind"] == "retrospective"]) == 1
