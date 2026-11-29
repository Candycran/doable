import json
import uuid
from pathlib import Path
from zoneinfo import available_timezones

import pytest
from app.offline_contracts import canonical, input_metadata, intent_digest, validate_wire

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = json.loads(
    (ROOT.parent / "shared/contracts/validation.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("case", FIXTURES["validation"], ids=lambda c: c["name"])
def test_validation(case):
    if case["valid"]:
        validate_wire(case["model"], case["input"])
    else:
        with pytest.raises(ValueError, match=case["error"]):
            validate_wire(case["model"], case["input"])


def test_metadata_matches_authoritative_models():
    assert input_metadata() == json.loads(
        (ROOT.parent / "shared/contracts/domain-inputs.json").read_text()
    )
    assert sorted(available_timezones()) == json.loads(
        (ROOT.parent / "shared/contracts/timezones.json").read_text()
    )


def test_normalized_partial_and_negative_zero():
    assert validate_wire("VisionPatch", {"vision": " Synthetic "}) == {"vision": "Synthetic"}
    case = next(c for c in FIXTURES["validation"] if c["name"] == "negative zero normalizes")
    assert validate_wire(case["model"], case["input"])["value"] == "0.00"


@pytest.mark.parametrize("case", FIXTURES["identities"])
def test_identity_bytes(case):
    actual = uuid.uuid5(uuid.UUID("103a989a-5338-4c7d-8499-09e1ecdd762f"), case["name"])
    assert str(actual) == case["uuid"]
    assert actual.bytes.hex() == case["bytes"]


@pytest.mark.parametrize("case", FIXTURES["canonical"])
def test_canonical(case):
    assert canonical(case["input"]) == case["encoded"]
    assert intent_digest(case["input"]) == case["sha256"]


@pytest.mark.parametrize("value", [1.1, 2**53, "\ud800", {"\ud800": 1}])
def test_canonical_rejects_ambiguous(value):
    with pytest.raises(ValueError):
        canonical(value)
