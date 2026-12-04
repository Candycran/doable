"""Authorised sync transport. HTTP cookies and device credentials are both required."""

import hmac
import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import delete, func, select, update

from app.models import AuthSession
from app.offline_contracts import canonical, intent_digest
from app.security import digest, now, random_token, rate_limit
from app.sync_models import (
    Adoption,
    Bootstrap,
    BootstrapItem,
    ChangeEvent,
    ChangeGroup,
    Conflict,
    Device,
    OwnerState,
    Receipt,
    Submission,
)
from app.sync_publication import begin, snapshot_events
from app.sync_schemas import Adopt, Empty, Push, ReceiptQuery, Resolve, Supersede
from app.sync_transport import bounded_page, cursor, token, untoken


def router(owner, database, settings, handlers):
    api = APIRouter(prefix="/api/v1/sync", dependencies=[Depends(owner)])

    def session(db, request, user, recent=False):
        row = db.get(AuthSession, request.state.session_hash, populate_existing=True)
        if not row or row.user_id != user.id or row.revoked_at or row.expires_at <= now():
            raise HTTPException(401, "AUTHENTICATION_REQUIRED")
        if recent and now() - row.created_at > timedelta(minutes=5):
            raise HTTPException(401, "RECENT_AUTHENTICATION_REQUIRED")
        return row

    def credential(db, request, user, bound=True):
        try:
            device_id = uuid.UUID(request.headers.get("x-doable-device", ""))
        except ValueError:
            raise HTTPException(403, "DEVICE_AUTHENTICATION_REQUIRED") from None
        secret = request.headers.get("x-doable-device-secret", "")
        device = db.get(Device, device_id, populate_existing=True)
        if (
            not device
            or device.owner_id != user.id
            or device.revoked_at
            or len(secret) != 43
            or not hmac.compare_digest(device.secret_hash, digest(settings, "device", secret))
        ):
            raise HTTPException(403, "DEVICE_AUTHENTICATION_REQUIRED")
        auth = session(db, request, user)
        if bound and auth.device_id != device.id:
            raise HTTPException(403, "DEVICE_SESSION_BINDING_REQUIRED")
        return device

    def access(request: Request, user=Depends(owner), db=Depends(database)):
        device = credential(db, request, user)
        rate_limit(db, settings, "sync-owner", str(user.id), settings.sync_owner_rate_limit)
        rate_limit(db, settings, "sync-device", str(device.id), settings.sync_device_rate_limit)
        # Rate accounting ends its own transactions. Recheck after it.
        return credential(db, request, user)

    def mutation(db, request, user, count=1, device=None, recent=False):
        rate_limit(db, settings, "mutation", str(user.id), settings.mutation_rate_limit, count)
        begin(db, user.id)
        session(db, request, user, recent)
        if device is not None:
            credential(db, request, user)

    @api.post("/devices", status_code=201)
    def enrol(payload: Empty, request: Request, user=Depends(owner), db=Depends(database)):
        mutation(db, request, user, recent=True)
        auth = session(db, request, user, True)
        if auth.device_id is not None:
            raise HTTPException(409, "SESSION_ALREADY_BOUND")
        secret = random_token()
        device = Device(owner_id=user.id, secret_hash=digest(settings, "device", secret))
        db.add(device)
        db.flush()
        auth.device_id = device.id
        result = {
            "protocol_version": 1,
            "owner_id": str(user.id),
            "device_id": str(device.id),
            "device_secret": secret,
        }
        db.commit()
        return result

    @api.post("/devices/resume")
    def resume(payload: Empty, request: Request, user=Depends(owner), db=Depends(database)):
        credential(db, request, user, bound=False)
        mutation(db, request, user, recent=True)
        device = credential(db, request, user, bound=False)
        auth = session(db, request, user, True)
        if auth.device_id not in {None, device.id}:
            raise HTTPException(409, "SESSION_ALREADY_BOUND")
        auth.device_id = device.id
        db.commit()
        return {"device_id": str(device.id), "owner_id": str(user.id)}

    @api.post("/devices/{identifier}/revoke")
    def revoke(
        identifier: uuid.UUID,
        payload: Empty,
        request: Request,
        device=Depends(access),
        user=Depends(owner),
        db=Depends(database),
    ):
        mutation(db, request, user, device=device, recent=True)
        target = db.get(Device, identifier)
        if not target or target.owner_id != user.id:
            raise HTTPException(404, "DEVICE_NOT_FOUND")
        target.revoked_at = target.revoked_at or now()
        db.execute(
            update(AuthSession)
            .where(
                AuthSession.user_id == user.id,
                AuthSession.device_id == target.id,
                AuthSession.revoked_at.is_(None),
            )
            .values(revoked_at=now())
        )
        db.commit()
        return {"device_id": str(target.id), "revoked": True, "offline_erasure": False}

    @api.get("/status")
    def status(device=Depends(access), user=Depends(owner), db=Depends(database)):
        state = db.get(OwnerState, user.id)
        return {
            "protocol_version": 1,
            "record_schema_version": 1,
            "owner_id": str(user.id),
            "device_id": str(device.id),
            "stream_epoch": str(state.stream_epoch),
            "informational_watermark": state.committed_seq,
        }

    @api.post("/adoptions")
    def adopt(
        payload: Adopt,
        request: Request,
        device=Depends(access),
        user=Depends(owner),
        db=Depends(database),
    ):
        mutation(db, request, user, len(payload.operations), device, recent=True)
        for item in payload.operations:
            source = uuid.UUID(item.source_device_id) if item.source_device_id else None
            if (item.provenance == "unbound") != (source is None):
                raise HTTPException(422, "INVALID_ADOPTION_PROVENANCE")
            if source:
                original = db.get(Device, source)
                if source == device.id or not original or original.owner_id != user.id:
                    raise HTTPException(403, "INVALID_ADOPTION_SOURCE")
            key = (user.id, uuid.UUID(item.operation_id), device.id)
            existing = db.get(Adoption, key)
            submission = db.get(Submission, key[:2])
            if submission and (
                submission.intent_sha256 != item.intent_sha256
                or (
                    submission.actor_device_id != device.id and submission.actor_device_id != source
                )
                or (
                    submission.intent["origin_device_id"] is not None
                    and submission.intent["origin_device_id"] != item.source_device_id
                )
            ):
                raise HTTPException(409, "ADOPTION_INTENT_MISMATCH")
            if existing:
                if (existing.intent_sha256, existing.provenance, existing.source_device_id) != (
                    item.intent_sha256,
                    item.provenance,
                    source,
                ):
                    raise HTTPException(409, "ADOPTION_INTENT_MISMATCH")
            else:
                db.add(
                    Adoption(
                        owner_id=user.id,
                        operation_id=key[1],
                        device_id=device.id,
                        source_device_id=source,
                        provenance=item.provenance,
                        intent_sha256=item.intent_sha256,
                        reason=payload.reason,
                    )
                )
        db.commit()
        return {"authorised_operation_ids": [p.operation_id for p in payload.operations]}

    def authorised_submission(db, user, device, operation_id):
        submission = db.get(Submission, (user.id, operation_id))
        if submission is None:
            return None
        adoption = db.get(Adoption, (user.id, operation_id, device.id))
        if submission.actor_device_id != device.id and not (
            adoption and adoption.intent_sha256 == submission.intent_sha256
        ):
            raise HTTPException(403, "OPERATION_ADOPTION_REQUIRED")
        return submission

    @api.post("/receipts/query")
    def receipts(
        payload: ReceiptQuery, device=Depends(access), user=Depends(owner), db=Depends(database)
    ):
        result = []
        for value in payload.operation_ids:
            op = uuid.UUID(value)
            submission = authorised_submission(db, user, device, op)
            receipt = db.get(Receipt, (user.id, op)) if submission else None
            result.append(
                {
                    "operation_id": value,
                    "status": receipt.status if receipt else "pending" if submission else "unknown",
                    "digest": submission.intent_sha256 if submission else None,
                    "result": receipt.result if receipt else None,
                }
            )
        return {"receipts": result}

    @api.post("/push")
    def push(
        payload: Push,
        request: Request,
        device=Depends(access),
        user=Depends(owner),
        db=Depends(database),
    ):
        from app.sync_operations import process

        attempts = 0
        for raw in payload.operations:
            terminal = db.get(Receipt, (user.id, uuid.UUID(raw["operation_id"])))
            attempts += terminal is None or terminal.intent_sha256 != intent_digest(raw)
        # All attempted operations consume units before entering any publication transaction.
        rate_limit(db, settings, "mutation", str(user.id), settings.mutation_rate_limit, attempts)
        results = []
        for raw in payload.operations:
            begin(db, user.id)
            credential(db, request, user)
            result = process(db, user, device, raw, handlers)
            db.commit()
            results.append(result)
        return {"receipts": results}

    @api.post("/bootstrap")
    def bootstrap(
        payload: Empty,
        request: Request,
        device=Depends(access),
        user=Depends(owner),
        db=Depends(database),
    ):
        mutation(db, request, user, device=device)
        state = db.info["owner_state"]
        expired = select(Bootstrap.id).where(
            Bootstrap.owner_id == user.id, Bootstrap.expires_at <= now()
        )
        db.execute(
            delete(BootstrapItem).where(
                BootstrapItem.owner_id == user.id, BootstrapItem.snapshot_id.in_(expired)
            )
        )
        db.execute(
            delete(Bootstrap).where(Bootstrap.owner_id == user.id, Bootstrap.expires_at <= now())
        )
        if (
            db.scalar(
                select(func.count()).select_from(Bootstrap).where(Bootstrap.owner_id == user.id)
            )
            >= 3
        ):
            raise HTTPException(409, "BOOTSTRAP_SESSION_LIMIT")
        items = snapshot_events(db, user.id)
        job = Bootstrap(
            owner_id=user.id,
            device_id=device.id,
            stream_epoch=state.stream_epoch,
            cut_seq=state.committed_seq,
            item_count=len(items),
            byte_count=len(canonical(items).encode()),
            digest=intent_digest(items),
            expires_at=now() + timedelta(hours=1),
        )
        db.add(job)
        db.flush()
        db.add_all(
            [
                BootstrapItem(owner_id=user.id, snapshot_id=job.id, item_index=i, body=e)
                for i, e in enumerate(items)
            ]
        )
        body = {
            "owner": str(user.id),
            "device": str(device.id),
            "snapshot": str(job.id),
            "index": 0,
            "expires": int(job.expires_at.timestamp()),
        }
        result = {
            "snapshot_id": str(job.id),
            "owner_id": str(user.id),
            "stream_epoch": str(job.stream_epoch),
            "cut_seq": job.cut_seq,
            "count": job.item_count,
            "byte_count": job.byte_count,
            "digest": job.digest,
            "page_token": token(settings, "snapshot", body),
            "cut_cursor": cursor(settings, user.id, device.id, job.stream_epoch, job.cut_seq),
        }
        db.commit()
        return result

    @api.post("/bootstrap/{identifier}/cancel")
    def cancel_bootstrap(
        identifier: uuid.UUID,
        payload: Empty,
        request: Request,
        device=Depends(access),
        user=Depends(owner),
        db=Depends(database),
    ):
        mutation(db, request, user, device=device)
        job = db.get(Bootstrap, (user.id, identifier))
        if not job or job.device_id != device.id:
            raise HTTPException(404, "SNAPSHOT_NOT_FOUND")
        job.expires_at = now()
        db.commit()
        return {"cancelled": True, "local_data_erased": False}

    @api.get("/bootstrap/page")
    def snapshot_page(
        page_token: str = Query(max_length=2048),
        device=Depends(access),
        user=Depends(owner),
        db=Depends(database),
    ):
        body = untoken(settings, "snapshot", page_token, user.id, device.id)
        job = db.get(Bootstrap, (user.id, uuid.UUID(body["snapshot"])))
        if not job or job.device_id != device.id or job.expires_at <= now():
            raise HTTPException(409, "SNAPSHOT_EXPIRED")
        rows = list(
            db.scalars(
                select(BootstrapItem)
                .where(
                    BootstrapItem.owner_id == user.id,
                    BootstrapItem.snapshot_id == job.id,
                    BootstrapItem.item_index >= body["index"],
                )
                .order_by(BootstrapItem.item_index)
                .limit(64)
            )
        )
        items = bounded_page([r.body for r in rows])
        body["index"] += len(items)
        return {
            "snapshot_id": str(job.id),
            "start": body["index"] - len(items),
            "items": items,
            "next_page": token(settings, "snapshot", body)
            if body["index"] < job.item_count
            else None,
        }

    @api.get("/pull")
    def pull(
        applied_cursor: str = Query(max_length=2048),
        continuation: str | None = Query(None, max_length=2048),
        device=Depends(access),
        user=Depends(owner),
        db=Depends(database),
    ):
        cut = untoken(settings, "cursor", applied_cursor, user.id, device.id)
        state = db.get(OwnerState, user.id)
        if cut["epoch"] != str(state.stream_epoch):
            raise HTTPException(409, "RESNAPSHOT_REQUIRED")
        if cut["seq"] > state.committed_seq:
            raise HTTPException(409, "INVALID_CURSOR")
        seq, index = cut["seq"] + 1, 0
        if continuation:
            page = untoken(settings, "changes", continuation, user.id, device.id)
            if page["epoch"] != cut["epoch"] or page["seq"] != seq:
                raise HTTPException(409, "CONTINUATION_CURSOR_MISMATCH")
            index = page["index"]
        group = db.get(ChangeGroup, (user.id, state.stream_epoch, seq))
        if not group:
            return {"group": None, "informational_watermark": state.committed_seq}
        rows = list(
            db.scalars(
                select(ChangeEvent)
                .where(
                    ChangeEvent.owner_id == user.id,
                    ChangeEvent.stream_epoch == state.stream_epoch,
                    ChangeEvent.seq == seq,
                    ChangeEvent.event_index >= index,
                )
                .order_by(ChangeEvent.event_index)
                .limit(64)
            )
        )
        items = bounded_page([r.body for r in rows])
        end = index + len(items)
        page = {
            "owner": str(user.id),
            "device": str(device.id),
            "epoch": cut["epoch"],
            "seq": seq,
            "index": end,
            "expires": int((now() + timedelta(hours=1)).timestamp()),
        }
        return {
            "group": {
                "seq": seq,
                "epoch": cut["epoch"],
                "count": group.event_count,
                "digest": group.digest,
                "operation_id": str(group.operation_id) if group.operation_id else None,
            },
            "start": index,
            "items": items,
            "continuation": token(settings, "changes", page) if end < group.event_count else None,
            "completed_cursor": cursor(settings, user.id, device.id, state.stream_epoch, seq)
            if end == group.event_count
            else None,
        }

    @api.get("/receipts/{identifier}/events")
    def receipt_events(
        identifier: uuid.UUID,
        continuation: str | None = Query(None, max_length=2048),
        device=Depends(access),
        user=Depends(owner),
        db=Depends(database),
    ):
        submission = authorised_submission(db, user, device, identifier)
        receipt = db.get(Receipt, (user.id, identifier)) if submission else None
        if not receipt or receipt.status != "accepted":
            raise HTTPException(404, "ACCEPTED_RECEIPT_REQUIRED")
        reference = receipt.result.get("group")
        if not reference:
            return {"group": None, "items": [], "start": 0, "continuation": None}
        index = 0
        if continuation:
            page = untoken(settings, "receipt-events", continuation, user.id, device.id)
            if page["operation"] != str(identifier):
                raise HTTPException(409, "RECEIPT_PAGE_MISMATCH")
            index = page["index"]
        rows = list(
            db.scalars(
                select(ChangeEvent)
                .where(
                    ChangeEvent.owner_id == user.id,
                    ChangeEvent.stream_epoch == uuid.UUID(reference["epoch"]),
                    ChangeEvent.seq == reference["seq"],
                    ChangeEvent.event_index >= index,
                )
                .order_by(ChangeEvent.event_index)
                .limit(64)
            )
        )
        items = bounded_page([r.body for r in rows])
        end = index + len(items)
        page = {
            "owner": str(user.id),
            "device": str(device.id),
            "operation": str(identifier),
            "index": end,
            "expires": int((now() + timedelta(hours=1)).timestamp()),
        }
        return {
            "group": reference,
            "start": index,
            "items": items,
            "continuation": token(settings, "receipt-events", page)
            if end < reference["count"]
            else None,
        }

    @api.get("/conflicts/{identifier}")
    def read_conflict(
        identifier: uuid.UUID, device=Depends(access), user=Depends(owner), db=Depends(database)
    ):
        row = db.get(Conflict, (user.id, identifier))
        if row is None:
            raise HTTPException(404, "CONFLICT_NOT_FOUND")
        authorised_submission(db, user, device, row.operation_id)
        return {
            "id": str(row.id),
            "operation_id": str(row.operation_id),
            "reason": row.reason,
            "versions": row.versions,
            "resolution_operation_id": str(row.resolution_operation_id)
            if row.resolution_operation_id
            else None,
        }

    @api.post("/conflicts/{identifier}/resolve")
    def resolve_conflict(
        identifier: uuid.UUID,
        payload: Resolve,
        request: Request,
        device=Depends(access),
        user=Depends(owner),
        db=Depends(database),
    ):
        command = payload.operation["payload"]["command"]
        if payload.operation["operation_type"] != "conflict.resolve" or any(
            command.get(k) != v
            for k, v in {
                "conflict_id": str(identifier),
                "observed_revision": payload.observed_revision,
                "action": payload.action,
                "reason": payload.reason,
                "children": payload.children,
            }.items()
        ):
            raise HTTPException(422, "RESOLUTION_ENVELOPE_MISMATCH")
        return push(
            Push(protocol_version=1, operations=[payload.operation]), request, device, user, db
        )

    @api.post("/operations/supersede")
    def supersede(
        payload: Supersede,
        request: Request,
        device=Depends(access),
        user=Depends(owner),
        db=Depends(database),
    ):
        command = payload.operation["payload"]["command"]
        if payload.operation["operation_type"] != "operation.supersede" or any(
            command.get(k) != v
            for k, v in {
                "original_operation_id": payload.original_operation_id,
                "reason": payload.reason,
                "children": payload.children,
            }.items()
        ):
            raise HTTPException(422, "SUPERSESSION_ENVELOPE_MISMATCH")
        return push(
            Push(protocol_version=1, operations=[payload.operation]), request, device, user, db
        )

    return api
