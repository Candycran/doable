"""Pure wire-profile contracts for parity/future sync; no transport or authentication changes."""

import hashlib
import json
import re
from decimal import Decimal

from pydantic import ValidationError

from app import domain_schemas, schemas

NAMES = (
    "NewCycle CycleEdit ReasonInput CopyCycle GoalInput GoalEdit OutcomeInput ScheduleInput "
    "HabitInput HabitEdit OneOff Confirm WeekRevision ActivityInput ExtraActivity Morning "
    "Evening DailyNote Review Retrospective VisionInput VisionPatch"
).split()
MODELS = {n: getattr(domain_schemas if hasattr(domain_schemas, n) else schemas, n) for n in NAMES}


def canonical(value):
    """Doable's safe-integer subset of JCS, UTF-16 sorted keys; no Unicode normalisation."""

    def encode(item, depth=0):
        if depth >= 48:
            raise ValueError("INVALID_JSON")
        if item is None or type(item) is bool:
            return json.dumps(item)
        if type(item) is int and abs(item) <= 2**53 - 1:
            return str(item)
        if isinstance(item, str):
            if any(0xD800 <= ord(c) <= 0xDFFF for c in item):
                raise ValueError("INVALID_UNICODE")
            return json.dumps(item, ensure_ascii=False, separators=(",", ":"))
        if type(item) is list:
            return "[" + ",".join(encode(x, depth + 1) for x in item) + "]"
        if type(item) is dict and all(isinstance(k, str) for k in item):
            for key in item:
                encode(key)
            keys = sorted(item, key=lambda k: k.encode("utf-16-be"))
            return "{" + ",".join(encode(k) + ":" + encode(item[k], depth + 1) for k in keys) + "}"
        raise ValueError("INVALID_JSON")

    return encode(value)


def intent_digest(value):
    return hashlib.sha256(canonical(value).encode("utf-8")).hexdigest()


def input_metadata():
    def patch(node):
        if isinstance(node, dict):
            for key in list(node.get("properties", {})):
                if key in {"baseline", "target", "value"}:
                    node["properties"][key] = {"type": "string", "format": "decimal"}
            for value in node.values():
                patch(value)
        elif isinstance(node, list):
            for value in node:
                patch(value)

    result = {name: cls.model_json_schema() for name, cls in MODELS.items()}
    for schema in result.values():
        patch(schema)
    return result


def validate_wire(name, value):
    """Narrow offline wire types, then the actual authoritative Pydantic validators.

    Wire decimals are strings representable by Numeric(18,6), without direct-API coercions.
    This helper does not expose a new route or change previously accepted direct requests.
    """
    root = input_metadata()[name]

    def shape(item, rule):
        if "$ref" in rule:
            return shape(item, root["$defs"][rule["$ref"].split("/")[-1]])
        if "anyOf" in rule:
            for candidate in rule["anyOf"]:
                try:
                    shape(item, candidate)
                    return
                except ValueError:
                    pass
            raise ValueError("INVALID_INPUT")
        kind = rule.get("type")
        if kind == "object":
            if type(item) is not dict or set(item) - set(rule["properties"]):
                raise ValueError("INVALID_INPUT")
            for k, v in item.items():
                shape(v, rule["properties"][k])
        elif kind == "array":
            if type(item) is not list:
                raise ValueError("INVALID_INPUT")
            for v in item:
                shape(v, rule["items"])
        elif kind == "string":
            if not isinstance(item, str):
                raise ValueError("INVALID_INPUT")
            canonical(item)
            if rule.get("format") in {"date", "uuid"} or "enum" in rule:
                if item != item.strip():
                    raise ValueError("INVALID_INPUT")
            if rule.get("format") == "date" and not re.fullmatch(
                r"[0-9]{4}-[0-9]{2}-[0-9]{2}", item
            ):
                raise ValueError("INVALID_INPUT")
            if rule.get("format") == "decimal" and not re.fullmatch(
                r"-?(0|[1-9]\d{0,11})(\.\d{1,6})?", item.strip(), flags=re.ASCII
            ):
                raise ValueError("INVALID_INPUT")
            if rule.get("format") == "uuid" and not re.fullmatch(
                r"[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}",
                item.strip(),
            ):
                raise ValueError("INVALID_INPUT")
        elif kind == "integer" and type(item) is not int:
            raise ValueError("INVALID_INPUT")
        elif kind == "boolean" and type(item) is not bool:
            raise ValueError("INVALID_INPUT")
        elif kind == "null" and item is not None:
            raise ValueError("INVALID_INPUT")

    shape(value, root)
    try:
        result = (
            MODELS[name]
            .model_validate(value)
            .model_dump(mode="json", exclude_unset=name == "VisionPatch")
        )
    except ValidationError as exc:
        raise ValueError("INVALID_INPUT") from exc

    def zero(item):
        if isinstance(item, dict):
            for key, value in item.items():
                if (
                    key in {"baseline", "target", "value"}
                    and isinstance(value, str)
                    and Decimal(value) == 0
                ):
                    item[key] = value.removeprefix("-")
                else:
                    zero(value)
        elif isinstance(item, list):
            for value in item:
                zero(value)

    zero(result)
    return result
