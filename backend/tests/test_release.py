"""Synthetic release boundary, with a real export when DOABLE_TEST_EXPORT is set."""

import json
import os
from hashlib import sha256
from pathlib import Path

import pytest
from app.config import Settings
from app.release import CSP, create_release, load_shell

pytestmark = pytest.mark.postgres


@pytest.fixture
def shell(tmp_path):
    assets = {}
    for key in ["index.html", "vault-crypto.js", "app.webmanifest"]:
        content = b"synthetic"
        (tmp_path / key).write_bytes(content)
        assets["/" + key] = sha256(content).hexdigest()
    manifest = json.dumps(assets)
    source = 'const routes = new Set(["/", "/home", "/restore"]);'
    version = sha256((manifest + source).encode()).hexdigest()
    (tmp_path / "sw.js").write_text(
        f'const VERSION="{version}", FILES={manifest};\n{source}', encoding="utf8", newline="\n"
    )
    return tmp_path


@pytest.fixture
def app(settings, shell):
    return create_release(settings, Path(os.environ.get("DOABLE_TEST_EXPORT", shell)))


def test_reject_incomplete_release(shell, settings_values):
    with pytest.raises(RuntimeError, match="Production settings"):
        create_release(Settings(**{**settings_values, "env": "development"}), shell)
    (shell / "vault-crypto.js").write_bytes(b"altered")
    with pytest.raises(ValueError, match="asset mismatch"):
        load_shell(shell)
    (shell / "vault-crypto.js").unlink()
    with pytest.raises(FileNotFoundError):
        load_shell(shell)


def test_shell_separate_from_private_api(client, login, settings):
    shell = client.get("/home")
    assert shell.status_code == 200
    assert shell.headers["content-security-policy"] == CSP
    assert "unsafe-eval'" not in CSP.replace("'wasm-unsafe-eval'", "")
    assert "frame-ancestors 'none'" in CSP
    assert client.get("/restore").content == shell.content
    assert client.get("/api/v1/auth/session").status_code == 401
    assert login().status_code == 200
    session = client.get("/api/v1/auth/session")
    assert session.status_code == 200 and session.json()["authenticated"]
    assert session.headers["cache-control"] == "no-store"
    assert "default-src 'none'" in session.headers["content-security-policy"]
    assert "accounts.google.com" not in session.headers["content-security-policy"]
    assert client.get("/home").content == shell.content
    for path in ["/home", "/sw.js", "/vault-crypto.js", "/app.webmanifest"]:
        response = client.get(path)
        assert response.status_code == 200
        assert "no-cache" in response.headers["cache-control"]
        assert "set-cookie" not in response.headers
        assert session.json()["csrf_token"].encode() not in response.content
        assert settings.session_secret.get_secret_value().encode() not in response.content
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["strict-transport-security"] == "max-age=31536000"
    assert client.get("/sw.js").headers["content-type"].startswith("text/javascript")
    for path in ["/.env", "/admin", "/docs", "/api/v1/missing", "/assets/private.db"]:
        missing = client.get(path)
        assert missing.status_code == 404 and missing.headers["cache-control"] == "no-store"
    assert client.get("http://testserver/home").status_code == 400
    assert client.get("https://wrong.invalid/home").status_code == 400
    assert client.get("/home", headers={"Host": "wrong.invalid"}).status_code == 400
    assert client.post("/home").status_code == 405


def test_runtime_grants(admin_engine):
    guide = (Path(__file__).parents[2] / "deploy/README.md").read_text(encoding="utf8")
    grants = guide.split("```sql\n", 1)[1].split("```", 1)[0]
    # The isolated admin_engine fixture refuses non-test URLs. Roll the role back at exit.
    with admin_engine.connect() as connection:
        connection.exec_driver_sql("CREATE ROLE doable_runtime NOLOGIN")
        connection.exec_driver_sql(grants)
        for table, permission, permitted in [
            ("sync_receipts", "INSERT", True),
            ("sync_receipts", "UPDATE", False),
            ("sync_adoptions", "DELETE", False),
            ("domain_audit", "UPDATE", False),
            ("activities", "DELETE", False),
            ("weekly_plans", "TRUNCATE", False),
            ("login_challenges", "DELETE", True),
            ("sync_bootstrap_items", "DELETE", True),
        ]:
            value = connection.exec_driver_sql(
                "SELECT has_table_privilege('doable_runtime', %s, %s)", (table, permission)
            ).scalar_one()
            assert value is permitted
        assert not connection.exec_driver_sql(
            "SELECT has_schema_privilege('doable_runtime', 'public', 'CREATE')"
        ).scalar_one()
