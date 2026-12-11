"""Actual PostgreSQL snapshot boundary; synthetic domain rows, no mocked persistence."""

import math
import uuid
from datetime import UTC, datetime

import pytest
from app.models import Vision
from app.offline_contracts import canonical
from app.sync_models import Bootstrap
from app.sync_publication import event_body
from sqlalchemy import func, insert, select, update

from tests.test_sync import enrol

pytestmark = pytest.mark.postgres


def snapshot_rows(owner, limit):
    stamp = datetime(2028, 3, 24, tzinfo=UTC)
    base = dict(
        owner_id=owner,
        vision="x",
        annual_direction="",
        reason="",
        revision=1,
        archived_at=None,
        created_at=stamp,
        updated_at=stamp,
    )
    size = len(canonical(event_body(Vision(id=uuid.uuid4(), **base))).encode())
    count = math.ceil((limit - 1) / (size + 1 + 7999))
    remaining = limit - (1 + count * (size + 1))
    rows = []
    for _ in range(count):
        row = dict(base, id=uuid.uuid4())
        for field, capacity in [("vision", 3999), ("annual_direction", 2000), ("reason", 2000)]:
            width = min(remaining, capacity)
            row[field] += "x" * width
            remaining -= width
        rows.append(row)
    assert remaining == 0 and len(rows[-1]["reason"]) < 2000
    return rows


def test_exact_sixty_four_mib_snapshot_and_overflow(api, admin_engine):
    device = enrol(api)
    owner = uuid.UUID(device["owner_id"])
    limit = 64 * 1024 * 1024
    rows = snapshot_rows(owner, limit)
    count = len(rows)
    with admin_engine.begin() as connection:
        connection.execute(insert(Vision), rows)
    response = api.post("/api/v1/sync/bootstrap", json={})
    assert response.status_code == 200, response.text
    snapshot = response.json()
    assert snapshot["byte_count"] == limit and snapshot["count"] == count
    page = api.get("/api/v1/sync/bootstrap/page", params={"page_token": snapshot["page_token"]})
    assert page.status_code == 200 and len(page.content) <= 256 * 1024
    with admin_engine.begin() as connection:
        connection.execute(
            update(Vision)
            .where(Vision.id == rows[-1]["id"])
            .values(reason=rows[-1]["reason"] + "x", revision=2)
        )
    response = api.post("/api/v1/sync/bootstrap", json={})
    assert response.status_code == 422 and response.json()["detail"] == "SYNC_SNAPSHOT_TOO_LARGE"
    with admin_engine.connect() as connection:
        assert connection.scalar(select(func.count()).select_from(Bootstrap)) == 1
        assert connection.scalar(select(func.count()).select_from(Vision)) == count
