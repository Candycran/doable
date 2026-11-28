"""Allowlisted Phase 02 request contracts. No arbitrary stored JSON from callers."""

import uuid
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import Field, field_validator, model_validator

from app.schemas import StrictInput

Number = Annotated[Decimal, Field(max_digits=18, decimal_places=6, allow_inf_nan=False)]
Positive = Annotated[Number, Field(gt=0)]
Nonnegative = Annotated[Number, Field(ge=0)]
Title = Annotated[str, Field(min_length=1, max_length=160)]
Note = Annotated[str, Field(max_length=2000)]
Reason = Annotated[str, Field(min_length=1, max_length=1000)]
Identity = Literal["explorer", "builder", "athlete", "zen", "scholar"]
Color = Literal["#E24A33", "#4CAF50", "#1E293B", "#FFF975", "#2E7D32"]
WeekNumber = Annotated[int, Field(ge=1, le=12)]
Rating = Annotated[int, Field(ge=1, le=5, strict=True)]


class NewCycle(StrictInput):
    id: uuid.UUID
    title: Title
    mission: Note
    identity: Identity
    color: Color
    start_date: date
    timezone: Annotated[str, Field(max_length=64)]
    vision_id: uuid.UUID | None = None

    @field_validator("timezone")
    @classmethod
    def valid_timezone(cls, value):
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("IANA timezone required") from None
        return value

    @field_validator("start_date")
    @classmethod
    def supported_date(cls, value):
        if not date(1900, 1, 1) <= value <= date(2099, 1, 1):
            raise ValueError("Date outside supported calendar range")
        return value


class CycleEdit(StrictInput):
    title: Title
    mission: Note
    identity: Identity
    color: Color


class ReasonInput(StrictInput):
    reason: Reason


class CopyCycle(NewCycle):
    habit_ids: list[uuid.UUID] = Field(max_length=100)


class GoalInput(StrictInput):
    id: uuid.UUID
    title: Title
    motivation: Note = ""
    baseline: Number
    target: Number
    unit: Annotated[str, Field(max_length=40)] = ""
    target_date: date

    @model_validator(mode="after")
    def measurable(self):
        if self.baseline == self.target:
            raise ValueError("Baseline and target must differ")
        return self


class GoalEdit(GoalInput):
    active: bool = True
    reason: Reason


class OutcomeInput(StrictInput):
    id: uuid.UUID
    local_date: date
    value: Number
    note: Note = ""
    reason: Annotated[str, Field(max_length=1000)] = ""


class ScheduleInput(StrictInput):
    id: uuid.UUID
    effective_week: WeekNumber
    kind: Literal["daily", "weekdays", "quota"]
    weekdays: list[Annotated[int, Field(ge=1, le=7, strict=True)]] = Field(
        default_factory=list, max_length=7
    )
    quota: Annotated[int, Field(ge=1, le=21, strict=True)] = 1
    target_type: Literal["binary", "count", "duration", "quantity"]
    target: Positive
    unit: Annotated[str, Field(max_length=40)] = ""
    enabled: bool = True
    start_date: date | None = None
    end_date: date | None = None

    @model_validator(mode="after")
    def consistent(self):
        if self.start_date and self.end_date and self.start_date > self.end_date:
            raise ValueError("Schedule date range is reversed")
        if self.kind == "weekdays" and (
            not self.weekdays or len(set(self.weekdays)) != len(self.weekdays)
        ):
            raise ValueError("Unique weekdays required")
        if self.kind != "weekdays" and self.weekdays:
            raise ValueError("Weekdays apply only to selected-weekday schedules")
        if self.target_type == "binary" and self.target != 1:
            raise ValueError("Binary target is one")
        if self.target_type == "count" and self.target != self.target.to_integral_value():
            raise ValueError("Count target must be integral")
        return self


class HabitInput(StrictInput):
    id: uuid.UUID
    goal_id: uuid.UUID
    title: Title
    note: Note = ""
    schedule: ScheduleInput


class HabitEdit(StrictInput):
    title: Title
    note: Note = ""


class OneOff(StrictInput):
    id: uuid.UUID
    goal_id: uuid.UUID
    title: Title
    scheduled_date: date
    target_type: Literal["binary", "count", "duration", "quantity"]
    target: Positive
    unit: Annotated[str, Field(max_length=40)] = ""

    @model_validator(mode="after")
    def consistent(self):
        if self.target_type == "binary" and self.target != 1:
            raise ValueError("Binary target is one")
        if self.target_type == "count" and self.target != self.target.to_integral_value():
            raise ValueError("Count target must be integral")
        return self


class Confirm(StrictInput):
    one_offs: list[OneOff] = Field(default_factory=list, max_length=50)


class WeekRevision(Confirm):
    reason: Reason


class ActivityInput(StrictInput):
    id: uuid.UUID
    local_date: date
    value: Nonnegative
    status: Literal["recorded", "skipped", "missed"] = "recorded"
    reason: Annotated[str, Field(max_length=1000)] = ""
    note: Note = ""

    @model_validator(mode="after")
    def skip_reason(self):
        if self.status == "skipped" and not self.reason:
            raise ValueError("Skipped activities require a reason")
        if self.status != "recorded" and self.value != 0:
            raise ValueError("Skipped/missed activities have zero actual value")
        return self


class ExtraActivity(ActivityInput):
    habit_id: uuid.UUID


class Morning(StrictInput):
    mood: Rating | None = None
    sleep_quality: Rating | None = None
    energy: Rating | None = None
    intention: Note = ""
    obstacle: Note = ""
    note: Note = ""


class Evening(StrictInput):
    mood: Rating | None = None
    energy: Rating | None = None
    productivity: Rating | None = None
    went_well: Note = ""
    blockers: Note = ""
    change_tomorrow: Note = ""
    reflection: Note = ""


class DailyNote(StrictInput):
    note: Note


class Review(StrictInput):
    wins: Note = ""
    blockers: Note = ""
    lessons: Note = ""
    next_adjustments: Note = ""
    confidence: Rating | None = None


class Retrospective(StrictInput):
    wins: Note = ""
    unfinished_work: Note = ""
    lessons: Note = ""
    next_cycle: Note = ""
    reset_week: bool = False


class MorningSave(StrictInput):
    cycle_id: uuid.UUID
    data: Morning
    reason: Annotated[str, Field(max_length=1000)] = ""


class EveningSave(StrictInput):
    cycle_id: uuid.UUID
    data: Evening
    reason: Annotated[str, Field(max_length=1000)] = ""


class NoteSave(StrictInput):
    cycle_id: uuid.UUID
    data: DailyNote
    reason: Annotated[str, Field(max_length=1000)] = ""


class ReviewSave(StrictInput):
    data: Review
    reason: Annotated[str, Field(max_length=1000)] = ""


class RetrospectiveSave(StrictInput):
    data: Retrospective
    reason: Annotated[str, Field(max_length=1000)] = ""
