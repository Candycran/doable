import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from app.models import AuthSession, User, Vision, VisionRevision
from app.security import digest, now, random_token
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

pytestmark = pytest.mark.postgres


def test_protected_crud_preserves_revision_history(authenticated):
    created = authenticated.post(
        "/api/v1/visions", json={"vision": "Synthetic test vision", "reason": "Test only"}
    )
    assert created.status_code == 201, created.text
    record = created.json()
    path = "/api/v1/visions/" + record["id"]
    assert record["revision"] == 1
    assert created.headers["etag"] == '"1"'
    assert "owner_id" not in record
    assert authenticated.get(path).json()["vision"] == "Synthetic test vision"
    assert len(authenticated.get("/api/v1/visions").json()) == 1
    assert authenticated.patch(path, json={"vision": "Changed"}).status_code == 428
    changed = authenticated.patch(path, json={"vision": "Changed"}, headers={"If-Match": '"1"'})
    assert changed.status_code == 200 and changed.json()["revision"] == 2
    assert changed.json()["reason"] == "Test only"
    assert authenticated.patch(path, json={}, headers={"If-Match": '"2"'}).status_code == 422
    assert (
        authenticated.patch(path, json={"vision": None}, headers={"If-Match": '"2"'}).status_code
        == 422
    )
    assert (
        authenticated.patch(path, json={"vision": "Stale"}, headers={"If-Match": '"1"'}).status_code
        == 409
    )
    assert authenticated.delete(path, headers={"If-Match": '"2"'}).status_code == 204
    assert authenticated.get(path).status_code == 404
    assert authenticated.get("/api/v1/visions").json() == []
    history = authenticated.get(path + "/history").json()
    assert [r["revision"] for r in history] == [1, 2, 3]
    assert history[0]["vision"] == "Synthetic test vision"
    assert history[2]["archived_at"] is not None


@pytest.mark.parametrize(
    "method,path,body",
    [
        ("get", "/api/v1/visions", None),
        ("post", "/api/v1/visions", {"vision": "Synthetic"}),
        ("get", "/api/v1/visions/00000000-0000-0000-0000-000000000001", None),
        ("patch", "/api/v1/visions/00000000-0000-0000-0000-000000000001", {"vision": "Synthetic"}),
        ("delete", "/api/v1/visions/00000000-0000-0000-0000-000000000001", None),
    ],
)
def test_unauthorised_crud(client, method, path, body):
    kwargs = {"json": body} if body is not None else {}
    assert getattr(client, method)(path, **kwargs).status_code == 401


def test_all_mutations_require_origin_and_csrf(authenticated):
    payload = {"vision": "Synthetic"}
    assert (
        authenticated.post(
            "/api/v1/visions", json=payload, headers={"X-CSRF-Token": "wrong"}
        ).status_code
        == 403
    )
    assert (
        authenticated.post(
            "/api/v1/visions", json=payload, headers={"Origin": "https://evil.invalid"}
        ).status_code
        == 403
    )
    assert (
        authenticated.post("/api/v1/auth/logout", headers={"X-CSRF-Token": ""}).status_code == 403
    )


def test_other_owner_data_and_sessions_denied(authenticated, settings, admin_engine):
    foreign_id, vision_id = uuid.uuid4(), uuid.uuid4()
    other_session = random_token()
    with Session(admin_engine) as db:
        db.add(User(id=foreign_id, issuer=settings.owner_google_issuer, subject="synthetic-other"))
        db.flush()
        db.add(Vision(id=vision_id, owner_id=foreign_id, vision="Synthetic other owner's record"))
        db.add(
            AuthSession(
                token_hash=digest(settings, "session", other_session),
                user_id=foreign_id,
                expires_at=now() + timedelta(minutes=10),
            )
        )
        db.commit()
    path = f"/api/v1/visions/{vision_id}"
    assert authenticated.get("/api/v1/visions").json() == []
    assert authenticated.get(path).status_code == 404
    assert authenticated.get(path + "/history").status_code == 404
    assert (
        authenticated.patch(
            path, json={"vision": "Forbidden"}, headers={"If-Match": '"1"'}
        ).status_code
        == 404
    )
    assert authenticated.delete(path, headers={"If-Match": '"1"'}).status_code == 404
    assert (
        authenticated.get(
            "/api/v1/visions", headers={"Cookie": settings.session_cookie + "=" + other_session}
        ).status_code
        == 403
    )


def test_validation_injection_and_no_sensitive_error_echo(authenticated):
    assert authenticated.post("/api/v1/visions", json={"vision": " "}).status_code == 422
    assert authenticated.post("/api/v1/visions", json={"vision": "x" * 4001}).status_code == 422
    injected = "'; DROP TABLE users; -- <script>alert('test')</script>"
    result = authenticated.post("/api/v1/visions", json={"vision": injected})
    assert result.status_code == 201
    assert result.headers["content-type"] == "application/json"
    assert result.json()["vision"] == injected  # Plain JSON, never executed as SQL or HTML.
    rejected = authenticated.post(
        "/api/v1/visions", json={"vision": "Synthetic", "owner_id": "private-sentinel"}
    )
    assert rejected.status_code == 422 and "private-sentinel" not in rejected.text
    assert authenticated.get("/api/v1/visions?limit=101").status_code == 422
    assert authenticated.get("/api/v1/visions").status_code == 200


def test_simultaneous_updates_have_one_winner(authenticated):
    record = authenticated.post("/api/v1/visions", json={"vision": "Synthetic"}).json()

    def edit(value):
        return authenticated.patch(
            "/api/v1/visions/" + record["id"], json={"vision": value}, headers={"If-Match": '"1"'}
        ).status_code

    with ThreadPoolExecutor(max_workers=2) as executor:
        statuses = list(executor.map(edit, ["Synthetic A", "Synthetic B"]))
    assert sorted(statuses) == [200, 409]
    assert len(authenticated.get("/api/v1/visions/" + record["id"] + "/history").json()) == 2


def test_failed_history_write_rolls_back_whole_mutation(authenticated, admin_engine):
    with admin_engine.begin() as db:
        db.execute(
            text(
                "ALTER TABLE vision_revisions ADD CONSTRAINT synthetic_failure "
                "CHECK (vision <> 'synthetic-fail')"
            )
        )
    try:
        result = authenticated.post("/api/v1/visions", json={"vision": "synthetic-fail"})
        assert result.status_code == 503
        assert "synthetic-fail" not in result.text and "INSERT" not in result.text
        with Session(admin_engine) as db:
            assert db.scalar(select(func.count()).select_from(Vision)) == 0
            assert db.scalar(select(func.count()).select_from(VisionRevision)) == 0
    finally:
        with admin_engine.begin() as db:
            db.execute(text("ALTER TABLE vision_revisions DROP CONSTRAINT synthetic_failure"))
