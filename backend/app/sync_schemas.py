"""Strict bounded sync wire contracts. Never echo validation inputs."""

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator, model_validator

from app.offline_contracts import canonical

Uuid = Annotated[
    str, Field(pattern=r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")
]
Hash = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
Version = Annotated[int, Field(strict=True, ge=1, le=1)]


def nonblank(value):
    value.encode("utf-8")
    if not value.strip():
        raise ValueError("Reason required")
    return value


Reason = Annotated[str, Field(min_length=1, max_length=1000), AfterValidator(nonblank)]


class Wire(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, hide_input_in_errors=True)


class Reference(Wire):
    id: Uuid | None = None
    local_ref: Uuid | None = None

    @model_validator(mode="after")
    def single(self):
        if self.model_fields_set not in ({"id"}, {"local_ref"}) or (self.id is None) == (
            self.local_ref is None
        ):
            raise ValueError("One entity reference required")
        return self


class Context(Wire):
    entity_id: Uuid | None
    cycle_id: Uuid | None
    week: Annotated[int, Field(ge=1, le=12)] | None
    day: Annotated[str, Field(min_length=10, max_length=10)] | None
    kind: Literal["morning", "evening", "note", "review", "retrospective"] | None


class Payload(Wire):
    command: dict
    context: Context
    late_offline_declaration: Reason | None
    client_time_trusted: Literal[False]

    @field_validator("client_time_trusted", mode="before")
    @classmethod
    def untrusted_boolean(cls, value):
        if value is not False:
            raise ValueError("Client time must be explicitly untrusted")
        return value


class Intent(Wire):
    protocol_version: Version
    record_schema_version: Version
    operation_id: Uuid
    origin_device_id: Uuid | None
    enrolment_state: Literal["unbound", "bound"]
    entity_type: Literal[
        "vision",
        "cycle",
        "goal",
        "habit",
        "schedule",
        "week",
        "occurrence",
        "activity",
        "outcome",
        "journal",
    ]
    entity_ref: Reference
    operation_type: Annotated[str, Field(min_length=1, max_length=64)]
    base_revision: Annotated[int, Field(ge=0, le=9007199254740991)] | None
    base_from_operation: Uuid | None
    depends_on: Annotated[list[Uuid], Field(max_length=20)]
    client_recorded_at: Annotated[str, Field(max_length=40)]
    local_date: Annotated[str, Field(min_length=10, max_length=10)] | None
    payload: Payload

    @model_validator(mode="after")
    def invariants(self):
        if self.entity_ref.local_ref is not None and self.entity_type not in {"vision", "journal"}:
            raise ValueError("Entity requires a canonical identifier")
        if (self.origin_device_id is None) != (self.enrolment_state == "unbound"):
            raise ValueError("Provenance mismatch")
        if (self.base_revision is None) == (self.base_from_operation is None):
            raise ValueError("One base selector required")
        if (
            len(set(self.depends_on)) != len(self.depends_on)
            or self.operation_id in self.depends_on
        ):
            raise ValueError("Invalid dependencies")
        if self.base_from_operation and self.base_from_operation not in self.depends_on:
            raise ValueError("Predecessor must be a dependency")
        if (
            not self.client_recorded_at.endswith("Z")
            or datetime.fromisoformat(self.client_recorded_at).tzinfo is None
        ):
            raise ValueError("UTC timestamp required")
        for day in [self.local_date, self.payload.context.day]:
            if day and date.fromisoformat(day).isoformat() != day:
                raise ValueError("Calendar date required")
        return self


def checked_intent(raw):
    # Hash the exact original object, without adding optional reference nulls.
    body = canonical(raw)
    if len(body.encode()) > 12288:
        raise ValueError("INTENT_TOO_LARGE")
    Intent.model_validate(raw)
    return raw


class Empty(Wire):
    pass


class Push(Wire):
    protocol_version: Version
    operations: Annotated[list[dict], Field(min_length=1, max_length=20)]

    @model_validator(mode="after")
    def all_valid(self):
        for raw in self.operations:
            checked_intent(raw)
        ids = [raw["operation_id"] for raw in self.operations]
        if len(set(ids)) != len(ids):
            raise ValueError("Duplicate operation UUID")
        return self


class ReceiptQuery(Wire):
    operation_ids: Annotated[list[Uuid], Field(min_length=1, max_length=20)]


class AdoptionEntry(Wire):
    operation_id: Uuid
    intent_sha256: Hash
    provenance: Literal["unbound", "restored"]
    source_device_id: Uuid | None


class Adopt(Wire):
    operations: Annotated[list[AdoptionEntry], Field(min_length=1, max_length=20)]
    reason: Reason


class Resolve(Wire):
    operation: dict
    observed_revision: Annotated[int, Field(ge=0, le=9007199254740991)]
    action: Literal["keep_local", "keep_server", "retain_draft"]
    reason: Reason
    children: Literal["preserve_blocked"]

    @model_validator(mode="after")
    def valid_intent(self):
        checked_intent(self.operation)
        return self


class Supersede(Wire):
    original_operation_id: Uuid
    operation: dict
    reason: Reason
    children: Literal["preserve_blocked"]

    @model_validator(mode="after")
    def valid_intent(self):
        checked_intent(self.operation)
        return self
