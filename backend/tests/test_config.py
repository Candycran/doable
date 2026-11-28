import pytest
from app.config import Settings
from app.main import create_app
from pydantic import ValidationError


@pytest.mark.parametrize(
    "key,value",
    [
        ("owner_google_sub", ""),
        ("owner_google_issuer", "https://evil.invalid"),
        ("session_secret", "a" * 64),
        ("google_client_id", ""),
        ("database_url", "sqlite:///local.db"),
        ("allowed_origins", ["*"]),
        ("allowed_origins", ["http://testserver"]),
        ("allowed_origins", ["https://testserver/"]),
    ],
)
def test_rejects_insecure_config(settings_values, key, value):
    settings_values[key] = value
    with pytest.raises(ValidationError):
        Settings(**settings_values)


def test_missing_config_fails_without_disclosing_values(monkeypatch):
    import os

    for key in list(os.environ):
        if key.startswith("DOABLE_"):
            monkeypatch.delenv(key)
    with pytest.raises(RuntimeError, match="Invalid Doable configuration"):
        create_app()


def test_local_http_only_development(settings_values):
    settings_values.update(env="development", allowed_origins=["http://localhost:8081"])
    assert Settings(**settings_values).session_cookie == "doable_session"
    settings_values["allowed_origins"] = ["http://remote.invalid"]
    with pytest.raises(ValidationError):
        Settings(**settings_values)
