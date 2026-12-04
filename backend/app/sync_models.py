"""Owned synchronisation records; no bearer secrets or local vault keys."""

import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base


class OwnerState(Base):
    __tablename__ = "sync_owner_state"
    __table_args__ = (
        CheckConstraint("committed_seq BETWEEN 0 AND 9007199254740991", name="ck_sync_seq"),
        CheckConstraint("protocol_version = 1", name="ck_sync_protocol"),
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    stream_epoch: Mapped[uuid.UUID] = mapped_column(default=uuid.uuid4)
    committed_seq: Mapped[int] = mapped_column(BigInteger, default=0)
    protocol_version: Mapped[int] = mapped_column(Integer, default=1)


class Device(Base):
    __tablename__ = "sync_devices"
    __table_args__ = (
        UniqueConstraint("id", "owner_id", name="uq_sync_device_owner"),
        CheckConstraint("credential_version = 1", name="ck_device_credential_version"),
    )
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    secret_hash: Mapped[str] = mapped_column(String(64))
    credential_version: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Submission(Base):
    """Immutable submitted intent, including nonterminal dependency/declaration waits."""

    __tablename__ = "sync_submissions"
    __table_args__ = (
        ForeignKeyConstraint(
            ["actor_device_id", "owner_id"], ["sync_devices.id", "sync_devices.owner_id"]
        ),
        CheckConstraint("octet_length(intent::text) <= 24576", name="ck_submission_size"),
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    operation_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    actor_device_id: Mapped[uuid.UUID] = mapped_column()
    intent_sha256: Mapped[str] = mapped_column(String(64))
    intent: Mapped[dict] = mapped_column(JSONB)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Receipt(Base):
    __tablename__ = "sync_receipts"
    __table_args__ = (
        ForeignKeyConstraint(
            ["owner_id", "operation_id"],
            ["sync_submissions.owner_id", "sync_submissions.operation_id"],
        ),
        CheckConstraint("status IN ('accepted','conflict','rejected')", name="ck_receipt_status"),
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    operation_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    intent_sha256: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(16))
    result: Mapped[dict] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ChangeGroup(Base):
    __tablename__ = "sync_change_groups"
    __table_args__ = (
        ForeignKeyConstraint(
            ["actor_device_id", "owner_id"], ["sync_devices.id", "sync_devices.owner_id"]
        ),
        ForeignKeyConstraint(
            ["owner_id", "operation_id"],
            ["sync_submissions.owner_id", "sync_submissions.operation_id"],
        ),
        CheckConstraint(
            "seq BETWEEN 1 AND 9007199254740991 AND event_count BETWEEN 1 AND 5000",
            name="ck_change_group",
        ),
        CheckConstraint("byte_count BETWEEN 1 AND 8388608", name="ck_change_bytes"),
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    stream_epoch: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    seq: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    operation_id: Mapped[uuid.UUID | None] = mapped_column()
    actor_device_id: Mapped[uuid.UUID | None] = mapped_column()
    event_count: Mapped[int] = mapped_column(Integer)
    byte_count: Mapped[int] = mapped_column(Integer)
    digest: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ChangeEvent(Base):
    __tablename__ = "sync_change_events"
    __table_args__ = (
        ForeignKeyConstraint(
            ["owner_id", "stream_epoch", "seq"],
            [
                "sync_change_groups.owner_id",
                "sync_change_groups.stream_epoch",
                "sync_change_groups.seq",
            ],
        ),
        CheckConstraint("event_index >= 0", name="ck_event_index"),
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    stream_epoch: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    seq: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    event_index: Mapped[int] = mapped_column(Integer, primary_key=True)
    body: Mapped[dict] = mapped_column(JSONB)


class Alias(Base):
    __tablename__ = "sync_aliases"
    __table_args__ = (
        ForeignKeyConstraint(
            ["device_id", "owner_id"], ["sync_devices.id", "sync_devices.owner_id"]
        ),
        ForeignKeyConstraint(
            ["owner_id", "creation_operation_id"],
            ["sync_submissions.owner_id", "sync_submissions.operation_id"],
        ),
        CheckConstraint("entity_type IN ('vision','journal')", name="ck_alias_type"),
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    device_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    local_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    entity_type: Mapped[str] = mapped_column(String(16))
    canonical_id: Mapped[uuid.UUID] = mapped_column()
    creation_operation_id: Mapped[uuid.UUID] = mapped_column()


class Conflict(Base):
    __tablename__ = "sync_conflicts"
    __table_args__ = (
        ForeignKeyConstraint(
            ["owner_id", "operation_id"],
            ["sync_submissions.owner_id", "sync_submissions.operation_id"],
        ),
        UniqueConstraint("owner_id", "operation_id", name="uq_sync_conflict_operation"),
        ForeignKeyConstraint(
            ["owner_id", "resolution_operation_id"],
            ["sync_submissions.owner_id", "sync_submissions.operation_id"],
        ),
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    operation_id: Mapped[uuid.UUID] = mapped_column()
    reason: Mapped[str] = mapped_column(String(64))
    versions: Mapped[dict] = mapped_column(JSONB)
    resolution_operation_id: Mapped[uuid.UUID | None] = mapped_column()


class Resolution(Base):
    __tablename__ = "sync_resolutions"
    __table_args__ = (
        ForeignKeyConstraint(
            ["actor_device_id", "owner_id"], ["sync_devices.id", "sync_devices.owner_id"]
        ),
        ForeignKeyConstraint(
            ["owner_id", "operation_id"],
            ["sync_submissions.owner_id", "sync_submissions.operation_id"],
        ),
        ForeignKeyConstraint(
            ["owner_id", "original_operation_id"],
            ["sync_submissions.owner_id", "sync_submissions.operation_id"],
        ),
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    operation_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    original_operation_id: Mapped[uuid.UUID] = mapped_column(index=True)
    actor_device_id: Mapped[uuid.UUID] = mapped_column()
    action: Mapped[str] = mapped_column(String(32))
    evidence: Mapped[dict] = mapped_column(JSONB)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Adoption(Base):
    __tablename__ = "sync_adoptions"
    __table_args__ = (
        ForeignKeyConstraint(
            ["device_id", "owner_id"], ["sync_devices.id", "sync_devices.owner_id"]
        ),
        ForeignKeyConstraint(
            ["source_device_id", "owner_id"], ["sync_devices.id", "sync_devices.owner_id"]
        ),
        CheckConstraint("provenance IN ('unbound','restored')", name="ck_adoption_provenance"),
        CheckConstraint(
            "(provenance='unbound' AND source_device_id IS NULL) OR "
            "(provenance='restored' AND source_device_id IS NOT NULL)",
            name="ck_adoption_source",
        ),
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    operation_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    device_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    source_device_id: Mapped[uuid.UUID | None] = mapped_column()
    provenance: Mapped[str] = mapped_column(String(16))
    intent_sha256: Mapped[str] = mapped_column(String(64))
    reason: Mapped[str] = mapped_column(String(1000))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Bootstrap(Base):
    __tablename__ = "sync_bootstraps"
    __table_args__ = (
        ForeignKeyConstraint(
            ["device_id", "owner_id"], ["sync_devices.id", "sync_devices.owner_id"]
        ),
        CheckConstraint(
            "cut_seq BETWEEN 0 AND 9007199254740991 AND item_count >= 0 "
            "AND byte_count BETWEEN 0 AND 67108864",
            name="ck_bootstrap_bounds",
        ),
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    device_id: Mapped[uuid.UUID] = mapped_column()
    stream_epoch: Mapped[uuid.UUID] = mapped_column()
    cut_seq: Mapped[int] = mapped_column(BigInteger)
    item_count: Mapped[int] = mapped_column(Integer)
    byte_count: Mapped[int] = mapped_column(Integer)
    digest: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class BootstrapItem(Base):
    __tablename__ = "sync_bootstrap_items"
    __table_args__ = (
        ForeignKeyConstraint(
            ["owner_id", "snapshot_id"], ["sync_bootstraps.owner_id", "sync_bootstraps.id"]
        ),
        CheckConstraint("item_index >= 0", name="ck_bootstrap_index"),
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    snapshot_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    item_index: Mapped[int] = mapped_column(Integer, primary_key=True)
    body: Mapped[dict] = mapped_column(JSONB)


SYNC_TABLES = [
    OwnerState,
    Device,
    Submission,
    Receipt,
    ChangeGroup,
    ChangeEvent,
    Alias,
    Conflict,
    Resolution,
    Adoption,
    Bootstrap,
    BootstrapItem,
]
