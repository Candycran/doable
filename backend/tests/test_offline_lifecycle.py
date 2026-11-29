"""Same declarative lifecycle steps used in the actual browser suite, against actual PostgreSQL."""

import json
from datetime import date
from pathlib import Path

import pytest

STEPS = json.loads(
    (Path(__file__).resolve().parents[2] / "shared/contracts/lifecycle.json").read_text()
)


@pytest.mark.postgres
def test_shared_lifecycle(api, clock):
    clock(date(2028, 1, 3))
    for step in STEPS:
        command = step["command"]
        headers = (
            {"If-Match": f'"{command["expected_revision"]}"'}
            if "expected_revision" in command
            else {}
        )
        response = getattr(api, step["method"])(
            step["route"], json=command["payload"], headers=headers
        )
        assert response.status_code == step["status"], (step["name"], response.text)
