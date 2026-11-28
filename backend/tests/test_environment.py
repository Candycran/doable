"""Toolchain smoke checks, not application acceptance tests."""

from importlib.metadata import version

import pytest


@pytest.mark.parametrize(
    "distribution",
    ["fastapi", "uvicorn", "sqlalchemy", "alembic", "google-auth", "psycopg"],
)
def test_required_backend_distribution_is_installed(distribution):
    assert version(distribution)
