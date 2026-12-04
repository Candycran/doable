"""Phase 01 API. Start with uvicorn app.main:create_app --factory."""

import hmac
import uuid
from contextlib import asynccontextmanager
from datetime import timedelta
from urllib.parse import urlsplit

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.config import Settings
from app.db import make_engine, session_for
from app.domain_api import router as domain_router
from app.models import AuthSession, LoginChallenge, User, Vision, VisionRevision
from app.schemas import GoogleLogin, RevisionOutput, VisionInput, VisionOutput, VisionPatch
from app.security import digest, now, random_token, rate_limit, require_csrf, verify_google
from app.sync_models import Device
from app.sync_publication import begin as begin_publication
from app.sync_publication import finish as finish_publication


class SecurityBoundary(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        settings = request.app.state.settings
        if settings.env == "production" and request.url.scheme != "https":
            response = JSONResponse({"detail": "HTTPS required"}, status_code=400)
        elif request.method in {"POST", "PUT", "PATCH", "DELETE"} and (
            request.headers.get("origin") not in settings.allowed_origins
        ):
            response = JSONResponse({"detail": "Origin not permitted"}, status_code=403)
        else:
            body = bytearray()
            async for chunk in request.stream():
                body.extend(chunk)
                if len(body) > 16384:
                    response = JSONResponse({"detail": "Request too large"}, status_code=413)
                    break
            else:
                request._body = bytes(body)
                try:
                    response = await call_next(request)
                except Exception:
                    # Do not send or log secrets, SQL arguments or personal records.
                    response = JSONResponse({"detail": "Internal server error"}, status_code=500)
        response.headers.update(
            {
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer",
                "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
                "X-Frame-Options": "DENY",
            }
        )
        if settings.env == "production":
            response.headers["Strict-Transport-Security"] = "max-age=31536000"
        return response


def create_app(settings: Settings | None = None) -> FastAPI:
    if settings is None:
        try:
            settings = Settings()
        except ValidationError:
            raise RuntimeError(
                "Invalid Doable configuration; review the empty example and setup guide"
            ) from None
    engine = make_engine(settings)

    @asynccontextmanager
    async def lifespan(app):
        yield
        engine.dispose()

    app = FastAPI(
        title="Doable API",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        debug=False,
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.engine = engine
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=[
            "Content-Type",
            "X-CSRF-Token",
            "If-Match",
            "X-Doable-Device",
            "X-Doable-Device-Secret",
        ],
    )
    app.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=sorted({urlsplit(origin).hostname for origin in settings.allowed_origins}),
    )
    app.add_middleware(SecurityBoundary)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        # Pydantic's default errors include submitted input, which may contain tokens.
        return JSONResponse(
            {"detail": [{"loc": e["loc"], "type": e["type"]} for e in exc.errors()]},
            status_code=422,
        )

    @app.exception_handler(SQLAlchemyError)
    async def database_error(request, exc):
        return JSONResponse({"detail": "Database operation unavailable"}, status_code=503)

    def database():
        with session_for(engine) as db:
            yield db

    def owner(request: Request, db=Depends(database)):
        raw = request.cookies.get(settings.session_cookie, "")
        record = db.execute(
            select(AuthSession, User)
            .join(User, User.id == AuthSession.user_id)
            .where(
                AuthSession.token_hash == digest(settings, "session", raw),
                AuthSession.revoked_at.is_(None),
                AuthSession.expires_at > now(),
            )
        ).first()
        if not raw or record is None:
            raise HTTPException(401, "Authentication required")
        session, user = record
        if (user.issuer, user.subject) != (
            settings.owner_google_issuer,
            settings.owner_google_sub.get_secret_value(),
        ):
            raise HTTPException(403, "This identity is not authorised")
        if session.device_id is not None:
            device = db.scalar(
                select(Device).where(
                    Device.id == session.device_id,
                    Device.owner_id == user.id,
                    Device.revoked_at.is_(None),
                )
            )
            if device is None:
                raise HTTPException(403, "DEVICE_REVOKED")
        request.state.session_hash = session.token_hash
        if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
            require_csrf(request, settings, "session-csrf", raw)
            if request.url.path != "/api/v1/auth/logout" and not request.url.path.startswith(
                "/api/v1/sync/"
            ):
                rate_limit(db, settings, "mutation", str(user.id), settings.mutation_rate_limit)
            if not request.url.path.startswith(("/api/v1/auth/", "/api/v1/sync/")):
                begin_publication(db, user.id)
                db.refresh(session)
                if session.revoked_at or session.expires_at <= now():
                    raise HTTPException(401, "Authentication required")
        return user

    def set_cookie(response, name, value, age):
        response.set_cookie(
            name,
            value,
            max_age=age,
            path="/",
            secure=settings.env == "production",
            httponly=True,
            samesite="strict",
        )

    @app.get("/api/v1/health")
    def health():
        return {"status": "ok"}

    @app.get("/api/v1/auth/challenge")
    def challenge(request: Request, response: Response, db=Depends(database)):
        rate_limit(db, settings, "challenge", request.client.host, settings.auth_rate_limit)
        raw, nonce = random_token(), random_token()
        db.execute(delete(LoginChallenge).where(LoginChallenge.expires_at < now()))
        db.add(
            LoginChallenge(
                token_hash=digest(settings, "login", raw),
                nonce_hash=digest(settings, "nonce", nonce),
                expires_at=now() + timedelta(minutes=5),
            )
        )
        db.commit()
        set_cookie(response, settings.challenge_cookie, raw, 300)
        return {"nonce": nonce, "csrf_token": digest(settings, "login-csrf", raw)}

    @app.post("/api/v1/auth/google")
    def google_login(
        payload: GoogleLogin, request: Request, response: Response, db=Depends(database)
    ):
        rate_limit(db, settings, "login", request.client.host, settings.auth_rate_limit)
        raw_challenge = request.cookies.get(settings.challenge_cookie, "")
        require_csrf(request, settings, "login-csrf", raw_challenge)
        entry = db.execute(
            select(LoginChallenge)
            .where(LoginChallenge.token_hash == digest(settings, "login", raw_challenge))
            .with_for_update()
        ).scalar_one_or_none()
        if entry is None or entry.used_at is not None or entry.expires_at <= now():
            raise HTTPException(401, "Request a new sign-in challenge")
        entry.used_at = now()
        nonce_hash = entry.nonce_hash
        db.commit()
        claims = verify_google(payload.credential, settings)
        nonce = claims.get("nonce")
        if not isinstance(nonce, str) or not hmac.compare_digest(
            nonce_hash, digest(settings, "nonce", nonce)
        ):
            raise HTTPException(401, "Invalid sign-in nonce")
        db.execute(
            insert(User)
            .values(
                id=uuid.uuid4(),
                issuer=settings.owner_google_issuer,
                subject=settings.owner_google_sub.get_secret_value(),
            )
            .on_conflict_do_nothing(index_elements=[User.issuer, User.subject])
        )
        user = db.execute(
            select(User).where(
                User.issuer == settings.owner_google_issuer,
                User.subject == settings.owner_google_sub.get_secret_value(),
            )
        ).scalar_one()
        previous = request.cookies.get(settings.session_cookie, "")
        if previous:
            db.execute(
                update(AuthSession)
                .where(AuthSession.token_hash == digest(settings, "session", previous))
                .values(revoked_at=now())
            )
        raw_session = random_token()
        db.add(
            AuthSession(
                token_hash=digest(settings, "session", raw_session),
                user_id=user.id,
                expires_at=now() + timedelta(seconds=settings.session_seconds),
            )
        )
        db.commit()
        response.delete_cookie(
            settings.challenge_cookie,
            path="/",
            secure=settings.env == "production",
            httponly=True,
            samesite="strict",
        )
        set_cookie(response, settings.session_cookie, raw_session, settings.session_seconds)
        return {"authenticated": True, "csrf_token": digest(settings, "session-csrf", raw_session)}

    @app.get("/api/v1/auth/session")
    def current_session(request: Request, user=Depends(owner)):
        return {
            "authenticated": True,
            "csrf_token": digest(
                settings, "session-csrf", request.cookies[settings.session_cookie]
            ),
        }

    @app.post("/api/v1/auth/logout", status_code=204)
    def logout(request: Request, response: Response, user=Depends(owner), db=Depends(database)):
        db.execute(
            update(AuthSession)
            .where(
                AuthSession.token_hash
                == digest(settings, "session", request.cookies[settings.session_cookie])
            )
            .values(revoked_at=now())
        )
        db.commit()
        response.delete_cookie(
            settings.session_cookie,
            path="/",
            secure=settings.env == "production",
            httponly=True,
            samesite="strict",
        )

    def owned_vision(db, user, identifier, lock=False, archived=False):
        statement = select(Vision).where(Vision.id == identifier, Vision.owner_id == user.id)
        if not archived:
            statement = statement.where(Vision.archived_at.is_(None))
        if lock:
            statement = statement.with_for_update()
        record = db.execute(statement).scalar_one_or_none()
        if record is None:
            raise HTTPException(404, "Vision not found")
        return record

    def snapshot(db, record):
        db.add(
            VisionRevision(
                vision_id=record.id,
                owner_id=record.owner_id,
                revision=record.revision,
                vision=record.vision,
                annual_direction=record.annual_direction,
                reason=record.reason,
                archived_at=record.archived_at,
            )
        )

    def match_revision(request, record):
        value = request.headers.get("if-match")
        if value is None:
            raise HTTPException(428, "If-Match revision is required")
        if value != f'"{record.revision}"':
            raise HTTPException(409, "Vision changed; reload before editing")

    @app.post("/api/v1/visions", response_model=VisionOutput, status_code=201)
    def create_vision(
        payload: VisionInput, response: Response, user=Depends(owner), db=Depends(database)
    ):
        record = Vision(owner_id=user.id, **payload.model_dump())
        db.add(record)
        db.flush()
        snapshot(db, record)
        finish_publication(db)
        response.headers["ETag"] = f'"{record.revision}"'
        return record

    @app.get("/api/v1/visions", response_model=list[VisionOutput])
    def list_visions(
        limit: int = Query(50, ge=1, le=100),
        offset: int = Query(0, ge=0, le=10000),
        user=Depends(owner),
        db=Depends(database),
    ):
        return db.scalars(
            select(Vision)
            .where(Vision.owner_id == user.id, Vision.archived_at.is_(None))
            .order_by(Vision.created_at, Vision.id)
            .limit(limit)
            .offset(offset)
        ).all()

    @app.get("/api/v1/visions/{identifier}", response_model=VisionOutput)
    def read_vision(
        identifier: uuid.UUID, response: Response, user=Depends(owner), db=Depends(database)
    ):
        record = owned_vision(db, user, identifier)
        response.headers["ETag"] = f'"{record.revision}"'
        return record

    @app.patch("/api/v1/visions/{identifier}", response_model=VisionOutput)
    def change_vision(
        identifier: uuid.UUID,
        payload: VisionPatch,
        request: Request,
        response: Response,
        user=Depends(owner),
        db=Depends(database),
    ):
        record = owned_vision(db, user, identifier, lock=True)
        match_revision(request, record)
        for key, value in payload.model_dump(exclude_unset=True).items():
            setattr(record, key, value)
        record.revision += 1
        record.updated_at = now()
        snapshot(db, record)
        finish_publication(db)
        response.headers["ETag"] = f'"{record.revision}"'
        return record

    @app.delete("/api/v1/visions/{identifier}", status_code=204)
    def archive_vision(
        identifier: uuid.UUID, request: Request, user=Depends(owner), db=Depends(database)
    ):
        record = owned_vision(db, user, identifier, lock=True)
        match_revision(request, record)
        record.archived_at = record.updated_at = now()
        record.revision += 1
        snapshot(db, record)
        finish_publication(db)

    @app.get("/api/v1/visions/{identifier}/history", response_model=list[RevisionOutput])
    def vision_history(
        identifier: uuid.UUID,
        limit: int = Query(50, ge=1, le=100),
        offset: int = Query(0, ge=0, le=10000),
        user=Depends(owner),
        db=Depends(database),
    ):
        owned_vision(db, user, identifier, archived=True)
        return db.scalars(
            select(VisionRevision)
            .where(VisionRevision.vision_id == identifier, VisionRevision.owner_id == user.id)
            .order_by(VisionRevision.revision)
            .limit(limit)
            .offset(offset)
        ).all()

    domain = domain_router(owner, database)
    app.include_router(domain)
    from app.sync_api import router as sync_router

    handlers = {route.name: route.endpoint for route in domain.routes}
    handlers.update(
        create_vision=create_vision, change_vision=change_vision, archive_vision=archive_vision
    )
    app.include_router(sync_router(owner, database, settings, handlers))
    return app
