from datetime import timedelta

import pytest
from app.models import AuthSession, LoginChallenge, User
from app.security import digest, now
from google.auth.exceptions import TransportError
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

pytestmark = pytest.mark.postgres


def test_owner_login_sets_secure_cookie_and_only_hashes(client, login, settings, admin_engine):
    response = login()
    assert response.status_code == 200
    cookie = response.headers["set-cookie"]
    assert "__Host-doable_session=" in cookie
    assert "Secure" in cookie and "HttpOnly" in cookie and "SameSite=strict" in cookie
    assert "Domain=" not in cookie
    raw = client.cookies.get(settings.session_cookie)
    with Session(admin_engine) as db:
        record = db.scalars(select(AuthSession)).one()
        assert record.token_hash == digest(settings, "session", raw)
        assert record.token_hash != raw
    assert client.get("/api/v1/auth/session").status_code == 200


def test_first_unauthorised_identity_is_never_owner(client, login, admin_engine):
    assert login(sub="synthetic-other").status_code == 403
    with Session(admin_engine) as db:
        assert db.scalar(select(func.count()).select_from(User)) == 0
        assert db.scalar(select(func.count()).select_from(AuthSession)) == 0
    assert client.get("/api/v1/visions").status_code == 401


@pytest.mark.parametrize(
    "claims",
    [
        {"aud": "wrong-client"},
        {"iss": "https://evil.invalid"},
        {"exp": 1},
        {"iat": 9999999999},
    ],
)
def test_google_claim_validation(login, claims):
    assert login(**claims).status_code == 401


def test_wrong_signature(client, signed_token):
    challenge = client.get("/api/v1/auth/challenge").json()
    token = signed_token(challenge["nonce"])
    head, body, signature = token.split(".")
    signature = ("A" if signature[0] != "A" else "B") + signature[1:]
    response = client.post(
        "/api/v1/auth/google",
        json={"credential": ".".join([head, body, signature])},
        headers={"X-CSRF-Token": challenge["csrf_token"]},
    )
    assert response.status_code == 401


def test_nonce_binding_and_challenge_replay(client, signed_token, login, settings):
    challenge = client.get("/api/v1/auth/challenge").json()
    raw = client.cookies.get(settings.challenge_cookie)
    headers = {"X-CSRF-Token": challenge["csrf_token"]}
    assert (
        client.post(
            "/api/v1/auth/google", json={"credential": signed_token("wrong")}, headers=headers
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/google",
            json={"credential": signed_token(challenge["nonce"])},
            headers=headers,
        ).status_code
        == 401
    )
    assert raw


def test_expired_challenge(client, signed_token, admin_engine):
    data = client.get("/api/v1/auth/challenge").json()
    with admin_engine.begin() as db:
        db.execute(update(LoginChallenge).values(expires_at=now() - timedelta(seconds=1)))
    assert (
        client.post(
            "/api/v1/auth/google",
            json={"credential": signed_token(data["nonce"])},
            headers={"X-CSRF-Token": data["csrf_token"]},
        ).status_code
        == 401
    )


def test_login_origin_and_csrf(client, signed_token):
    data = client.get("/api/v1/auth/challenge").json()
    body = {"credential": signed_token(data["nonce"])}
    assert client.post("/api/v1/auth/google", json=body).status_code == 403
    assert (
        client.post(
            "/api/v1/auth/google",
            json=body,
            headers={"Origin": "https://evil.invalid", "X-CSRF-Token": data["csrf_token"]},
        ).status_code
        == 403
    )


def test_logout_revokes_copied_session(authenticated, settings):
    raw = authenticated.cookies.get(settings.session_cookie)
    assert authenticated.post("/api/v1/auth/logout").status_code == 204
    assert (
        authenticated.get(
            "/api/v1/auth/session", headers={"Cookie": settings.session_cookie + "=" + raw}
        ).status_code
        == 401
    )


def test_expired_session_does_not_authorise(authenticated, admin_engine):
    with admin_engine.begin() as db:
        db.execute(update(AuthSession).values(expires_at=now() - timedelta(seconds=1)))
    assert authenticated.get("/api/v1/visions").status_code == 401


def test_session_rotation(authenticated, login, settings):
    old = authenticated.cookies.get(settings.session_cookie)
    assert login().status_code == 200
    assert authenticated.cookies.get(settings.session_cookie) != old
    assert (
        authenticated.get(
            "/api/v1/auth/session", headers={"Cookie": settings.session_cookie + "=" + old}
        ).status_code
        == 401
    )


def test_google_unavailable_fails_closed(client, signed_token, monkeypatch, admin_engine):
    data = client.get("/api/v1/auth/challenge").json()

    def unavailable(*args, **kwargs):
        raise TransportError("synthetic transport failure")

    monkeypatch.setattr("app.security.BoundedGoogleRequest.__call__", unavailable)
    response = client.post(
        "/api/v1/auth/google",
        json={"credential": signed_token(data["nonce"])},
        headers={"X-CSRF-Token": data["csrf_token"]},
    )
    assert response.status_code == 503
    with Session(admin_engine) as db:
        assert db.scalar(select(func.count()).select_from(AuthSession)) == 0


def test_challenge_rate_limit(client, settings):
    for _ in range(settings.auth_rate_limit):
        assert client.get("/api/v1/auth/challenge").status_code == 200
    result = client.get("/api/v1/auth/challenge")
    assert result.status_code == 429 and result.headers["retry-after"] == "60"


def test_wrong_authorised_party(login):
    assert login(azp="another-client").status_code == 401


def test_mutation_limit_does_not_prevent_logout(authenticated, settings):
    settings.mutation_rate_limit = 2
    for _ in range(2):
        assert (
            authenticated.post("/api/v1/visions", json={"vision": "Synthetic"}).status_code == 201
        )
    assert authenticated.post("/api/v1/visions", json={"vision": "Synthetic"}).status_code == 429
    assert authenticated.post("/api/v1/auth/logout").status_code == 204
