"""Regression coverage for gaps identified during the checkpoint review."""

import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from app.domain_models import Activity, Cycle, Goal, Journal, Schedule
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from tests.test_execution import (
    START,
    confirmed,
    cycle,
    expect,
    goal,
    habit,
    identifier,
    log_payload,
    revision,
    schedule_payload,
    setup,
    totals,
)

pytestmark = pytest.mark.postgres


def test_date_range_archive_and_precise_preview(api, clock):
    c, g, h = setup(
        api,
        target_type="quantity",
        target="999999999999.999999",
        start_date=str(START + timedelta(days=1)),
        end_date=str(START + timedelta(days=2)),
    )
    cid = c["id"]
    preview = expect(api.get(f"/api/v1/weeks/{cid}/1"))["occurrences"]
    assert len(preview) == 2
    assert preview[0]["target"] == "999999999999.999999"
    rows = confirmed(api, cid)
    assert [r["id"] for r in rows] == [r["id"] for r in preview]
    expect(
        api.post(
            f"/api/v1/habits/{h['id']}/archive",
            json={"reason": "Synthetic archive"},
            headers=revision(),
        )
    )
    assert totals(api, cid)["total"] == 2
    assert expect(api.get(f"/api/v1/weeks/{cid}/2"))["occurrences"] == []
    assert (
        api.post(
            f"/api/v1/habits/{h['id']}/schedules",
            json=schedule_payload(effective_week=2),
            headers=revision(2),
        ).status_code
        == 409
    )
    clock(START + timedelta(days=1))
    expect(
        api.post(
            f"/api/v1/occurrences/{rows[0]['id']}/log",
            json=log_payload(START + timedelta(days=1), value="999999999999.999999"),
        ),
        201,
    )
    assert totals(api, cid)["completed"] == 1


def test_partial_week_quota_range_not_prorated(api, clock):
    c, _, _ = setup(
        api,
        kind="quota",
        quota=3,
        start_date=str(START + timedelta(days=2)),
        end_date=str(START + timedelta(days=3)),
    )
    rows = confirmed(api, c["id"])
    assert len(rows) == 3
    assert all(r["due_date"] == str(START + timedelta(days=3)) for r in rows)
    path = f"/api/v1/occurrences/{rows[0]['id']}/log"
    assert api.post(path, json=log_payload()).status_code == 422
    clock(START + timedelta(days=2))
    expect(api.post(path, json=log_payload(START + timedelta(days=2))), 201)


def test_identical_activity_retry_after_midnight_and_new_journal_reads(api, clock):
    c, _, _ = setup(api)
    row = confirmed(api, c["id"])[0]
    payload = log_payload(reason="")
    path = f"/api/v1/occurrences/{row['id']}/log"
    first = expect(api.post(path, json=payload), 201)
    clock(START + timedelta(days=1))
    assert expect(api.post(path, json=payload), 201)["id"] == first["id"]
    assert totals(api, c["id"])["completed"] == 1
    for suffix, data in [
        (f"check-ins/{START}/morning", {"energy": 4}),
        (f"check-ins/{START}/evening", {"reflection": "Synthetic"}),
        (f"daily-notes/{START}", {"note": "Synthetic"}),
    ]:
        body = dict(cycle_id=c["id"], data=data, reason="Synthetic late entry")
        saved = expect(api.put(f"/api/v1/{suffix}", json=body, headers=revision(0)))
        response = api.get(f"/api/v1/{suffix}")
        assert expect(response)["id"] == saved["id"]
        assert response.headers["ETag"] == '"1"'


def test_database_goal_cap_under_concurrent_direct_inserts(api, admin_engine):
    c = cycle(api)
    for _ in range(4):
        goal(api, c["id"])
    with Session(admin_engine) as db:
        owner_id = db.get(Cycle, uuid.UUID(c["id"])).owner_id

    def insert(_):
        with Session(admin_engine) as db:
            db.add(
                Goal(
                    owner_id=owner_id,
                    cycle_id=uuid.UUID(c["id"]),
                    title="Synthetic race",
                    target_date=START,
                    baseline=0,
                    target=1,
                )
            )
            try:
                db.commit()
                return "accepted"
            except IntegrityError:
                db.rollback()
                return "rejected"

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(insert, range(2))) == ["accepted", "rejected"]


def test_database_rejects_invalid_journal_shape_and_duplicate_period(api, admin_engine):
    c = cycle(api)
    with Session(admin_engine) as db:
        owner_id = db.get(Cycle, uuid.UUID(c["id"])).owner_id
        for kind, day, week in [
            ("review", None, None),
            ("review", None, 13),
            ("morning", None, None),
        ]:
            db.add(
                Journal(
                    owner_id=owner_id,
                    cycle_id=uuid.UUID(c["id"]),
                    kind=kind,
                    key=identifier(),
                    local_date=day,
                    week=week,
                    data={},
                )
            )
            with pytest.raises(IntegrityError):
                db.commit()
            db.rollback()
        db.add(
            Journal(
                owner_id=owner_id,
                cycle_id=uuid.UUID(c["id"]),
                kind="morning",
                key="synthetic:first",
                local_date=START,
                data={},
            )
        )
        db.commit()
        db.add(
            Journal(
                owner_id=owner_id,
                cycle_id=uuid.UUID(c["id"]),
                kind="morning",
                key="synthetic:second",
                local_date=START,
                data={},
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()


def test_database_rejects_allocation_and_history_changes(api, admin_engine):
    c, _, h = setup(api, kind="quota", quota=2)
    rows = confirmed(api, c["id"])
    payload = log_payload()
    log = expect(api.post(f"/api/v1/occurrences/{rows[0]['id']}/log", json=payload), 201)
    with Session(admin_engine) as db:
        owner_id = db.get(Cycle, uuid.UUID(c["id"])).owner_id
        db.add(
            Activity(
                owner_id=owner_id,
                cycle_id=uuid.UUID(c["id"]),
                occurrence_id=uuid.UUID(rows[1]["id"]),
                habit_id=uuid.UUID(h["id"]),
                local_date=START + timedelta(days=7),
                value=1,
                status="recorded",
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        updates = [
            (
                "UPDATE activities SET occurrence_id=:value, revision=2 WHERE id=:id",
                rows[1]["id"],
                log["id"],
            ),
            ("UPDATE weekly_plans SET number=2, revision=2 WHERE id=:id", None, rows[0]["week_id"]),
            ("UPDATE cycles SET status='review', revision=2 WHERE id=:id", None, c["id"]),
        ]
        for sql, value, row_id in updates:
            with pytest.raises(IntegrityError):
                db.execute(text(sql), {"id": row_id, "value": value})
                db.commit()
            db.rollback()
        schedule_id = db.scalar(select(Schedule.id).where(Schedule.habit_id == uuid.UUID(h["id"])))
        with pytest.raises(IntegrityError):
            db.execute(text("UPDATE schedules SET quota=1 WHERE id=:id"), {"id": schedule_id})
            db.commit()


def test_invalid_inputs_and_confirmation_atomicity(api):
    c = cycle(api)
    cid = c["id"]
    g = goal(api, cid)
    for values in [
        dict(kind="weekdays", weekdays=[1, 1]),
        dict(kind="weekdays", weekdays=[]),
        dict(target_type="count", target="1.5"),
        dict(target_type="quantity", target="NaN"),
        dict(target="0"),
        dict(effective_week=13),
        dict(start_date="2029-01-01"),
    ]:
        response = api.post(
            f"/api/v1/cycles/{cid}/habits",
            json=dict(
                id=identifier(),
                title="Synthetic invalid",
                goal_id=g["id"],
                schedule=schedule_payload(**values),
            ),
        )
        assert response.status_code == 422, response.text
    assert expect(api.get(f"/api/v1/cycles/{cid}/records/habits")) == []
    habit(api, cid, g["id"])
    oneoff = dict(
        id=identifier(),
        goal_id=g["id"],
        title="Synthetic",
        scheduled_date=str(START + timedelta(days=8)),
        target_type="binary",
        target="1",
    )
    assert (
        api.post(f"/api/v1/weeks/{cid}/1/confirm", json={"one_offs": [oneoff]}).status_code == 422
    )
    assert expect(api.get(f"/api/v1/weeks/{cid}/1"))["plan"] is None
    assert totals(api, cid)["total"] == 0
    assert api.get(f"/api/v1/weeks/{cid}/13").status_code == 422


def test_outcome_corrections_and_energy_association(api, clock):
    c, g, _ = setup(api)
    cid = c["id"]
    rows = confirmed(api, cid)
    payload = dict(id=identifier(), local_date=str(START), value="6", reason="Synthetic")
    outcome = expect(api.post(f"/api/v1/goals/{g['id']}/outcomes", json=payload), 201)
    for offset, row in enumerate(rows):
        day = START + timedelta(days=offset)
        clock(day)
        expect(api.post(f"/api/v1/occurrences/{row['id']}/log", json=log_payload(day)), 201)
        expect(
            api.put(
                f"/api/v1/check-ins/{day}/morning",
                json={"cycle_id": cid, "data": {"energy": 3}},
                headers=revision(0),
            )
        )
        insights = expect(api.get("/api/v1/insights", params={"cycle_id": cid}))
        assert insights["energy_association"]["paired_days"] == offset + 1
        if offset < 6:
            assert insights["energy_association"]["energy_groups"] == []
    assert insights["energy_association"]["energy_groups"] == [
        dict(energy=3, days=7, mean_daily_execution=100)
    ]
    before = totals(api, cid)
    expect(
        api.patch(
            f"/api/v1/outcomes/{outcome['id']}", json=payload | {"value": "12"}, headers=revision()
        )
    )
    assert totals(api, cid) == before
    assert len(expect(api.get(f"/api/v1/cycles/{cid}/history/{outcome['id']}"))) == 2
    insights = expect(api.get("/api/v1/insights", params={"cycle_id": cid}))
    assert insights["outcomes"][0]["progress_percent"] == 100
    assert insights["habits"][0]["longest_scheduled_streak"] == 7
