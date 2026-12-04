"""Durable immutable intent receipts and savepoint-isolated authoritative execution."""

import uuid

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.domain_models import Audit
from app.domain_service import encoded
from app.models import VisionRevision
from app.offline_contracts import intent_digest
from app.sync_dispatch import base_revision, dispatch, primary, validate_routing
from app.sync_models import Adoption, Alias, Conflict, Receipt, Resolution, Submission
from app.sync_publication import event_body, metadata_events, publish
from app.sync_schemas import checked_intent


def result(receipt):
    return {
        "operation_id": str(receipt.operation_id),
        "digest": receipt.intent_sha256,
        "status": receipt.status,
        "result": receipt.result,
    }


def authorise(db, user, device, raw, hash_value):
    if raw["origin_device_id"] == str(device.id) and raw["enrolment_state"] == "bound":
        return
    adoption = db.get(Adoption, (user.id, uuid.UUID(raw["operation_id"]), device.id))
    if (
        not adoption
        or adoption.intent_sha256 != hash_value
        or (
            raw["origin_device_id"] is not None
            and str(adoption.source_device_id) != raw["origin_device_id"]
        )
    ):
        raise HTTPException(403, "OPERATION_ADOPTION_REQUIRED")
    submitted = db.get(Submission, (user.id, uuid.UUID(raw["operation_id"])))
    if (
        submitted
        and submitted.actor_device_id != device.id
        and adoption.source_device_id != submitted.actor_device_id
    ):
        raise HTTPException(403, "RESTORED_OPERATION_ADOPTION_REQUIRED")


def dependencies(db, owner_id, raw):
    """Terminal receipts are traversal cuts; long accepted histories cost only direct references."""
    blocked, visiting, complete = [], set(), set()
    root = raw["operation_id"]

    def visit(identifier):
        if identifier in visiting or identifier == root:
            raise ValueError("DEPENDENCY_CYCLE")
        if identifier in complete:
            return
        complete.add(identifier)
        if len(complete) > 100:
            raise ValueError("DEPENDENCY_TRAVERSAL_BOUND")
        receipt = db.get(Receipt, (owner_id, uuid.UUID(identifier)))
        if receipt:
            if receipt.status != "accepted":
                blocked.append(identifier)
            return
        blocked.append(identifier)
        submission = db.get(Submission, (owner_id, uuid.UUID(identifier)))
        if submission:
            visiting.add(identifier)
            for child in submission.intent["depends_on"]:
                visit(child)
            visiting.remove(identifier)

    for dep in raw["depends_on"]:
        visit(dep)
    return sorted(set(blocked))


def receipt(db, user, raw, status, body):
    submitted = db.get(Submission, (user.id, uuid.UUID(raw["operation_id"])))
    body = dict(body, server_received_at=submitted.received_at.isoformat())
    entry = Receipt(
        owner_id=user.id,
        operation_id=uuid.UUID(raw["operation_id"]),
        intent_sha256=intent_digest(raw),
        status=status,
        result=body,
    )
    db.add(entry)
    db.flush()
    return result(entry)


def conflict(db, user, raw, reason, expected):
    current = primary(db, user.id, raw)
    original = None
    if current and expected:
        if raw["entity_type"] == "vision":
            original = db.get(VisionRevision, (current.id, expected))
        else:
            original = db.scalar(
                select(Audit).where(
                    Audit.owner_id == user.id,
                    Audit.entity_id == current.id,
                    Audit.revision == expected,
                )
            )
    versions = {
        "base": encoded(original) if original else None,
        "base_revision": expected,
        "local_intent": raw,
        "server": event_body(current) if current else None,
        "dependencies": raw["depends_on"],
    }
    row = Conflict(
        owner_id=user.id,
        operation_id=uuid.UUID(raw["operation_id"]),
        reason=reason,
        versions=versions,
    )
    db.add(row)
    db.flush()
    return receipt(
        db,
        user,
        raw,
        "conflict",
        {"code": reason, "conflict_id": str(row.id), "children": "preserve_blocked"},
    )


def process(db, user, device, raw, handlers):
    checked_intent(raw)
    op = uuid.UUID(raw["operation_id"])
    hash_value = intent_digest(raw)
    authorise(db, user, device, raw, hash_value)
    existing = db.get(Submission, (user.id, op))
    if existing and existing.intent_sha256 != hash_value:
        raise HTTPException(409, "OPERATION_UUID_REUSED")
    terminal = db.get(Receipt, (user.id, op))
    if terminal:
        return result(terminal)
    if not existing:
        existing = Submission(
            owner_id=user.id,
            operation_id=op,
            actor_device_id=device.id,
            intent_sha256=hash_value,
            intent=raw,
        )
        db.add(existing)
        db.flush()
    kind = raw["operation_type"]
    if kind == "late.declare":
        command = raw["payload"]["command"]
        if (
            set(command)
            != {
                "supplements_operation_id",
                "reason",
                "original_intent_digest",
                "reconciliation_required",
            }
            or command["reconciliation_required"] is not True
        ):
            return receipt(db, user, raw, "rejected", {"code": "INVALID_DECLARATION"})
        try:
            original_id = uuid.UUID(command["supplements_operation_id"])
        except (ValueError, TypeError):
            return receipt(db, user, raw, "rejected", {"code": "INVALID_DECLARATION"})
        original = db.get(Submission, (user.id, original_id))
        if not original:
            return {
                "operation_id": str(op),
                "digest": hash_value,
                "status": "blocked",
                "result": {"blocked_by": [str(original_id)]},
            }
        authorise(db, user, device, original.intent, original.intent_sha256)
        why = command["reason"]
        if (
            original.intent_sha256 != command["original_intent_digest"]
            or not isinstance(why, str)
            or not why.strip()
            or len(why) > 1000
            or raw["payload"]["late_offline_declaration"] != why
        ):
            return receipt(db, user, raw, "rejected", {"code": "INVALID_DECLARATION"})
        db.add(
            Resolution(
                owner_id=user.id,
                operation_id=op,
                original_operation_id=original_id,
                actor_device_id=device.id,
                action="late_declaration",
                evidence={
                    "reason": why,
                    "client_recorded_at": raw["client_recorded_at"],
                    "client_time_trusted": False,
                    "original_digest": original.intent_sha256,
                },
            )
        )
        db.flush()
        group, _ = publish(db, op, device.id, metadata_events(db, user.id, op))
        return receipt(
            db,
            user,
            raw,
            "accepted",
            {"group": group_ref(group), "primary": None, "original_receipt_unchanged": True},
        )
    try:
        blocked = dependencies(db, user.id, raw)
    except ValueError as exc:
        return receipt(db, user, raw, "rejected", {"code": str(exc)})
    if blocked:
        return {
            "operation_id": str(op),
            "digest": hash_value,
            "status": "blocked",
            "result": {"blocked_by": blocked},
        }
    if kind == "dependency.join":
        command = raw["payload"]["command"]
        if set(command) != {"dependencies"} or command["dependencies"] != raw["depends_on"]:
            return receipt(db, user, raw, "rejected", {"code": "INVALID_DEPENDENCY_JOIN"})
        return receipt(
            db,
            user,
            raw,
            "accepted",
            {"group": None, "primary": None, "dependencies_satisfied": True},
        )
    if kind == "cycle.copy.manifest":
        command = raw["payload"]["command"]
        valid = (
            set(command) == {"copy_id", "index", "entries"}
            and type(command["index"]) is int
            and 0 <= command["index"] < 4
            and isinstance(command["entries"], list)
            and 1 <= len(command["entries"]) <= 30
        )
        try:
            if not valid or op != uuid.uuid5(
                uuid.UUID("103a989a-5338-4c7d-8499-09e1ecdd762f"),
                f"{command['copy_id']}:manifest:{command['index']}",
            ):
                raise ValueError()
            uuid.UUID(command["copy_id"])
            for item in command["entries"]:
                if set(item) != {"source", "goal", "habit", "schedule"}:
                    raise ValueError()
                for value in item.values():
                    uuid.UUID(value)
        except (ValueError, KeyError, TypeError):
            return receipt(db, user, raw, "rejected", {"code": "INVALID_MANIFEST_PART"})
        return receipt(
            db, user, raw, "accepted", {"group": None, "primary": None, "manifest_staged": True}
        )
    expected = 0
    try:
        validate_routing(raw)
        expected = base_revision(db, user.id, raw)
        row = primary(db, user.id, raw)
        if (row.revision if row else 0) != expected:
            return conflict(db, user, raw, "REVISION_CONFLICT", expected)
    except HTTPException:
        return receipt(db, user, raw, "rejected", {"code": "INVALID_ENTITY_BASE"})
    except ValueError:
        return receipt(db, user, raw, "rejected", {"code": "INVALID_OPERATION_ROUTING"})
    late = raw["payload"]["late_offline_declaration"]
    if not late:
        declaration = db.scalar(
            select(Resolution)
            .where(
                Resolution.owner_id == user.id,
                Resolution.original_operation_id == op,
                Resolution.action == "late_declaration",
            )
            .order_by(Resolution.received_at, Resolution.operation_id)
            .limit(1)
        )
        late = declaration.evidence["reason"] if declaration else None
    db.info["sync_dispatch"] = True
    db.info["late_declaration"] = late
    try:
        with db.begin_nested():
            resolving = kind in {"conflict.resolve", "operation.supersede"}
            row = (
                resolve(db, user, device, raw, handlers, expected)
                if resolving
                else dispatch(db, user, device, raw, handlers, expected)
            )
            if row is None:
                raise ValueError("MISSING_PRIMARY_RESULT")
            if late and not resolving:
                db.add(
                    Resolution(
                        owner_id=user.id,
                        operation_id=op,
                        original_operation_id=op,
                        actor_device_id=device.id,
                        action="late_application",
                        evidence={
                            "reason": late,
                            "client_recorded_at": raw["client_recorded_at"],
                            "client_time_trusted": False,
                        },
                    )
                )
            db.flush()
            extras = metadata_events(db, user.id, op)
            if resolving and raw["payload"]["command"]["action"] in {"keep_server", "retain_draft"}:
                extras.append(event_body(row))
            group, _ = publish(db, op, device.id, extras)
            body = {
                "primary": {
                    "id": str(row.id),
                    "local_id": raw["entity_ref"].get("local_ref"),
                    "kind": raw["entity_type"],
                    "revision": row.revision,
                },
                "group": group_ref(group),
                "resolution": raw["payload"]["command"]["action"] if resolving else None,
            }
            accepted = receipt(db, user, raw, "accepted", body)
        return accepted
    except (HTTPException, ValidationError, ValueError, IntegrityError) as exc:
        db.info["changes"] = set()
        if isinstance(exc, HTTPException) and exc.status_code >= 500:
            raise
        if (
            isinstance(exc, HTTPException)
            and str(exc.detail)
            in {
                "Schedule changes begin at a future cycle-week boundary",
                "A plan must be confirmed before or on its first day",
                "Backdated records and corrections require a reason",
            }
            and not late
        ):
            return {
                "operation_id": str(op),
                "digest": hash_value,
                "status": "awaiting_declaration",
                "result": {"code": "LATE_DECLARATION_REQUIRED"},
            }
        if (
            isinstance(exc, IntegrityError)
            or isinstance(exc, HTTPException)
            and exc.status_code == 409
        ):
            return conflict(db, user, raw, "AUTHORITATIVE_DOMAIN_CONFLICT", expected)
        return receipt(db, user, raw, "rejected", {"code": "INVALID_DOMAIN_INPUT"})
    finally:
        db.info.pop("sync_dispatch", None)
        db.info.pop("late_declaration", None)


def group_ref(group):
    return (
        {
            "epoch": str(group.stream_epoch),
            "seq": group.seq,
            "count": group.event_count,
            "digest": group.digest,
        }
        if group
        else None
    )


def resolve(db, user, device, raw, handlers, expected):
    command = raw["payload"]["command"]
    if set(command) != {
        "original_operation_id",
        "conflict_id",
        "observed_revision",
        "action",
        "reason",
        "children",
        "replacement",
    }:
        raise ValueError("INVALID_RESOLUTION")
    if (
        command["children"] != "preserve_blocked"
        or command["observed_revision"] != expected
        or command["action"] not in {"keep_local", "keep_server", "retain_draft"}
        or not isinstance(command["reason"], str)
        or not command["reason"].strip()
        or len(command["reason"]) > 1000
    ):
        raise ValueError("INVALID_RESOLUTION")
    original_id = uuid.UUID(command["original_operation_id"])
    original = db.get(Submission, (user.id, original_id))
    if not original or original.operation_id == uuid.UUID(raw["operation_id"]):
        raise ValueError("ORIGINAL_REQUIRED")
    authorise(db, user, device, original.intent, original.intent_sha256)
    original_receipt = db.get(Receipt, (user.id, original_id))
    if original_receipt and original_receipt.status == "accepted":
        raise HTTPException(409, "ACCEPTED_INTENT_CANNOT_BE_SUPERSEDED")
    if original.intent["operation_type"] in {
        "conflict.resolve",
        "operation.supersede",
        "late.declare",
        "cycle.copy.manifest",
    }:
        raise ValueError("RESOLVE_ORIGINAL_DOMAIN_INTENT")
    if (
        raw["entity_type"] != original.intent["entity_type"]
        or raw["entity_ref"] != original.intent["entity_ref"]
    ):
        raise ValueError("RESOLUTION_ENTITY_MISMATCH")
    conflicting = None
    if command["conflict_id"]:
        conflicting = db.get(Conflict, (user.id, uuid.UUID(command["conflict_id"])))
        if (
            not conflicting
            or conflicting.operation_id != original_id
            or conflicting.resolution_operation_id
        ):
            raise HTTPException(409, "CONFLICT_ALREADY_RESOLVED_OR_MISSING")
    elif raw["operation_type"] == "conflict.resolve":
        raise ValueError("CONFLICT_REQUIRED")
    if original_receipt is None:
        receipt(
            db,
            user,
            original.intent,
            "rejected",
            {"code": "EXPLICITLY_SUPERSEDED", "superseded_by": raw["operation_id"]},
        )
    if command["action"] == "keep_local":
        # The new immutable envelope binds the replacement; original intent/receipt never changes.
        effective = dict(raw)
        effective["operation_type"] = original.intent["operation_type"]
        effective["payload"] = dict(
            raw["payload"],
            command=command["replacement"],
            context=original.intent["payload"]["context"],
        )
        row = dispatch(db, user, device, effective, handlers, expected)
    else:
        if command["replacement"] is not None:
            raise ValueError("UNEXPECTED_REPLACEMENT")
        row = primary(db, user.id, original.intent)
        if row is None:
            raise ValueError("NO_SERVER_RECORD_TO_KEEP")
        if "local_ref" in raw["entity_ref"]:
            local_id = uuid.UUID(raw["entity_ref"]["local_ref"])
            alias = db.get(Alias, (user.id, device.id, local_id))
            if alias is None:
                db.add(
                    Alias(
                        owner_id=user.id,
                        device_id=device.id,
                        local_id=local_id,
                        canonical_id=row.id,
                        entity_type=raw["entity_type"],
                        creation_operation_id=uuid.UUID(raw["operation_id"]),
                    )
                )
            elif alias.canonical_id != row.id:
                raise HTTPException(409, "ALIAS_CONFLICT")
    db.add(
        Resolution(
            owner_id=user.id,
            operation_id=uuid.UUID(raw["operation_id"]),
            original_operation_id=original_id,
            actor_device_id=device.id,
            action=command["action"],
            evidence={
                "reason": command["reason"],
                "observed_revision": expected,
                "original_digest": original.intent_sha256,
                "children": "preserve_blocked",
                "client_recorded_at": raw["client_recorded_at"],
                "client_time_trusted": False,
            },
        )
    )
    if conflicting:
        conflicting.resolution_operation_id = uuid.UUID(raw["operation_id"])
    return row
