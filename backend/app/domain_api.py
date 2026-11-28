"""Phase 02 routes reuse Phase 01 owner, session, CSRF and transaction dependencies."""

import uuid
from datetime import date
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.encoders import jsonable_encoder
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app import calculations as calc
from app import domain_schemas as s
from app import domain_service as service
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
from app.security import now


def router(owner, database):
    original_database = database

    def domain_database(db=Depends(original_database)):
        try:
            yield db
        except IntegrityError:
            db.rollback()
            service.fail("Conflicting identifier, relationship or domain constraint")

    database = domain_database
    api = APIRouter(prefix="/api/v1", dependencies=[Depends(owner)])

    def result(db, row, response):
        body = service.finish(db, row)
        response.headers["ETag"] = f'"{row.revision}"'
        return body

    @api.post("/cycles", status_code=201)
    def new_cycle(
        payload: s.NewCycle, response: Response, user=Depends(owner), db=Depends(database)
    ):
        return result(db, service.create_cycle(db, user.id, payload), response)

    @api.get("/cycles")
    def cycles(
        limit: int = Query(50, ge=1, le=100),
        offset: int = Query(0, ge=0, le=10000),
        user=Depends(owner),
        db=Depends(database),
    ):
        return [
            service.encoded(row)
            for row in db.scalars(
                select(Cycle)
                .where(Cycle.owner_id == user.id)
                .order_by(Cycle.created_at, Cycle.id)
                .limit(limit)
                .offset(offset)
            )
        ]

    @api.get("/archive")
    def archive_list(
        limit: int = Query(50, ge=1, le=100),
        offset: int = Query(0, ge=0, le=10000),
        user=Depends(owner),
        db=Depends(database),
    ):
        return [
            service.encoded(row)
            for row in db.scalars(
                select(Cycle)
                .where(Cycle.owner_id == user.id, Cycle.status == "archived")
                .order_by(Cycle.created_at, Cycle.id)
                .limit(limit)
                .offset(offset)
            )
        ]

    @api.get("/cycles/{identifier}")
    def get_cycle(
        identifier: uuid.UUID, response: Response, user=Depends(owner), db=Depends(database)
    ):
        row = service.cycle_for(db, identifier, user.id)
        response.headers["ETag"] = f'"{row.revision}"'
        return service.encoded(row)

    @api.patch("/cycles/{identifier}")
    def edit_cycle(
        identifier: uuid.UUID,
        payload: s.CycleEdit,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        row = service.cycle_for(db, identifier, user.id, write=True)
        service.match(request, row)
        for key, value in payload.model_dump().items():
            setattr(row, key, value)
        service.changed(db, row, row.id, "Cycle presentation updated")
        return result(db, row, response)

    @api.post("/cycles/{identifier}/start")
    def start(
        identifier: uuid.UUID,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        row = service.cycle_for(db, identifier, user.id, write=True)
        service.match(request, row)
        if row.status != "draft":
            service.fail("Only a draft cycle can start")
        if not db.scalar(
            select(Goal.id).where(Goal.cycle_id == row.id, Goal.active.is_(True)).limit(1)
        ):
            service.fail("Add at least one active goal")
        if service.today(row) > row.end_date:
            service.fail("Cannot start a cycle that has ended")
        row.status = "active"
        service.changed(db, row, row.id, "Cycle started")
        return result(db, row, response)

    @api.post("/cycles/{identifier}/end")
    def end(
        identifier: uuid.UUID,
        payload: s.ReasonInput,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        row = service.cycle_for(db, identifier, user.id, write=True)
        service.match(request, row)
        if row.status != "active":
            service.fail("Only an active cycle can end")
        row.status = "review"
        service.changed(db, row, row.id, payload.reason)
        return result(db, row, response)

    @api.post("/cycles/{identifier}/archive")
    def archive(
        identifier: uuid.UUID,
        payload: s.ReasonInput,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        row = service.cycle_for(db, identifier, user.id, write=True)
        service.match(request, row)
        if row.status == "active":
            service.fail("Explicitly end the active cycle before archiving")
        row.status = "archived"
        row.archived_at = now()
        service.changed(db, row, row.id, payload.reason)
        return result(db, row, response)

    @api.post("/cycles/{identifier}/copy", status_code=201)
    def copy_cycle(
        identifier: uuid.UUID,
        payload: s.CopyCycle,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        original = service.cycle_for(db, identifier, user.id)
        if original.status != "archived":
            service.fail("Copy from an archived cycle")
        if len(set(payload.habit_ids)) != len(payload.habit_ids):
            service.fail("Select each habit once", 422)
        habits = [service.owned(db, Habit, hid, user.id) for hid in payload.habit_ids]
        if any(h.cycle_id != original.id for h in habits):
            service.fail("Selected habit is outside the source cycle", 422)
        goals = {h.goal_id: service.owned(db, Goal, h.goal_id, user.id) for h in habits}
        if len(goals) > 5:
            service.fail("Select habits for at most five goals", 422)
        cycle = service.create_cycle(db, user.id, payload)
        goal_ids = {}
        for old in goals.values():
            data = {
                k: getattr(old, k) for k in ("title", "motivation", "baseline", "target", "unit")
            }
            data.update(id=uuid.uuid4(), target_date=cycle.end_date)
            goal = service.create_goal(db, cycle, data)
            goal_ids[old.id] = goal.id
        for old in habits:
            schedule = db.scalar(
                select(Schedule)
                .where(Schedule.habit_id == old.id)
                .order_by(Schedule.effective_week.desc())
                .limit(1)
            )
            data = {k: getattr(schedule, k) for k in s.ScheduleInput.model_fields if k != "id"}
            data.update(id=uuid.uuid4(), effective_week=1, start_date=None, end_date=None)
            service.create_habit(
                db,
                cycle,
                s.HabitInput(
                    id=uuid.uuid4(),
                    goal_id=goal_ids[old.goal_id],
                    title=old.title,
                    note=old.note,
                    schedule=s.ScheduleInput(**data),
                ),
            )
        return result(db, cycle, response)

    @api.post("/cycles/{cycle_id}/goals", status_code=201)
    def new_goal(
        cycle_id: uuid.UUID,
        payload: s.GoalInput,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        cycle = service.cycle_for(db, cycle_id, user.id, write=True)
        return result(db, service.create_goal(db, cycle, payload.model_dump()), response)

    @api.patch("/goals/{identifier}")
    def edit_goal(
        identifier: uuid.UUID,
        payload: s.GoalEdit,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        row = service.owned(db, Goal, identifier, user.id)
        cycle = service.cycle_for(db, row.cycle_id, user.id, write=True)
        db.refresh(row)
        service.match(request, row)
        if payload.id != identifier:
            service.fail("Identifier cannot change", 422)
        service.within(cycle, payload.target_date)
        if (
            payload.active
            and not row.active
            and db.scalar(
                select(func.count())
                .select_from(Goal)
                .where(Goal.cycle_id == cycle.id, Goal.active.is_(True))
            )
            >= 5
        ):
            service.fail("A cycle permits at most five active goals")
        for key, value in payload.model_dump(exclude={"id", "reason"}).items():
            setattr(row, key, value)
        service.changed(db, row, cycle.id, payload.reason)
        return result(db, row, response)

    @api.post("/goals/{identifier}/outcomes", status_code=201)
    def outcome(
        identifier: uuid.UUID,
        payload: s.OutcomeInput,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        goal = service.owned(db, Goal, identifier, user.id)
        cycle = service.cycle_for(db, goal.cycle_id, user.id, write=True)
        service.within(cycle, payload.local_date)
        service.historical(cycle, payload.local_date, payload.reason)
        data = payload.model_dump(exclude={"reason"})
        row = db.get(Outcome, payload.id)
        if row is not None:
            if (
                row.owner_id != user.id
                or row.goal_id != identifier
                or any(getattr(row, key) != value for key, value in data.items())
            ):
                service.fail("Outcome identifier already used")
        else:
            row = Outcome(owner_id=user.id, goal_id=identifier, **data)
            db.add(row)
            service.snapshot(db, row, cycle.id, payload.reason or "Outcome recorded")
        return result(db, row, response)

    @api.patch("/outcomes/{identifier}")
    def correct_outcome(
        identifier: uuid.UUID,
        payload: s.OutcomeInput,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        row = service.owned(db, Outcome, identifier, user.id)
        goal = service.owned(db, Goal, row.goal_id, user.id)
        cycle = service.cycle_for(db, goal.cycle_id, user.id, write=True)
        db.refresh(row)
        service.match(request, row)
        if payload.id != identifier or not payload.reason:
            service.fail("Corrections retain the identifier and require a reason", 422)
        service.within(cycle, payload.local_date)
        service.historical(cycle, payload.local_date, payload.reason)
        for key, value in payload.model_dump(exclude={"id", "reason"}).items():
            setattr(row, key, value)
        service.changed(db, row, cycle.id, payload.reason)
        return result(db, row, response)

    @api.post("/cycles/{cycle_id}/habits", status_code=201)
    def new_habit(
        cycle_id: uuid.UUID,
        payload: s.HabitInput,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        cycle = service.cycle_for(db, cycle_id, user.id, write=True)
        return result(db, service.create_habit(db, cycle, payload), response)

    @api.patch("/habits/{identifier}")
    def edit_habit(
        identifier: uuid.UUID,
        payload: s.HabitEdit,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        row = service.owned(db, Habit, identifier, user.id)
        cycle = service.cycle_for(db, row.cycle_id, user.id, write=True)
        db.refresh(row)
        service.match(request, row)
        row.title, row.note = payload.title, payload.note
        service.changed(db, row, cycle.id, "Habit description updated")
        return result(db, row, response)

    @api.post("/habits/{identifier}/schedules", status_code=201)
    def schedule(
        identifier: uuid.UUID,
        payload: s.ScheduleInput,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        habit = service.owned(db, Habit, identifier, user.id)
        cycle = service.cycle_for(db, habit.cycle_id, user.id, write=True)
        db.refresh(habit)
        service.match(request, habit)
        row = service.add_schedule(db, cycle, habit, payload)
        service.changed(db, habit, cycle.id, "Prospective schedule version appended")
        body = result(db, row, response)
        body["habit_revision"] = habit.revision
        return body

    @api.post("/habits/{identifier}/archive")
    def archive_habit(
        identifier: uuid.UUID,
        payload: s.ReasonInput,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        row = service.owned(db, Habit, identifier, user.id)
        cycle = service.cycle_for(db, row.cycle_id, user.id, write=True)
        db.refresh(row)
        service.match(request, row)
        if row.archived_at is not None:
            service.fail("Habit already archived")
        row.archived_at = now()
        service.changed(db, row, cycle.id, payload.reason)
        return result(db, row, response)

    @api.get("/habits/{identifier}/schedules")
    def schedules(identifier: uuid.UUID, user=Depends(owner), db=Depends(database)):
        service.owned(db, Habit, identifier, user.id)
        return [
            service.encoded(row)
            for row in db.scalars(
                select(Schedule)
                .where(Schedule.habit_id == identifier, Schedule.owner_id == user.id)
                .order_by(Schedule.effective_week)
            )
        ]

    def read_journal(db, user, key, response):
        row = db.scalar(select(Journal).where(Journal.owner_id == user.id, Journal.key == key))
        if row is None:
            service.fail("Record not found", 404)
        response.headers["ETag"] = f'"{row.revision}"'
        return service.encoded(row)

    @api.get("/check-ins/{day}/{period}")
    def read_check_in(
        day: date,
        period: Literal["morning", "evening"],
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        return read_journal(db, user, f"{period}:{day}", response)

    @api.get("/daily-notes/{day}")
    def read_note(day: date, response: Response, user=Depends(owner), db=Depends(database)):
        return read_journal(db, user, f"note:{day}", response)

    @api.get("/reviews/{cycle_id}/{number}")
    def read_review(
        cycle_id: uuid.UUID,
        number: s.WeekNumber,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        service.cycle_for(db, cycle_id, user.id)
        return read_journal(db, user, f"review:{cycle_id}:{number}", response)

    @api.get("/retrospectives/{cycle_id}")
    def read_retrospective(
        cycle_id: uuid.UUID, response: Response, user=Depends(owner), db=Depends(database)
    ):
        service.cycle_for(db, cycle_id, user.id)
        return read_journal(db, user, f"retrospective:{cycle_id}", response)

    @api.get("/weeks/{cycle_id}/{number}")
    def read_week(
        cycle_id: uuid.UUID, number: s.WeekNumber, user=Depends(owner), db=Depends(database)
    ):
        cycle = service.cycle_for(db, cycle_id, user.id)
        week, rows = service.week_rows(db, cycle, number)
        return {
            "plan": service.encoded(week) if week else None,
            "occurrences": [service.encoded(row) for row in rows]
            if week
            else jsonable_encoder(
                service.proposed(db, cycle, number), custom_encoder={Decimal: str}
            ),
            "score": service.score_data(db, cycle, number),
        }

    @api.post("/weeks/{cycle_id}/{number}/confirm")
    def confirm(
        cycle_id: uuid.UUID,
        number: s.WeekNumber,
        payload: s.Confirm,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        cycle = service.cycle_for(db, cycle_id, user.id, write=True)
        return result(db, service.confirm_week(db, cycle, number, payload), response)

    @api.post("/weeks/{cycle_id}/{number}/revise")
    def revise(
        cycle_id: uuid.UUID,
        number: s.WeekNumber,
        payload: s.WeekRevision,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        cycle = service.cycle_for(db, cycle_id, user.id, write=True)
        week, rows = service.week_rows(db, cycle, number)
        if week is None:
            service.fail("Confirm a plan first")
        service.match(request, week)
        if not payload.one_offs or len(rows) + len(payload.one_offs) > 2200:
            service.fail("Supply 1..50 additions within the weekly bound", 422)
        if any(item.scheduled_date <= service.today(cycle) for item in payload.one_offs):
            service.fail("Plan revisions may add only future actions")
        service.append_one_offs(db, cycle, week, payload.one_offs)
        service.changed(db, week, cycle.id, payload.reason)
        return result(db, week, response)

    @api.post("/occurrences/{identifier}/log", status_code=201)
    def log(
        identifier: uuid.UUID,
        payload: s.ActivityInput,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        occurrence = service.owned(db, Occurrence, identifier, user.id)
        cycle = service.cycle_for(db, occurrence.cycle_id, user.id, write=True)
        return result(db, service.record_activity(db, cycle, payload, occurrence), response)

    @api.post("/cycles/{cycle_id}/activities", status_code=201)
    def extra(
        cycle_id: uuid.UUID,
        payload: s.ExtraActivity,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        cycle = service.cycle_for(db, cycle_id, user.id, write=True)
        habit = service.owned(db, Habit, payload.habit_id, user.id)
        if habit.cycle_id != cycle.id:
            service.fail("Habit outside this cycle", 422)
        return result(db, service.record_activity(db, cycle, payload, habit_id=habit.id), response)

    @api.patch("/logs/{identifier}")
    def correct(
        identifier: uuid.UUID,
        payload: s.ActivityInput,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        row = service.owned(db, Activity, identifier, user.id)
        cycle = service.cycle_for(db, row.cycle_id, user.id, write=True)
        db.refresh(row)
        service.match(request, row)
        if payload.id != row.id or not payload.reason:
            service.fail("Corrections retain activity identity and require a reason", 422)
        occurrence = db.get(Occurrence, row.occurrence_id) if row.occurrence_id else None
        data = service.activity_data(db, cycle, payload, occurrence, row.habit_id)
        for key, value in data.items():
            setattr(row, key, value)
        service.changed(db, row, cycle.id, payload.reason)
        return result(db, row, response)

    def journal_write(
        cycle_id, payload, request, response, user, db, key, kind, day=None, week=None
    ):
        cycle = service.cycle_for(db, cycle_id, user.id, write=True)
        row = service.save_journal(
            db,
            cycle,
            request,
            key,
            kind,
            payload.data.model_dump(mode="json"),
            payload.reason,
            day,
            week,
        )
        return result(db, row, response)

    @api.put("/check-ins/{day}/morning")
    def morning(
        day: date,
        payload: s.MorningSave,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        return journal_write(
            payload.cycle_id, payload, request, response, user, db, f"morning:{day}", "morning", day
        )

    @api.put("/check-ins/{day}/evening")
    def evening(
        day: date,
        payload: s.EveningSave,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        return journal_write(
            payload.cycle_id, payload, request, response, user, db, f"evening:{day}", "evening", day
        )

    @api.put("/daily-notes/{day}")
    def note(
        day: date,
        payload: s.NoteSave,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        return journal_write(
            payload.cycle_id, payload, request, response, user, db, f"note:{day}", "note", day
        )

    @api.put("/reviews/{cycle_id}/{number}")
    def review(
        cycle_id: uuid.UUID,
        number: s.WeekNumber,
        payload: s.ReviewSave,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        return journal_write(
            cycle_id,
            payload,
            request,
            response,
            user,
            db,
            f"review:{cycle_id}:{number}",
            "review",
            week=number,
        )

    @api.put("/retrospectives/{cycle_id}")
    def retrospective(
        cycle_id: uuid.UUID,
        payload: s.RetrospectiveSave,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        return journal_write(
            cycle_id,
            payload,
            request,
            response,
            user,
            db,
            f"retrospective:{cycle_id}",
            "retrospective",
        )

    @api.get("/cycles/{cycle_id}/records/{kind}")
    def records(
        cycle_id: uuid.UUID,
        kind: Literal["goals", "habits", "activities", "journals", "outcomes"],
        limit: int = Query(50, ge=1, le=100),
        offset: int = Query(0, ge=0, le=10000),
        user=Depends(owner),
        db=Depends(database),
    ):
        service.cycle_for(db, cycle_id, user.id)
        model = {
            "goals": Goal,
            "habits": Habit,
            "activities": Activity,
            "journals": Journal,
            "outcomes": Outcome,
        }[kind]
        query = select(model).where(model.owner_id == user.id)
        if model is Outcome:
            query = query.join(Goal, Goal.id == Outcome.goal_id).where(Goal.cycle_id == cycle_id)
        else:
            query = query.where(model.cycle_id == cycle_id)
        return [
            service.encoded(row)
            for row in db.scalars(
                query.order_by(model.created_at, model.id).limit(limit).offset(offset)
            )
        ]

    @api.get("/cycles/{cycle_id}/history/{entity_id}")
    def history(
        cycle_id: uuid.UUID,
        entity_id: uuid.UUID,
        limit: int = Query(50, ge=1, le=100),
        offset: int = Query(0, ge=0, le=10000),
        user=Depends(owner),
        db=Depends(database),
    ):
        service.cycle_for(db, cycle_id, user.id)
        return [
            service.encoded(row)
            for row in db.scalars(
                select(Audit)
                .where(
                    Audit.cycle_id == cycle_id,
                    Audit.owner_id == user.id,
                    Audit.entity_id == entity_id,
                )
                .order_by(Audit.revision)
                .limit(limit)
                .offset(offset)
            )
        ]

    @api.get("/scores")
    def scores(
        cycle_id: uuid.UUID,
        week: s.WeekNumber | None = None,
        user=Depends(owner),
        db=Depends(database),
    ):
        cycle = service.cycle_for(db, cycle_id, user.id)
        return service.score_data(db, cycle, week)

    @api.get("/insights")
    def insights(cycle_id: uuid.UUID, user=Depends(owner), db=Depends(database)):
        cycle = service.cycle_for(db, cycle_id, user.id)
        return {
            **service.insights(db, cycle),
            "weeks": [
                {"week": row.number, **service.score_data(db, cycle, row.number)}
                for row in db.scalars(
                    select(Week).where(Week.cycle_id == cycle_id).order_by(Week.number)
                )
            ],
        }

    @api.get("/today")
    def today_view(cycle_id: uuid.UUID, day: date, user=Depends(owner), db=Depends(database)):
        cycle = service.cycle_for(db, cycle_id, user.id)
        service.within(cycle, day)
        number = (day - cycle.start_date).days // 7 + 1
        week, rows = service.week_rows(db, cycle, number)
        logs = {
            row.occurrence_id: row
            for row in db.scalars(select(Activity).where(Activity.cycle_id == cycle_id))
        }

        def view(row):
            log = logs.get(row.id)
            status = (
                calc.completion(str(log.value), str(row.target), log.status)
                if log
                else ("missed" if row.due_date < service.today(cycle) else "pending")
            )
            return {
                **service.encoded(row),
                "status": status,
                "activity": service.encoded(log) if log else None,
            }

        return {
            "date": day,
            "week": number,
            "confirmed": week is not None,
            "scheduled": [view(row) for row in rows if row.scheduled_date == day],
            "flexible": [view(row) for row in rows if row.scheduled_date is None],
            "journals": [
                service.encoded(row)
                for row in db.scalars(
                    select(Journal).where(Journal.owner_id == user.id, Journal.local_date == day)
                )
            ],
            "score": service.score_data(db, cycle, day=day),
        }

    return api
