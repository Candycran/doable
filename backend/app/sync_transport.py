"""Owner/device-bound, authenticated pagination; tokens never contain private record values."""

import base64
import hmac
import json

from fastapi import HTTPException

from app.offline_contracts import canonical
from app.security import digest, now


def token(settings, purpose, body):
    raw = base64.urlsafe_b64encode(canonical(body).encode()).decode().rstrip("=")
    return raw + "." + digest(settings, "sync-token:" + purpose, raw)


def untoken(settings, purpose, value, owner_id, device_id):
    try:
        if len(value) > 2048:
            raise ValueError()
        raw, signature = value.split(".")
        if not hmac.compare_digest(signature, digest(settings, "sync-token:" + purpose, raw)):
            raise ValueError()
        body = json.loads(base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)))
        if body["owner"] != str(owner_id) or body["device"] != str(device_id):
            raise ValueError()
        if body.get("expires", int(now().timestamp()) + 1) <= int(now().timestamp()):
            raise ValueError()
        return body
    except (ValueError, KeyError, TypeError):
        raise HTTPException(409, "INVALID_OR_EXPIRED_SYNC_TOKEN") from None


def cursor(settings, owner_id, device_id, epoch, seq):
    return token(
        settings,
        "cursor",
        {"owner": str(owner_id), "device": str(device_id), "epoch": str(epoch), "seq": seq},
    )


def bounded_page(rows):
    """Keep framing headroom inside 256 KiB. A single event is separately bounded at 64 KiB."""
    result, size = [], 8192
    for row in rows:
        item_size = len(canonical(row).encode()) + 1
        if size + item_size > 256 * 1024 or len(result) == 64:
            break
        result.append(row)
        size += item_size
    if not result and rows:
        raise HTTPException(422, "SYNC_PAGE_ITEM_TOO_LARGE")
    return result
