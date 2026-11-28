import json
from pathlib import Path

import pytest
from app.calculations import boundaries, evaluate

FIXTURES = json.loads(
    (Path(__file__).resolve().parents[2] / "shared/fixtures/execution.json").read_text()
)


@pytest.mark.parametrize("fixture", FIXTURES, ids=lambda item: item["name"])
def test_golden_fixture(fixture):
    assert evaluate(fixture) == fixture["expected"]


def test_reset_week_not_an_execution_week():
    with pytest.raises(ValueError):
        boundaries("2028-01-01", 13)
