"""Google signature validation and database-backed session/CSRF primitives."""

import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, Request
from google.auth.exceptions import GoogleAuthError, TransportError
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token
from sqlalchemy import case, delete
from sqlalchemy.dialects.postgresql import insert

from app.config import Settings
from app.models import RateLimit


def now():
    return datetime.now(UTC)


def random_token():
    return secrets.token_urlsafe(32)


def digest(settings: Settings, purpose: str, value: str) -> str:
    return hmac.new(
        settings.session_secret.get_secret_value().encode(),
        (purpose + ":" + value).encode(),
        hashlib.sha256,
    ).hexdigest()


def require_csrf(request: Request, settings: Settings, purpose: str, raw_cookie: str):
    expected = digest(settings, purpose, raw_cookie)
    supplied = request.headers.get("x-csrf-token", "")
    if not raw_cookie or not hmac.compare_digest(expected, supplied):
        raise HTTPException(403, "CSRF validation failed")


class BoundedGoogleRequest(GoogleRequest):
    def __call__(self, *args, **kwargs):
        kwargs["timeout"] = 5
        return super().__call__(*args, **kwargs)


def verify_google(credential: str, settings: Settings) -> dict:
    try:
        claims = id_token.verify_oauth2_token(
            credential, BoundedGoogleRequest(), audience=settings.google_client_id
        )
    except TransportError:
        raise HTTPException(503, "Identity provider unavailable; request a new challenge") from None
    except (ValueError, TypeError, KeyError, GoogleAuthError):
        raise HTTPException(401, "Invalid Google identity") from None
    if claims.get("iss") not in {"accounts.google.com", "https://accounts.google.com"}:
        raise HTTPException(401, "Invalid Google identity")
    if claims.get("azp", settings.google_client_id) != settings.google_client_id:
        raise HTTPException(401, "Invalid Google authorised party")
    # Do not identify owners by mutable email, or by database insertion order.
    if claims.get("sub") != settings.owner_google_sub.get_secret_value():
        raise HTTPException(403, "This identity is not authorised")
    return claims


def rate_limit(db, settings: Settings, category: str, identifier: str, limit: int, units: int = 1):
    if not 0 <= units <= 20:
        raise ValueError("Invalid rate accounting units")
    if units == 0:
        return
    current = now()
    cutoff = current - timedelta(seconds=60)
    key = digest(settings, "rate:" + category, identifier)
    statement = insert(RateLimit).values(bucket_hash=key, window_start=current, count=units)
    statement = statement.on_conflict_do_update(
        index_elements=[RateLimit.bucket_hash],
        set_={
            "count": case((RateLimit.window_start <= cutoff, units), else_=RateLimit.count + units),
            "window_start": case(
                (RateLimit.window_start <= cutoff, current), else_=RateLimit.window_start
            ),
        },
    ).returning(RateLimit.count)
    count = db.execute(statement).scalar_one()
    db.execute(delete(RateLimit).where(RateLimit.window_start < current - timedelta(days=1)))
    db.commit()  # Failed authentication attempts must still consume their rate limit.
    if count > limit:
        raise HTTPException(429, "Too many requests", headers={"Retry-After": "60"})
