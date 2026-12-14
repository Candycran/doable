"""Real browsers connect to real FastAPI/PostgreSQL. Google certificates alone are synthetic."""

import hashlib
import os
import socket
import subprocess
import threading
import time
from datetime import date, timedelta
from pathlib import Path

import pytest
import uvicorn
from app.config import Settings
from app.main import create_app
from app.models import AuthSession
from app.security import now
from app.sync_models import OwnerState
from fastapi import FastAPI
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.testclient import TestClient
from sqlalchemy import update

ROOT = Path(__file__).resolve().parents[2]
pytestmark = pytest.mark.postgres


@pytest.mark.parametrize("browser_engine", ["chromium", "firefox", "webkit"])
def test_real_browser_reconnection(settings, admin_engine, signed_token, clock, browser_engine):
    run_browser(settings, admin_engine, signed_token, clock, browser_engine)


def run_browser(
    settings, admin_engine, signed_token, clock, browser_engine, script="run.mjs", timeout=900
):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    origin = f"http://127.0.0.1:{port}"
    settings = Settings(
        **(
            settings.model_dump()
            | {
                "env": "development",
                "allowed_origins": [origin],
                "mutation_rate_limit": 300,
                "sync_device_rate_limit": 300,
                "sync_owner_rate_limit": 600,
            }
        )
    )
    api = create_app(settings)
    output = ROOT / "tmp" / "phase03b3"
    output.mkdir(parents=True, exist_ok=True)
    node = "node.exe" if os.name == "nt" else "node"
    built = subprocess.run(
        [node, "frontend/tests/sync/build.mjs"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
    )
    assert built.returncode == 0, built.stdout + built.stderr
    source_files = sorted(
        list((ROOT / "frontend/src").rglob("*.ts"))
        + list((ROOT / "backend/app").rglob("*.py"))
        + [ROOT / "frontend/package-lock.json", ROOT / "backend/uv.lock"]
    )
    source_hash = hashlib.sha256()
    for source in source_files:
        source_hash.update(source.relative_to(ROOT).as_posix().encode())
        source_hash.update(source.read_bytes().replace(b"\r\n", b"\n"))
    outer = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    headers = {
        "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; "
        "worker-src 'self'; connect-src 'self'; base-uri 'none'; object-src 'none'; "
        "frame-ancestors 'none'",
        "X-Content-Type-Options": "nosniff",
    }

    @outer.get("/")
    def page():
        return HTMLResponse(
            "<!doctype html><title>Synthetic sync acceptance</title>"
            '<script src="/client.js" defer></script>',
            headers=headers,
        )

    @outer.get("/client.js")
    def bundle():
        return FileResponse(
            output / "client.js", media_type="application/javascript", headers=headers
        )

    @outer.get("/vault-crypto.js")
    def worker():
        return FileResponse(
            ROOT / "frontend/public/vault-crypto.js",
            media_type="application/javascript",
            headers=headers,
        )

    @outer.post("/synthetic-owner-credential")
    def fixture_credential(payload: dict):
        # Isolated test harness only: use the same synthetic signer as initial login.
        # Production challenge/nonce/CSRF/signature/owner/session verification still runs.
        assert set(payload) == {"nonce"} and len(payload["nonce"]) == 43
        return {"credential": signed_token(payload["nonce"])}

    if script != "run.mjs":
        # Isolated B.4 fixture controls, never installed in the production application.
        @outer.post("/synthetic-clock")
        def fixture_clock(payload: dict):
            clock(date.fromisoformat(payload["day"]))
            return {"ok": True}

        @outer.post("/synthetic-expiry")
        def fixture_expiry():
            with admin_engine.begin() as connection:
                connection.execute(
                    update(AuthSession).values(expires_at=now() - timedelta(seconds=1))
                )
            return {"ok": True}

        @outer.post("/synthetic-epoch")
        def fixture_epoch():
            import uuid

            with admin_engine.begin() as connection:
                connection.execute(
                    update(OwnerState).values(stream_epoch=uuid.uuid4(), committed_seq=0)
                )
            return {"ok": True}

        if script == "limits.mjs":
            from app.db import session_for
            from app.models import Vision
            from app.offline_contracts import canonical
            from app.sync_publication import begin, publish
            from sqlalchemy import insert, select

            from tests.test_sync_limits import snapshot_rows

            seeded = 0

            @outer.post("/synthetic-workload")
            def fixture_workload(payload: dict):
                import uuid

                nonlocal seeded
                with admin_engine.connect() as connection:
                    owner = connection.scalar(select(OwnerState.owner_id))
                if payload["kind"] == "snapshot":
                    size = payload["bytes"]
                    assert seeded < size <= 64 * 1024 * 1024
                    rows = snapshot_rows(owner, size - seeded + (1 if seeded else 0))
                    with admin_engine.begin() as connection:
                        connection.execute(insert(Vision), rows)
                    seeded = size
                    return {"bytes": size}
                assert payload["kind"] == "group"
                events = [
                    {
                        "schema_version": 1,
                        "kind": "history",
                        "id": str(uuid.uuid4()),
                        "revision": 1,
                        "event_kind": "upsert",
                        "data": {"synthetic": ""},
                    }
                    for _ in range(129)
                ]
                remaining = 8 * 1024 * 1024 - len(canonical(events).encode())
                for index, event in enumerate(events):
                    width = remaining // (len(events) - index)
                    event["data"]["synthetic"] = "x" * width
                    remaining -= width
                with session_for(admin_engine) as db:
                    begin(db, owner)
                    group, _ = publish(db, extra=events)
                    size = group.byte_count
                    db.commit()
                return {"bytes": size}

    outer.mount("/", api)
    with TestClient(api, base_url=origin, headers={"Origin": origin}) as client:
        challenge = client.get("/api/v1/auth/challenge").json()
        authenticated = client.post(
            "/api/v1/auth/google",
            json={"credential": signed_token(challenge["nonce"])},
            headers={"X-CSRF-Token": challenge["csrf_token"]},
        )
        assert authenticated.status_code == 200
        cookie = client.cookies.get("doable_session")
        server = uvicorn.Server(
            uvicorn.Config(
                outer, host="127.0.0.1", port=port, log_level="critical", access_log=False
            )
        )
        thread = threading.Thread(target=server.run, daemon=True)
        thread.start()
        try:
            deadline = time.monotonic() + 10
            while not server.started and time.monotonic() < deadline:
                time.sleep(0.02)
            assert server.started
            environment = os.environ.copy()
            environment.update(
                DOABLE_BROWSER_ORIGIN=origin,
                DOABLE_BROWSER_COOKIE=cookie,
                DOABLE_BROWSER_ENGINE=browser_engine,
                PLAYWRIGHT_BROWSERS_PATH=str(ROOT / "tmp/phase03a/browsers"),
                DOABLE_TEST_SOURCE_DIGEST=source_hash.hexdigest(),
            )
            result = subprocess.run(
                [node, f"frontend/tests/sync/{script}"],
                cwd=ROOT,
                env=environment,
                capture_output=True,
                text=True,
                timeout=timeout,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
            )
            assert result.returncode == 0, (result.stdout + result.stderr).replace(
                cookie, "[redacted]"
            )
            print(result.stdout.replace(cookie, "[redacted]"))
        finally:
            server.should_exit = True
            thread.join(timeout=10)
            api.state.engine.dispose()
