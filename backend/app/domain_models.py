"""Owned execution records. Immutable snapshots are separate from mutable definitions."""

import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base


class Record:
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


def owned(name):
    return (
        UniqueConstraint("id", "owner_id", name=f"uq_{name}_owner"),
        CheckConstraint("revision > 0", name=f"ck_{name}_revision"),
    )


def cycle_link(name):
    return ForeignKeyConstraint(
        ["cycle_id", "owner_id"], ["cycles.id", "cycles.owner_id"], name=f"fk_{name}_cycle"
    )


class Cycle(Record, Base):
    __tablename__ = "cycles"
    __table_args__ = (
        *owned("cycles"),
        ForeignKeyConstraint(["vision_id", "owner_id"], ["visions.id", "visions.owner_id"]),
        CheckConstraint("end_date = start_date + 83", name="ck_cycle_84"),
        CheckConstraint("status IN ('draft','active','review','archived')", name="ck_cycle_status"),
        CheckConstraint(
            "identity IN ('explorer','builder','athlete','zen','scholar')", name="ck_cycle_identity"
        ),
        CheckConstraint(
            "color IN ('#E24A33','#4CAF50','#1E293B','#FFF975','#2E7D32')", name="ck_cycle_color"
        ),
        Index(
            "uq_active_cycle", "owner_id", unique=True, postgresql_where=text("status = 'active'")
        ),
    )
    vision_id: Mapped[uuid.UUID | None] = mapped_column()
    vision_snapshot: Mapped[dict] = mapped_column(JSONB, default=dict)
    title: Mapped[str] = mapped_column(String(160))
    mission: Mapped[str] = mapped_column(String(2000))
    identity: Mapped[str] = mapped_column(String(16))
    color: Mapped[str] = mapped_column(String(7))
    timezone: Mapped[str] = mapped_column(String(64))
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(16), default="draft")
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Goal(Record, Base):
    __tablename__ = "goals"
    __table_args__ = (
        *owned("goals"),
        cycle_link("goals"),
        UniqueConstraint("id", "cycle_id", "owner_id"),
        CheckConstraint("baseline != target", name="ck_goal_target"),
    )
    cycle_id: Mapped[uuid.UUID] = mapped_column(index=True)
    title: Mapped[str] = mapped_column(String(160))
    motivation: Mapped[str] = mapped_column(String(2000), default="")
    baseline: Mapped[Decimal] = mapped_column(Numeric(18, 6))
    target: Mapped[Decimal] = mapped_column(Numeric(18, 6))
    unit: Mapped[str] = mapped_column(String(40), default="")
    target_date: Mapped[date] = mapped_column(Date)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class Outcome(Record, Base):
    __tablename__ = "outcomes"
    __table_args__ = (
        *owned("outcomes"),
        ForeignKeyConstraint(["goal_id", "owner_id"], ["goals.id", "goals.owner_id"]),
    )
    goal_id: Mapped[uuid.UUID] = mapped_column(index=True)
    local_date: Mapped[date] = mapped_column(Date)
    value: Mapped[Decimal] = mapped_column(Numeric(18, 6))
    note: Mapped[str] = mapped_column(String(2000), default="")


class Habit(Record, Base):
    __tablename__ = "habits"
    __table_args__ = (
        *owned("habits"),
        cycle_link("habits"),
        UniqueConstraint("id", "cycle_id", "owner_id"),
        ForeignKeyConstraint(
            ["goal_id", "cycle_id", "owner_id"], ["goals.id", "goals.cycle_id", "goals.owner_id"]
        ),
    )
    cycle_id: Mapped[uuid.UUID] = mapped_column(index=True)
    goal_id: Mapped[uuid.UUID] = mapped_column()
    title: Mapped[str] = mapped_column(String(160))
    note: Mapped[str] = mapped_column(String(2000), default="")
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Schedule(Record, Base):
    __tablename__ = "schedules"
    __table_args__ = (
        *owned("schedules"),
        ForeignKeyConstraint(["habit_id", "owner_id"], ["habits.id", "habits.owner_id"]),
        UniqueConstraint("habit_id", "effective_week"),
        CheckConstraint("effective_week BETWEEN 1 AND 12", name="ck_schedule_week"),
        CheckConstraint("kind IN ('daily','weekdays','quota')", name="ck_schedule_kind"),
        CheckConstraint(
            "target_type IN ('binary','count','duration','quantity')", name="ck_schedule_type"
        ),
        CheckConstraint(
            "target > 0 AND (target_type != 'binary' OR target = 1)", name="ck_schedule_target"
        ),
        CheckConstraint("quota BETWEEN 1 AND 21", name="ck_schedule_quota"),
        CheckConstraint(
            "start_date IS NULL OR end_date IS NULL OR start_date <= end_date",
            name="ck_schedule_dates",
        ),
        CheckConstraint(
            "target_type != 'count' OR target = trunc(target)", name="ck_schedule_count"
        ),
    )
    habit_id: Mapped[uuid.UUID] = mapped_column(index=True)
    effective_week: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(String(16))
    weekdays: Mapped[list] = mapped_column(JSONB, default=list)
    quota: Mapped[int] = mapped_column(Integer, default=1)
    target_type: Mapped[str] = mapped_column(String(16))
    target: Mapped[Decimal] = mapped_column(Numeric(18, 6))
    unit: Mapped[str] = mapped_column(String(40), default="")
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    start_date: Mapped[date | None] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date)


class Week(Record, Base):
    __tablename__ = "weekly_plans"
    __table_args__ = (
        *owned("weekly_plans"),
        cycle_link("weekly_plans"),
        UniqueConstraint("cycle_id", "number"),
        UniqueConstraint("id", "cycle_id", "owner_id"),
        CheckConstraint("number BETWEEN 1 AND 12", name="ck_plan_week"),
    )
    cycle_id: Mapped[uuid.UUID] = mapped_column(index=True)
    number: Mapped[int] = mapped_column(Integer)
    confirmed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Occurrence(Record, Base):
    __tablename__ = "occurrences"
    __table_args__ = (
        *owned("occurrences"),
        cycle_link("occurrences"),
        ForeignKeyConstraint(
            ["week_id", "cycle_id", "owner_id"],
            ["weekly_plans.id", "weekly_plans.cycle_id", "weekly_plans.owner_id"],
        ),
        ForeignKeyConstraint(
            ["habit_id", "cycle_id", "owner_id"],
            ["habits.id", "habits.cycle_id", "habits.owner_id"],
        ),
        ForeignKeyConstraint(["schedule_id", "owner_id"], ["schedules.id", "schedules.owner_id"]),
        ForeignKeyConstraint(
            ["goal_id", "cycle_id", "owner_id"], ["goals.id", "goals.cycle_id", "goals.owner_id"]
        ),
        UniqueConstraint("id", "cycle_id", "owner_id"),
        UniqueConstraint("week_id", "key"),
        CheckConstraint("target > 0", name="ck_occurrence_target"),
    )
    cycle_id: Mapped[uuid.UUID] = mapped_column(index=True)
    week_id: Mapped[uuid.UUID] = mapped_column(index=True)
    habit_id: Mapped[uuid.UUID | None] = mapped_column()
    schedule_id: Mapped[uuid.UUID | None] = mapped_column()
    goal_id: Mapped[uuid.UUID] = mapped_column()
    key: Mapped[str] = mapped_column(String(160))
    title: Mapped[str] = mapped_column(String(160))
    scheduled_date: Mapped[date | None] = mapped_column(Date)
    due_date: Mapped[date] = mapped_column(Date)
    slot: Mapped[int] = mapped_column(Integer, default=0)
    target_type: Mapped[str] = mapped_column(String(16))
    target: Mapped[Decimal] = mapped_column(Numeric(18, 6))
    unit: Mapped[str] = mapped_column(String(40), default="")


class Activity(Record, Base):
    __tablename__ = "activities"
    __table_args__ = (
        *owned("activities"),
        cycle_link("activities"),
        ForeignKeyConstraint(
            ["occurrence_id", "cycle_id", "owner_id"],
            ["occurrences.id", "occurrences.cycle_id", "occurrences.owner_id"],
        ),
        ForeignKeyConstraint(
            ["habit_id", "cycle_id", "owner_id"],
            ["habits.id", "habits.cycle_id", "habits.owner_id"],
        ),
        UniqueConstraint("occurrence_id"),
        CheckConstraint("value >= 0", name="ck_activity_value"),
        CheckConstraint("status IN ('recorded','skipped','missed')", name="ck_activity_status"),
        CheckConstraint(
            "status != 'skipped' OR length(reason) > 0", name="ck_activity_skip_reason"
        ),
    )
    cycle_id: Mapped[uuid.UUID] = mapped_column(index=True)
    occurrence_id: Mapped[uuid.UUID | None] = mapped_column()
    habit_id: Mapped[uuid.UUID | None] = mapped_column()
    local_date: Mapped[date] = mapped_column(Date)
    value: Mapped[Decimal] = mapped_column(Numeric(18, 6))
    status: Mapped[str] = mapped_column(String(16))
    reason: Mapped[str] = mapped_column(String(1000), default="")
    note: Mapped[str] = mapped_column(String(2000), default="")


class Journal(Record, Base):
    """Separate typed check-ins, notes, reviews and retrospectives; unique natural keys."""

    __tablename__ = "journals"
    __table_args__ = (
        *owned("journals"),
        cycle_link("journals"),
        UniqueConstraint("owner_id", "key"),
        Index(
            "uq_daily_journal",
            "owner_id",
            "local_date",
            "kind",
            unique=True,
            postgresql_where=text("kind IN ('morning','evening','note')"),
        ),
        Index(
            "uq_cycle_journal",
            "cycle_id",
            "week",
            unique=True,
            postgresql_where=text("kind = 'review'"),
        ),
        Index(
            "uq_retrospective",
            "cycle_id",
            unique=True,
            postgresql_where=text("kind = 'retrospective'"),
        ),
        CheckConstraint(
            "(kind IN ('morning','evening','note') AND local_date IS NOT NULL AND week IS NULL) "
            "OR (kind = 'review' AND week IS NOT NULL AND week BETWEEN 1 AND 12 "
            "AND local_date IS NULL) OR (kind = 'retrospective' "
            "AND week IS NULL AND local_date IS NULL)",
            name="ck_journal_shape",
        ),
        CheckConstraint(
            "kind IN ('morning','evening','note','review','retrospective')", name="ck_journal_kind"
        ),
    )
    cycle_id: Mapped[uuid.UUID] = mapped_column(index=True)
    kind: Mapped[str] = mapped_column(String(16))
    key: Mapped[str] = mapped_column(String(100))
    local_date: Mapped[date | None] = mapped_column(Date)
    week: Mapped[int | None] = mapped_column(Integer)
    data: Mapped[dict] = mapped_column(JSONB)


class Audit(Record, Base):
    __tablename__ = "domain_audit"
    __table_args__ = (
        *owned("domain_audit"),
        cycle_link("domain_audit"),
        UniqueConstraint("entity_id", "revision"),
    )
    cycle_id: Mapped[uuid.UUID] = mapped_column(index=True)
    entity_id: Mapped[uuid.UUID] = mapped_column(index=True)
    entity_type: Mapped[str] = mapped_column(String(32))
    reason: Mapped[str] = mapped_column(String(1000))
    snapshot: Mapped[dict] = mapped_column(JSONB)
