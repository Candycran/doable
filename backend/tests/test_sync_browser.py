"""Real browsers connect to real FastAPI/PostgreSQL. Google certificates alone are synthetic."""

import os
import socket
import subprocess
import threading
import time
from pathlib import Path

import pytest
import uvicorn
from app.config import Settings
from app.main import create_app
from fastapi import FastAPI
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]
pytestmark = pytest.mark.postgres


@pytest.mark.parametrize("browser_engine", ["chromium", "firefox", "webkit"])
def test_real_browser_reconnection(settings, admin_engine, signed_token, clock, browser_engine):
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
            )
            result = subprocess.run(
                [node, "frontend/tests/sync/run.mjs"],
                cwd=ROOT,
                env=environment,
                capture_output=True,
                text=True,
                timeout=900,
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
