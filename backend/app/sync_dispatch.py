"""Strict offline intents call the existing authoritative Python domain services."""

import copy
import inspect
import uuid
from datetime import date
from decimal import Decimal

from fastapi import HTTPException, Request, Response
from fastapi.encoders import jsonable_encoder
from sqlalchemy import select

from app import domain_models as m
from app import domain_schemas as s
from app import domain_service as service
from app.models import Vision
from app.offline_contracts import MODELS, intent_digest, validate_wire
from app.sync_models import Alias, Receipt, Submission

MODELS_BY_KIND = {
    "vision": Vision,
    "cycle": m.Cycle,
    "goal": m.Goal,
    "habit": m.Habit,
    "schedule": m.Schedule,
    "week": m.Week,
    "occurrence": m.Occurrence,
    "activity": m.Activity,
    "outcome": m.Outcome,
    "journal": m.Journal,
}
ROUTES = {
    "vision.create": ("create_vision", "VisionInput"),
    "vision.edit": ("change_vision", "VisionPatch"),
    "vision.archive": ("archive_vision", "ReasonInput"),
    "cycle.create": ("new_cycle", "NewCycle"),
    "cycle.edit": ("edit_cycle", "CycleEdit"),
    "cycle.start": ("start", None),
    "cycle.end": ("end", "ReasonInput"),
    "cycle.archive": ("archive", "ReasonInput"),
    "goal.create": ("new_goal", "GoalInput"),
    "goal.edit": ("edit_goal", "GoalEdit"),
    "habit.create": ("new_habit", "HabitInput"),
    "habit.edit": ("edit_habit", "HabitEdit"),
    "habit.archive": ("archive_habit", "ReasonInput"),
    "schedule.append": ("schedule", "ScheduleInput"),
    "week.confirm": ("confirm", "Confirm"),
    "week.revise": ("revise", "WeekRevision"),
    "activity.record": ("log", "ActivityInput"),
    "activity.extra": ("extra", "ExtraActivity"),
    "activity.correct": ("correct", "ActivityInput"),
    "outcome.record": ("outcome", "OutcomeInput"),
    "outcome.correct": ("correct_outcome", "OutcomeInput"),
}


def mapped(db, owner_id, identifier):
    if identifier is None:
        return None
    value = uuid.UUID(str(identifier))
    matches = set(
        db.scalars(
            select(Alias.canonical_id).where(Alias.owner_id == owner_id, Alias.local_id == value)
        )
    )
    if len(matches) > 1:
        raise HTTPException(409, "AMBIGUOUS_ALIAS")
    return next(iter(matches), value)


def primary(db, owner_id, raw):
    reference = raw["entity_ref"]
    identifier = mapped(db, owner_id, reference.get("id") or reference.get("local_ref"))
    model = MODELS_BY_KIND[raw["entity_type"]]
    row = db.get(model, identifier)
    if row is None and raw["entity_type"] == "journal":
        context = raw["payload"]["context"]
        kind = context["kind"]
        key = (
            f"{kind}:{context['day']}"
            if kind in {"morning", "evening", "note"}
            else f"review:{context['cycle_id']}:{context['week']}"
            if kind == "review"
            else f"retrospective:{context['cycle_id']}"
        )
        row = db.scalar(
            select(m.Journal).where(m.Journal.owner_id == owner_id, m.Journal.key == key)
        )
    if row is not None and row.owner_id != owner_id:
        raise HTTPException(409, "IDENTITY_UNAVAILABLE")
    return row


def base_revision(db, owner_id, raw):
    if raw["base_revision"] is not None:
        return raw["base_revision"]
    receipt = db.get(Receipt, (owner_id, uuid.UUID(raw["base_from_operation"])))
    if receipt is None or receipt.status != "accepted":
        raise HTTPException(409, "PREDECESSOR_NOT_ACCEPTED")
    ref = str(
        mapped(db, owner_id, raw["entity_ref"].get("id") or raw["entity_ref"].get("local_ref"))
    )
    mapping = receipt.result.get("primary")
    if not mapping or mapping["id"] != ref or mapping["kind"] != raw["entity_type"]:
        raise HTTPException(409, "PREDECESSOR_ENTITY_MISMATCH")
    return mapping["revision"]


def validate_routing(raw):
    operation = raw["operation_type"]
    if operation in {"conflict.resolve", "operation.supersede"}:
        return
    expected_kind = "habit" if operation == "schedule.append" else operation.split(".")[0]
    if expected_kind not in MODELS_BY_KIND or raw["entity_type"] != expected_kind:
        raise ValueError("OPERATION_ENTITY_MISMATCH")
    reference = raw["entity_ref"].get("id") or raw["entity_ref"].get("local_ref")
    payload = raw["payload"]["command"]
    context = raw["payload"]["context"]
    if operation in {
        "vision.create",
        "vision.edit",
        "vision.archive",
        "cycle.edit",
        "cycle.start",
        "cycle.end",
        "cycle.archive",
        "goal.edit",
        "habit.edit",
        "habit.archive",
        "schedule.append",
        "activity.correct",
        "outcome.correct",
        "journal.save",
    }:
        if context["entity_id"] != reference:
            raise ValueError("OPERATION_CONTEXT_MISMATCH")
    if operation in {
        "cycle.create",
        "cycle.copy",
        "goal.create",
        "habit.create",
        "activity.record",
        "activity.extra",
        "activity.correct",
        "outcome.record",
        "outcome.correct",
        "goal.edit",
    }:
        if payload.get("id") != reference:
            raise ValueError("PAYLOAD_IDENTITY_MISMATCH")
    if operation.startswith("week."):
        expected = str(
            uuid.uuid5(service.NAMESPACE, f"{context['cycle_id']}:week:{context['week']}")
        )
        if reference != expected:
            raise ValueError("WEEK_IDENTITY_MISMATCH")
    if operation == "cycle.copy" and payload.get("source_cycle_id") != context["entity_id"]:
        raise ValueError("COPY_PARENT_MISMATCH")


def proposal_digest(db, owner_id, cycle, number, normalised=False):
    # Preserve B.2's lexical decimal representation, retained in immutable creation intents.
    result = []
    for item in service.proposed(db, cycle, number):
        data = jsonable_encoder(item, custom_encoder={Decimal: str})
        identifier = data.pop("id")
        schedule_id = data["schedule_id"]
        candidates = db.scalars(
            select(Submission).where(
                Submission.owner_id == owner_id,
                Submission.intent["operation_type"].astext.in_(["habit.create", "schedule.append"]),
            )
        )
        for submitted in candidates:
            command = submitted.intent["payload"]["command"]
            schedule = command.get("schedule", command)
            accepted = db.get(Receipt, (owner_id, submitted.operation_id))
            if schedule.get("id") == schedule_id and accepted and accepted.status == "accepted":
                data["target"] = schedule["target"]
                break
        data.update(
            cycle_id=str(cycle.id),
            week_id=str(uuid.uuid5(service.NAMESPACE, f"{cycle.id}:week:{number}")),
        )
        if normalised:
            data["target"] = (
                format(Decimal(data["target"]), "f").rstrip("0").rstrip(".")
                if "." in data["target"]
                else data["target"]
            )
        result.append({"id": identifier, "data": data})
    return intent_digest(result)


def dispatch(db, user, device, raw, handlers, expected):
    operation = raw["operation_type"]
    payload = copy.deepcopy(raw["payload"]["command"])
    context = raw["payload"]["context"]
    identifier = mapped(db, user.id, context["entity_id"])
    cycle_id = mapped(db, user.id, context["cycle_id"])
    if operation == "cycle.copy":
        return copy_cycle(db, user, raw)
    if operation == "journal.save":
        kind = context["kind"]
        journal_schemas = {
            "morning": ("Morning", s.MorningSave),
            "evening": ("Evening", s.EveningSave),
            "note": ("DailyNote", s.NoteSave),
            "review": ("Review", s.ReviewSave),
            "retrospective": ("Retrospective", s.RetrospectiveSave),
        }
        if kind not in journal_schemas or set(payload) != {"data", "reason"}:
            raise ValueError("INVALID_JOURNAL")
        name, wrapper = journal_schemas[kind]
        validate_wire(name, payload["data"])
        if kind in {"morning", "evening", "note"}:
            payload["cycle_id"] = cycle_id
        model = wrapper.model_validate(payload)
        handler = handlers[kind]
    else:
        if operation not in ROUTES:
            raise ValueError("UNSUPPORTED_OPERATION")
        name, schema = ROUTES[operation]
        handler = handlers[name]
        if operation == "week.confirm":
            normalised = payload.get("proposal_encoding") == "decimal-canonical-v1"
            if (
                set(payload)
                != {"one_offs", "number", "cycle_id", "proposal_digest"}
                | ({"proposal_encoding"} if normalised else set())
                or payload["number"] != context["week"]
                or payload["cycle_id"] != str(cycle_id)
            ):
                raise ValueError("INVALID_CONFIRMATION")
            cycle = service.cycle_for(db, cycle_id, user.id, write=True)
            if (
                proposal_digest(db, user.id, cycle, context["week"], normalised)
                != payload["proposal_digest"]
            ):
                raise HTTPException(409, "PROPOSED_COMMITMENTS_CHANGED")
            payload = {"one_offs": payload["one_offs"]}
        if schema:
            validate_wire(schema, payload)
            # Only declared relationship fields are translated, never arbitrary user strings.
            if "vision_id" in payload and payload["vision_id"]:
                payload["vision_id"] = str(mapped(db, user.id, payload["vision_id"]))
            model = MODELS[schema].model_validate(payload)
        else:
            if payload != {}:
                raise ValueError("INVALID_INPUT")
            model = None
    late = db.info.get("late_declaration")
    if late and model is not None and hasattr(model, "reason") and not model.reason:
        model.reason = late
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/internal-sync-dispatch",
        "headers": [(b"if-match", f'"{expected}"'.encode())],
    }
    available = {
        "payload": model,
        "identifier": identifier,
        "cycle_id": cycle_id,
        "number": context["week"],
        "day": date.fromisoformat(context["day"]) if context["day"] else None,
        "request": Request(scope),
        "response": Response(),
        "user": user,
        "db": db,
    }
    result = handler(**{key: available[key] for key in inspect.signature(handler).parameters})
    if operation in {"vision.create", "journal.save"} and "local_ref" in raw["entity_ref"]:
        canonical_id = result.id if isinstance(result, Vision) else uuid.UUID(result["id"])
        local_id = uuid.UUID(raw["entity_ref"]["local_ref"])
        alias = db.get(Alias, (user.id, device.id, local_id))
        if not alias:
            db.add(
                Alias(
                    owner_id=user.id,
                    device_id=device.id,
                    local_id=local_id,
                    canonical_id=canonical_id,
                    entity_type=raw["entity_type"],
                    creation_operation_id=uuid.UUID(raw["operation_id"]),
                )
            )
            db.flush()
        elif alias.canonical_id != canonical_id:
            raise HTTPException(409, "ALIAS_CONFLICT")
    return primary(db, user.id, raw)


def copy_cycle(db, user, raw):
    payload = raw["payload"]["command"]
    if set(payload) != {
        "id",
        "title",
        "mission",
        "start_date",
        "timezone",
        "identity",
        "color",
        "vision_id",
        "source_cycle_id",
        "manifest_digest",
        "manifest_parts",
    }:
        raise ValueError("INVALID_COPY")
    parts = payload["manifest_parts"]
    if not isinstance(parts, list) or len(parts) > 4 or len(parts) != len(set(parts)):
        raise ValueError("INVALID_MANIFEST_PARTS")
    entries = []
    for index, part in enumerate(parts):
        submission = db.get(Submission, (user.id, uuid.UUID(part)))
        receipt = db.get(Receipt, (user.id, uuid.UUID(part)))
        if not submission or not receipt or receipt.status != "accepted":
            raise HTTPException(409, "MANIFEST_INCOMPLETE")
        command = submission.intent["payload"]["command"]
        if (
            submission.intent["operation_type"] != "cycle.copy.manifest"
            or command["copy_id"] != raw["operation_id"]
            or command["index"] != index
        ):
            raise ValueError("MANIFEST_PART_MISMATCH")
        entries.extend(command["entries"])
    if len(entries) > 100 or intent_digest(entries) != payload["manifest_digest"]:
        raise ValueError("MANIFEST_DIGEST_MISMATCH")
    source = service.cycle_for(db, uuid.UUID(payload["source_cycle_id"]), user.id)
    if source.status != "archived":
        raise HTTPException(409, "COPY_REQUIRES_ARCHIVE")
    definition = {
        k: v
        for k, v in payload.items()
        if k not in {"source_cycle_id", "manifest_digest", "manifest_parts"}
    }
    validate_wire("NewCycle", definition)
    if definition.get("vision_id"):
        definition["vision_id"] = str(mapped(db, user.id, definition["vision_id"]))
    destination = service.create_cycle(db, user.id, s.NewCycle.model_validate(definition))
    goals, seen = {}, set()
    for entry in entries:
        if set(entry) != {"source", "goal", "habit", "schedule"}:
            raise ValueError("INVALID_MANIFEST_ENTRY")
        old = service.owned(db, m.Habit, uuid.UUID(entry["source"]), user.id)
        if old.cycle_id != source.id or old.id in seen:
            raise ValueError("INVALID_MANIFEST_RELATIONSHIP")
        seen.add(old.id)
        old_goal = service.owned(db, m.Goal, old.goal_id, user.id)
        goal_id = uuid.UUID(entry["goal"])
        if old.goal_id in goals and goals[old.goal_id] != goal_id:
            raise ValueError("MANIFEST_GOAL_MISMATCH")
        if old.goal_id not in goals:
            service.create_goal(
                db,
                destination,
                dict(
                    id=goal_id,
                    title=old_goal.title,
                    motivation=old_goal.motivation,
                    baseline=old_goal.baseline,
                    target=old_goal.target,
                    unit=old_goal.unit,
                    target_date=destination.end_date,
                ),
            )
            goals[old.goal_id] = goal_id
        schedule = db.scalar(
            select(m.Schedule)
            .where(m.Schedule.habit_id == old.id)
            .order_by(m.Schedule.effective_week.desc())
            .limit(1)
        )
        fields = {
            k: v for k, v in service.encoded(schedule).items() if k in s.ScheduleInput.model_fields
        }
        fields.update(id=entry["schedule"], effective_week=1, start_date=None, end_date=None)
        new = s.HabitInput(
            id=entry["habit"],
            goal_id=goal_id,
            title=old.title,
            note=old.note,
            schedule=s.ScheduleInput.model_validate(fields),
        )
        service.create_habit(db, destination, new)
    return destination
