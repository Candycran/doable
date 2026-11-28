"""Identity, revocable sessions, login challenges and owned versioned visions."""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def timestamp(name, nullable=False, default=False):
    return sa.Column(
        name,
        sa.DateTime(timezone=True),
        nullable=nullable,
        server_default=sa.func.now() if default else None,
    )


def upgrade():
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("issuer", sa.String(255), nullable=False),
        sa.Column("subject", sa.String(255), nullable=False),
        timestamp("created_at", default=True),
        sa.UniqueConstraint("issuer", "subject", name="uq_users_identity"),
    )
    op.create_table(
        "auth_sessions",
        sa.Column("token_hash", sa.String(64), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        timestamp("expires_at"),
        timestamp("revoked_at", nullable=True),
        timestamp("created_at", default=True),
    )
    op.create_index("ix_auth_sessions_user_id", "auth_sessions", ["user_id"])
    op.create_index("ix_auth_sessions_expires_at", "auth_sessions", ["expires_at"])
    op.create_table(
        "login_challenges",
        sa.Column("token_hash", sa.String(64), primary_key=True),
        sa.Column("nonce_hash", sa.String(64), nullable=False),
        timestamp("expires_at"),
        timestamp("used_at", nullable=True),
    )
    op.create_index("ix_login_challenges_expires_at", "login_challenges", ["expires_at"])
    op.create_table(
        "rate_limits",
        sa.Column("bucket_hash", sa.String(64), primary_key=True),
        timestamp("window_start"),
        sa.Column("count", sa.Integer(), nullable=False),
    )
    op.create_index("ix_rate_limits_window_start", "rate_limits", ["window_start"])
    op.create_table(
        "visions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("owner_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("vision", sa.Text(), nullable=False),
        sa.Column("annual_direction", sa.Text(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        timestamp("archived_at", nullable=True),
        timestamp("created_at", default=True),
        timestamp("updated_at", default=True),
        sa.UniqueConstraint("id", "owner_id", name="uq_visions_owner"),
        sa.CheckConstraint("revision > 0", name="ck_visions_revision"),
        sa.CheckConstraint("char_length(vision) BETWEEN 1 AND 4000", name="ck_visions_text"),
        sa.CheckConstraint("char_length(annual_direction) <= 2000", name="ck_visions_annual"),
        sa.CheckConstraint("char_length(reason) <= 2000", name="ck_visions_reason"),
    )
    op.create_index("ix_visions_owner_id", "visions", ["owner_id"])
    op.create_table(
        "vision_revisions",
        sa.Column("vision_id", sa.Uuid(), primary_key=True),
        sa.Column("revision", sa.Integer(), primary_key=True),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("vision", sa.Text(), nullable=False),
        sa.Column("annual_direction", sa.Text(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        timestamp("archived_at", nullable=True),
        timestamp("recorded_at", default=True),
        sa.ForeignKeyConstraint(
            ["vision_id", "owner_id"], ["visions.id", "visions.owner_id"], name="fk_revision_owner"
        ),
        sa.CheckConstraint("revision > 0", name="ck_history_revision"),
    )


def downgrade():
    for name in [
        "vision_revisions",
        "visions",
        "rate_limits",
        "login_challenges",
        "auth_sessions",
        "users",
    ]:
        op.drop_table(name)
