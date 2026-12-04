"""Transactional execution services. Callers hold the cycle lock for every mutation."""

import uuid
from datetime import date, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app import calculations as calc
from app.domain_models import (
    Activity,
    Audit,
    Cycle,
    Goal,
    Habit,
    Journal,
    Occurrence,
    Outcome,
    Schedule,
    Week,
)
from app.models import Vision
from app.security import now

NAMESPACE = uuid.UUID("103a989a-5338-4c7d-8499-09e1ecdd762f")


def fail(message, code=409):
    raise HTTPException(code, message)


def encoded(row):
    return jsonable_encoder(
        {c.name: getattr(row, c.name) for c in row.__table__.columns if c.name != "owner_id"},
        custom_encoder={Decimal: str},
    )


def owned(db, model, identifier, owner_id, lock=False):
    query = select(model).where(model.id == identifier, model.owner_id == owner_id)
    if lock:
        query = query.with_for_update()
    record = db.scalar(query)
    if record is None:
        fail("Record not found", 404)
    return record


def cycle_for(db, identifier, owner_id, write=False):
    cycle = owned(db, Cycle, identifier, owner_id, lock=write)
    if write and cycle.status == "archived":
        fail("Archived cycles are read-only")
    return cycle


def match(request, record):
    value = request.headers.get("if-match")
    if value is None:
        fail("If-Match revision is required", 428)
    expected = 0 if record is None else record.revision
    if value != f'"{expected}"':
        fail("Record changed; reload before editing")


def today(cycle):
    return now().astimezone(ZoneInfo(cycle.timezone)).date()


def within(cycle, day):
    if not cycle.start_date <= day <= cycle.end_date:
        fail("Date must be within the 84-day cycle", 422)


def historical(cycle, day, reason):
    if day > today(cycle):
        fail("Cannot record future activity", 422)
    if day < today(cycle) and not reason:
        fail("Backdated records and corrections require a reason", 422)


def snapshot(db, row, cycle_id, reason="Created"):
    db.flush()
    db.add(
        Audit(
            owner_id=row.owner_id,
            cycle_id=cycle_id,
            entity_id=row.id,
            entity_type=row.__tablename__,
            revision=row.revision,
            reason=reason,
            snapshot=encoded(row),
        )
    )


def changed(db, row, cycle_id, reason):
    row.revision += 1
    row.updated_at = now()
    snapshot(db, row, cycle_id, reason)


def finish(db, row=None):
    from app.sync_publication import finish as publish_finish

    try:
        publish_finish(db)
    except IntegrityError:
        if db.info.get("sync_dispatch"):
            raise
        db.rollback()
        fail("Conflicting identifier, relationship or domain constraint")
    return encoded(row) if row is not None else None


def create_cycle(db, owner_id, payload):
    data = payload.model_dump(exclude={"habit_ids"})
    if db.get(Cycle, data["id"]) is not None:
        fail("Cycle identifier already exists")
    vision_snapshot = {}
    if data["vision_id"]:
        vision = owned(db, Vision, data["vision_id"], owner_id)
        if vision.archived_at is not None:
            fail("Choose a current vision")
        vision_snapshot = encoded(vision)
    cycle = Cycle(
        owner_id=owner_id,
        **data,
        end_date=data["start_date"] + timedelta(days=83),
        vision_snapshot=vision_snapshot,
    )
    db.add(cycle)
    snapshot(db, cycle, cycle.id)
    return cycle


def create_goal(db, cycle, data):
    within(cycle, data["target_date"])
    count = db.scalar(
        select(func.count())
        .select_from(Goal)
        .where(Goal.cycle_id == cycle.id, Goal.active.is_(True))
    )
    if count >= 5:
        fail("A cycle permits at most five active goals")
    if db.get(Goal, data["id"]) is not None:
        fail("Goal identifier already exists")
    row = Goal(owner_id=cycle.owner_id, cycle_id=cycle.id, **data)
    db.add(row)
    snapshot(db, row, cycle.id)
    return row


def prospective(db, cycle, effective_week):
    start = cycle.start_date + timedelta(days=(effective_week - 1) * 7)
    if cycle.status != "draft" and start <= today(cycle) and not db.info.get("late_declaration"):
        fail("Schedule changes begin at a future cycle-week boundary")
    if cycle.status == "review":
        fail("Cycle is in review")
    if db.scalar(
        select(Week.id).where(Week.cycle_id == cycle.id, Week.number >= effective_week).limit(1)
    ):
        fail("Schedule changes cannot affect an already confirmed week")


def add_schedule(db, cycle, habit, payload):
    if habit.archived_at is not None:
        fail("Archived habits cannot receive new schedules")
    for day in (payload.start_date, payload.end_date):
        if day is not None:
            within(cycle, day)
    prospective(db, cycle, payload.effective_week)
    if db.get(Schedule, payload.id) is not None:
        fail("Schedule identifier already exists")
    last = db.scalar(select(func.max(Schedule.effective_week)).where(Schedule.habit_id == habit.id))
    if last is not None and payload.effective_week <= last:
        fail("Append a later schedule version")
    row = Schedule(owner_id=cycle.owner_id, habit_id=habit.id, **payload.model_dump())
    db.add(row)
    snapshot(db, row, cycle.id)
    return row


def create_habit(db, cycle, payload):
    goal = owned(db, Goal, payload.goal_id, cycle.owner_id)
    if goal.cycle_id != cycle.id or not goal.active:
        fail("Choose an active goal in this cycle", 422)
    count = db.scalar(select(func.count()).select_from(Habit).where(Habit.cycle_id == cycle.id))
    if count >= 100:
        fail("Cycle habit limit reached", 422)
    if db.get(Habit, payload.id) is not None:
        fail("Habit identifier already exists")
    habit = Habit(
        owner_id=cycle.owner_id, cycle_id=cycle.id, **payload.model_dump(exclude={"schedule"})
    )
    db.add(habit)
    snapshot(db, habit, cycle.id)
    add_schedule(db, cycle, habit, payload.schedule)
    return habit


def week_rows(db, cycle, number):
    week = db.scalar(select(Week).where(Week.cycle_id == cycle.id, Week.number == number))
    rows = (
        []
        if week is None
        else list(
            db.scalars(
                select(Occurrence).where(Occurrence.week_id == week.id).order_by(Occurrence.key)
            )
        )
    )
    return week, rows


def proposed(db, cycle, number):
    result = []
    habits = db.scalars(
        select(Habit)
        .join(Goal, Goal.id == Habit.goal_id)
        .where(Habit.cycle_id == cycle.id, Habit.archived_at.is_(None), Goal.active.is_(True))
        .order_by(Habit.id)
    ).all()
    for habit in habits:
        schedule = db.scalar(
            select(Schedule)
            .where(Schedule.habit_id == habit.id, Schedule.effective_week <= number)
            .order_by(Schedule.effective_week.desc())
            .limit(1)
        )
        if schedule is None:
            continue
        version = encoded(schedule) | {
            "habit_id": str(habit.id),
            "version": schedule.effective_week,
        }
        for item in calc.recurrence(cycle.start_date.isoformat(), number, [version]):
            result.append(
                dict(
                    id=uuid.uuid5(NAMESPACE, f"{cycle.id}:{item['key']}"),
                    habit_id=habit.id,
                    goal_id=habit.goal_id,
                    schedule_id=schedule.id,
                    key=item["key"],
                    title=habit.title,
                    scheduled_date=date.fromisoformat(item["date"]) if item["date"] else None,
                    due_date=date.fromisoformat(item["date"])
                    if item["date"]
                    else min(
                        cycle.start_date + timedelta(days=number * 7 - 1),
                        schedule.end_date or cycle.end_date,
                    ),
                    slot=item["slot"],
                    target_type=schedule.target_type,
                    target=schedule.target,
                    unit=schedule.unit,
                )
            )
    return result


def append_one_offs(db, cycle, week, items):
    first = cycle.start_date + timedelta(days=(week.number - 1) * 7)
    for item in items:
        goal = owned(db, Goal, item.goal_id, cycle.owner_id)
        if goal.cycle_id != cycle.id or not goal.active:
            fail("One-off requires an active goal in this cycle", 422)
        if not first <= item.scheduled_date <= first + timedelta(days=6):
            fail("One-off date is outside this week", 422)
        if db.get(Occurrence, item.id) is not None:
            fail("Occurrence identifier already exists")
        row = Occurrence(
            owner_id=cycle.owner_id,
            cycle_id=cycle.id,
            week_id=week.id,
            **item.model_dump(),
            key=f"one-off:{item.id}",
            due_date=item.scheduled_date,
        )
        db.add(row)
        snapshot(db, row, cycle.id)


def confirm_week(db, cycle, number, payload):
    week, rows = week_rows(db, cycle, number)
    if week:
        # A replay is read-only; changed one-offs must use the revision contract.
        known = {str(r.id): encoded(r) for r in rows if r.habit_id is None}
        requested = {str(item.id): item.model_dump(mode="json") for item in payload.one_offs}
        if len(requested) != len(payload.one_offs) or set(known) != set(requested):
            fail("Confirmed plan differs; use an explicit revision")
        for identifier, item in requested.items():
            if any(
                str(known[identifier][key]) != str(value)
                for key, value in item.items()
                if key != "target"
            ) or Decimal(known[identifier]["target"]) != Decimal(item["target"]):
                fail("Confirmed plan differs; use an explicit revision")
        return week
    if cycle.status not in {"draft", "active"}:
        fail("Only draft or active cycles can confirm weeks")
    first = cycle.start_date + timedelta(days=(number - 1) * 7)
    if first < today(cycle) and not db.info.get("late_declaration"):
        fail("A plan must be confirmed before or on its first day")
    week = Week(
        id=uuid.uuid5(NAMESPACE, f"{cycle.id}:week:{number}"),
        owner_id=cycle.owner_id,
        cycle_id=cycle.id,
        number=number,
    )
    db.add(week)
    snapshot(db, week, cycle.id)
    for data in proposed(db, cycle, number):
        row = Occurrence(owner_id=cycle.owner_id, cycle_id=cycle.id, week_id=week.id, **data)
        db.add(row)
        snapshot(db, row, cycle.id)
    append_one_offs(db, cycle, week, payload.one_offs)
    return week


def activity_data(db, cycle, payload, occurrence=None, habit_id=None):
    within(cycle, payload.local_date)
    historical(cycle, payload.local_date, payload.reason)
    if occurrence:
        if (
            occurrence.scheduled_date is not None
            and payload.local_date != occurrence.scheduled_date
        ):
            fail("Dated commitments must be logged on their scheduled local date", 422)
        if occurrence.slot:
            week = db.get(Week, occurrence.week_id)
            first = cycle.start_date + timedelta(days=(week.number - 1) * 7)
            if not first <= payload.local_date <= first + timedelta(days=6):
                fail("Quota activity must fall within its committed week", 422)
            schedule = db.get(Schedule, occurrence.schedule_id)
            if (schedule.start_date and payload.local_date < schedule.start_date) or (
                schedule.end_date and payload.local_date > schedule.end_date
            ):
                fail("Quota activity is outside the committed schedule date range", 422)
        if payload.status == "missed" and occurrence.due_date >= today(cycle):
            fail("Activity is not yet overdue", 422)
        if occurrence.target_type == "binary" and payload.value not in {0, 1}:
            fail("Binary actual must be zero or one", 422)
        if occurrence.target_type == "count" and payload.value != payload.value.to_integral_value():
            fail("Count actual must be integral", 422)
    return dict(
        **payload.model_dump(exclude={"habit_id"}),
        occurrence_id=occurrence.id if occurrence else None,
        habit_id=occurrence.habit_id if occurrence else habit_id,
    )


def record_activity(db, cycle, payload, occurrence=None, habit_id=None):
    data = dict(
        **payload.model_dump(exclude={"habit_id"}),
        occurrence_id=occurrence.id if occurrence else None,
        habit_id=occurrence.habit_id if occurrence else habit_id,
    )
    prior = db.get(Activity, payload.id)
    if prior is not None:
        if (
            prior.owner_id != cycle.owner_id
            or prior.cycle_id != cycle.id
            or any(getattr(prior, key) != value for key, value in data.items())
        ):
            fail("Activity identifier is already used with different content")
        return prior
    data = activity_data(db, cycle, payload, occurrence, habit_id)
    if occurrence and db.scalar(select(Activity.id).where(Activity.occurrence_id == occurrence.id)):
        fail("Occurrence already has an activity; correct its existing log")
    row = Activity(owner_id=cycle.owner_id, cycle_id=cycle.id, **data)
    db.add(row)
    snapshot(db, row, cycle.id, payload.reason or "Activity recorded")
    return row


def score_data(db, cycle, number=None, day=None):
    query = select(Occurrence).where(Occurrence.cycle_id == cycle.id)
    if number is not None:
        query = query.join(Week, Week.id == Occurrence.week_id).where(Week.number == number)
    if day is not None:
        query = query.where(Occurrence.scheduled_date == day)
    rows = list(db.scalars(query.order_by(Occurrence.key)))
    logs = list(
        db.scalars(
            select(Activity).where(
                Activity.cycle_id == cycle.id, Activity.occurrence_id.is_not(None)
            )
        )
    )
    result = calc.score([encoded(r) for r in rows], [encoded(r) for r in logs])
    result["provisional"] = (
        today(cycle)
        <= (cycle.end_date if number is None else cycle.start_date + timedelta(days=number * 7 - 1))
        and cycle.status != "archived"
    )
    return result


def save_journal(db, cycle, request, key, kind, data, reason, day=None, week=None):
    if day is not None:
        within(cycle, day)
        historical(cycle, day, reason)
    if kind == "review":
        first = cycle.start_date + timedelta(days=(week - 1) * 7)
        if today(cycle) < first:
            fail("Cannot review an unstarted week", 422)
    if kind == "retrospective" and cycle.status not in {"review"}:
        fail("End the cycle before saving its retrospective")
    row = db.scalar(select(Journal).where(Journal.owner_id == cycle.owner_id, Journal.key == key))
    if row and row.cycle_id != cycle.id:
        fail("An entry for this date already belongs to another cycle")
    match(request, row)
    if row:
        if not reason:
            fail("Journal corrections require a reason", 422)
        row.data = data
        changed(db, row, cycle.id, reason)
    else:
        row = Journal(
            owner_id=cycle.owner_id,
            cycle_id=cycle.id,
            key=key,
            kind=kind,
            local_date=day,
            week=week,
            data=data,
        )
        db.add(row)
        snapshot(db, row, cycle.id, reason or "Journal saved")
    return row


def insights(db, cycle):
    occurrences = list(db.scalars(select(Occurrence).where(Occurrence.cycle_id == cycle.id)))
    logs = list(
        db.scalars(
            select(Activity).where(
                Activity.cycle_id == cycle.id, Activity.occurrence_id.is_not(None)
            )
        )
    )
    log_data = [encoded(row) for row in logs]
    by_occurrence = {str(row.occurrence_id): row for row in logs}
    by_habit = []
    for habit in db.scalars(select(Habit).where(Habit.cycle_id == cycle.id).order_by(Habit.id)):
        selected = [encoded(o) for o in occurrences if o.habit_id == habit.id]
        totals = calc.score(selected, log_data)
        ordered = sorted(selected, key=lambda o: (o["due_date"], o["key"]))
        current = longest = 0
        for occurrence in ordered:
            log = by_occurrence.get(occurrence["id"])
            finished = (
                log is not None
                and calc.completion(str(log.value), occurrence["target"], log.status) == "completed"
            )
            if finished:
                current += 1
                longest = max(longest, current)
            elif occurrence["due_date"] < today(cycle).isoformat():
                current = 0
        by_habit.append(
            {
                "habit_id": str(habit.id),
                **totals,
                "current_scheduled_streak": current,
                "longest_scheduled_streak": longest,
            }
        )
    outcomes = []
    for goal in db.scalars(select(Goal).where(Goal.cycle_id == cycle.id).order_by(Goal.id)):
        latest = db.scalar(
            select(Outcome)
            .where(Outcome.goal_id == goal.id)
            .order_by(Outcome.local_date.desc(), Outcome.created_at.desc(), Outcome.id)
            .limit(1)
        )
        value = latest.value if latest else goal.baseline
        outcomes.append(
            {
                "goal_id": str(goal.id),
                "value": str(value),
                "progress_percent": float(
                    100 * (value - goal.baseline) / (goal.target - goal.baseline)
                ),
            }
        )
    weekdays = [
        {
            "weekday": day,
            **calc.score(
                [
                    encoded(o)
                    for o in occurrences
                    if o.scheduled_date and o.scheduled_date.isoweekday() == day
                ],
                log_data,
            ),
        }
        for day in range(1, 8)
    ]
    # Descriptive paired-day means; never a causal correlation or invented sample data.
    pairs = []
    for row in db.scalars(
        select(Journal).where(Journal.cycle_id == cycle.id, Journal.kind == "morning")
    ):
        daily = score_data(db, cycle, day=row.local_date)
        if daily["total"] and row.data.get("energy") is not None:
            pairs.append((row.data["energy"], daily["percent"]))
    association = {"paired_days": len(pairs), "minimum": 7, "energy_groups": []}
    if len(pairs) >= 7:
        association["energy_groups"] = [
            {
                "energy": energy,
                "days": len(values),
                "mean_daily_execution": sum(values) / len(values),
            }
            for energy in range(1, 6)
            if (values := [percent for rating, percent in pairs if rating == energy])
        ]
    return {
        "habits": by_habit,
        "outcomes": outcomes,
        "weekdays": weekdays,
        "energy_association": association,
        "elapsed": calc.elapsed(cycle.start_date.isoformat(), today(cycle).isoformat()),
    }
