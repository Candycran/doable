import json
import os
import secrets
from datetime import UTC, datetime, timedelta

import pytest
from app.config import Settings
from app.main import create_app
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
from fastapi.testclient import TestClient
from google.auth import jwt
from google.auth.crypt import RSASigner
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url


@pytest.fixture
def settings_values():
    from sqlalchemy.engine import URL

    fallback = URL.create(
        "postgresql+psycopg", username="synthetic", host="localhost", database="synthetic"
    )
    return {
        "env": "production",
        "database_url": os.environ.get("DOABLE_TEST_DATABASE_URL", str(fallback)),
        "google_client_id": "synthetic-client.apps.googleusercontent.com",
        "owner_google_issuer": "https://accounts.google.com",
        "owner_google_sub": "synthetic-owner",
        "session_secret": secrets.token_hex(32),
        "allowed_origins": ["https://testserver"],
    }


def disposable_url(name):
    value = os.environ.get(name)
    if not value or os.environ.get("DOABLE_TEST_DISPOSABLE") != "1":
        pytest.fail("Actual PostgreSQL required: run scripts/run_postgres_tests.py")
    parsed = make_url(value)
    if parsed.host != "127.0.0.1" or parsed.database not in {
        "doable_phase01_test",
        "doable_phase01_migrations",
    }:
        pytest.fail("Refusing tests against a database outside the disposable runner")
    return value


@pytest.fixture
def admin_engine():
    engine = create_engine(disposable_url("DOABLE_TEST_ADMIN_URL"), hide_parameters=True)
    with engine.begin() as db:
        db.execute(text("TRUNCATE users, login_challenges, rate_limits CASCADE"))
    yield engine
    engine.dispose()


@pytest.fixture
def settings(settings_values, admin_engine):
    return Settings(**settings_values)


@pytest.fixture
def app(settings):
    return create_app(settings)


@pytest.fixture
def client(app):
    with TestClient(
        app, base_url="https://testserver", headers={"Origin": "https://testserver"}
    ) as client:
        yield client


@pytest.fixture(scope="session")
def signing_material():
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "synthetic.test.invalid")])
    current = datetime.now(UTC)
    certificate = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(subject)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(current - timedelta(days=1))
        .not_valid_after(current + timedelta(days=1))
        .sign(key, hashes.SHA256())
    )
    private = key.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )
    signer = RSASigner.from_string(private, key_id="synthetic-test-key")
    cert = certificate.public_bytes(serialization.Encoding.PEM).decode()
    return signer, cert


@pytest.fixture
def signed_token(monkeypatch, signing_material, settings):
    signer, certificate = signing_material

    def certificate_transport(self, url, **kwargs):
        assert url == "https://www.googleapis.com/oauth2/v1/certs"

        class Result:
            status = 200
            data = json.dumps({"synthetic-test-key": certificate}).encode()

        return Result()

    # Only Google's public-certificate transport is replaced. Signature, issuer,
    # audience and time validation still run through the production google-auth code.
    monkeypatch.setattr("app.security.BoundedGoogleRequest.__call__", certificate_transport)

    def sign(nonce, **overrides):
        current = int(datetime.now(UTC).timestamp())
        claims = {
            "iss": "https://accounts.google.com",
            "sub": "synthetic-owner",
            "aud": settings.google_client_id,
            "iat": current - 1,
            "exp": current + 300,
            "nonce": nonce,
        }
        claims.update(overrides)
        return jwt.encode(signer, claims).decode()

    return sign


@pytest.fixture
def login(client, signed_token):
    def authenticate(**claims):
        challenge = client.get("/api/v1/auth/challenge")
        assert challenge.status_code == 200
        data = challenge.json()
        result = client.post(
            "/api/v1/auth/google",
            json={"credential": signed_token(data["nonce"], **claims)},
            headers={"X-CSRF-Token": data["csrf_token"]},
        )
        return result

    return authenticate


@pytest.fixture
def authenticated(client, login):
    result = login()
    assert result.status_code == 200, result.text
    client.headers["X-CSRF-Token"] = result.json()["csrf_token"]
    return client


@pytest.fixture
def clock(monkeypatch):
    from app import domain_service

    state = [datetime(2028, 3, 24, 12, tzinfo=UTC)]
    monkeypatch.setattr(domain_service, "now", lambda: state[0])

    def move(day):
        state[0] = datetime.combine(day, datetime.min.time(), tzinfo=UTC) + timedelta(hours=12)

    return move


@pytest.fixture
def api(authenticated, settings, clock):
    settings.mutation_rate_limit = 300
    return authenticated
