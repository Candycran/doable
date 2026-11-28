import pytest

pytestmark = pytest.mark.postgres


def test_security_headers_and_disabled_docs(client):
    for path in ["/api/v1/health", "/docs", "/redoc", "/openapi.json", "/admin"]:
        result = client.get(path)
        assert result.status_code == (200 if path.endswith("health") else 404)
        assert result.headers["cache-control"] == "no-store"
        assert result.headers["x-content-type-options"] == "nosniff"
        assert result.headers["referrer-policy"] == "no-referrer"
        assert "frame-ancestors 'none'" in result.headers["content-security-policy"]
        assert result.headers["strict-transport-security"] == "max-age=31536000"


def test_cors_exact_origin(client):
    good = client.options(
        "/api/v1/visions",
        headers={
            "Origin": "https://testserver",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "x-csrf-token",
        },
    )
    assert good.status_code == 200
    assert good.headers["access-control-allow-origin"] == "https://testserver"
    assert good.headers["access-control-allow-credentials"] == "true"
    bad = client.options(
        "/api/v1/visions",
        headers={"Origin": "https://evil.invalid", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in bad.headers


def test_production_rejects_http_and_wrong_host(client):
    assert client.get("http://testserver/api/v1/health").status_code == 400
    assert client.get("/api/v1/health", headers={"Host": "evil.invalid"}).status_code == 400


def test_oversized_body_and_validation_do_not_echo_token(client):
    result = client.post(
        "/api/v1/auth/google", content="x" * 17000, headers={"Content-Type": "application/json"}
    )
    assert result.status_code == 413
    sentinel = "synthetic-sensitive-sentinel"
    result = client.post(
        "/api/v1/auth/google", json={"credential": sentinel, "unexpected": sentinel}
    )
    assert result.status_code == 422 and sentinel not in result.text
