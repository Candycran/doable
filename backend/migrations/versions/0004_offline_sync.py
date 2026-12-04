"""Add owned sync publication and receipts; preserve all Phase 02 rows."""

from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

# Frozen explicit DDL: this migration never imports live application metadata.
DDL = [
    """CREATE TABLE sync_devices (
    id UUID NOT NULL,
    owner_id UUID NOT NULL,
    secret_hash VARCHAR(64) NOT NULL,
    credential_version INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    revoked_at TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (id),
    CONSTRAINT uq_sync_device_owner UNIQUE (id, owner_id),
    CONSTRAINT ck_device_credential_version CHECK (credential_version = 1),
    FOREIGN KEY(owner_id) REFERENCES users (id)
)""",
    """CREATE INDEX ix_sync_devices_owner_id ON sync_devices (owner_id)""",
    """CREATE TABLE sync_owner_state (
    owner_id UUID NOT NULL,
    stream_epoch UUID NOT NULL,
    committed_seq BIGINT NOT NULL,
    protocol_version INTEGER NOT NULL,
    PRIMARY KEY (owner_id),
    CONSTRAINT ck_sync_seq CHECK (committed_seq BETWEEN 0 AND 9007199254740991),
    CONSTRAINT ck_sync_protocol CHECK (protocol_version = 1),
    FOREIGN KEY(owner_id) REFERENCES users (id)
)""",
    """CREATE TABLE sync_adoptions (
    owner_id UUID NOT NULL,
    operation_id UUID NOT NULL,
    device_id UUID NOT NULL,
    source_device_id UUID,
    provenance VARCHAR(16) NOT NULL,
    intent_sha256 VARCHAR(64) NOT NULL,
    reason VARCHAR(1000) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (owner_id, operation_id, device_id),
    FOREIGN KEY(device_id, owner_id) REFERENCES sync_devices (id, owner_id),
    FOREIGN KEY(source_device_id, owner_id) REFERENCES sync_devices (id, owner_id),
    CONSTRAINT ck_adoption_provenance CHECK (provenance IN ('unbound','restored')),
    CONSTRAINT ck_adoption_source CHECK ((provenance='unbound' AND source_device_id IS NULL)
        OR (provenance='restored' AND source_device_id IS NOT NULL))
)""",
    """CREATE TABLE sync_bootstraps (
    owner_id UUID NOT NULL,
    id UUID NOT NULL,
    device_id UUID NOT NULL,
    stream_epoch UUID NOT NULL,
    cut_seq BIGINT NOT NULL,
    item_count INTEGER NOT NULL,
    byte_count INTEGER NOT NULL,
    digest VARCHAR(64) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (owner_id, id),
    FOREIGN KEY(device_id, owner_id) REFERENCES sync_devices (id, owner_id),
    CONSTRAINT ck_bootstrap_bounds CHECK (cut_seq BETWEEN 0 AND 9007199254740991
        AND item_count >= 0 AND byte_count BETWEEN 0 AND 67108864)
)""",
    """CREATE TABLE sync_submissions (
    owner_id UUID NOT NULL,
    operation_id UUID NOT NULL,
    actor_device_id UUID NOT NULL,
    intent_sha256 VARCHAR(64) NOT NULL,
    intent JSONB NOT NULL,
    received_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (owner_id, operation_id),
    FOREIGN KEY(actor_device_id, owner_id) REFERENCES sync_devices (id, owner_id),
    CONSTRAINT ck_submission_size CHECK (octet_length(intent::text) <= 24576),
    FOREIGN KEY(owner_id) REFERENCES users (id)
)""",
    """CREATE TABLE sync_aliases (
    owner_id UUID NOT NULL,
    device_id UUID NOT NULL,
    local_id UUID NOT NULL,
    entity_type VARCHAR(16) NOT NULL,
    canonical_id UUID NOT NULL,
    creation_operation_id UUID NOT NULL,
    PRIMARY KEY (owner_id, device_id, local_id),
    FOREIGN KEY(device_id, owner_id) REFERENCES sync_devices (id, owner_id),
    FOREIGN KEY(owner_id, creation_operation_id)
        REFERENCES sync_submissions (owner_id, operation_id),
    CONSTRAINT ck_alias_type CHECK (entity_type IN ('vision','journal'))
)""",
    """CREATE TABLE sync_bootstrap_items (
    owner_id UUID NOT NULL,
    snapshot_id UUID NOT NULL,
    item_index INTEGER NOT NULL,
    body JSONB NOT NULL,
    PRIMARY KEY (owner_id, snapshot_id, item_index),
    FOREIGN KEY(owner_id, snapshot_id) REFERENCES sync_bootstraps (owner_id, id),
    CONSTRAINT ck_bootstrap_index CHECK (item_index >= 0)
)""",
    """CREATE TABLE sync_change_groups (
    owner_id UUID NOT NULL,
    stream_epoch UUID NOT NULL,
    seq BIGINT NOT NULL,
    operation_id UUID,
    actor_device_id UUID,
    event_count INTEGER NOT NULL,
    byte_count INTEGER NOT NULL,
    digest VARCHAR(64) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (owner_id, stream_epoch, seq),
    FOREIGN KEY(actor_device_id, owner_id) REFERENCES sync_devices (id, owner_id),
    FOREIGN KEY(owner_id, operation_id) REFERENCES sync_submissions (owner_id, operation_id),
    CONSTRAINT ck_change_group CHECK (seq BETWEEN 1 AND 9007199254740991
        AND event_count BETWEEN 1 AND 5000),
    CONSTRAINT ck_change_bytes CHECK (byte_count BETWEEN 1 AND 8388608),
    FOREIGN KEY(owner_id) REFERENCES users (id)
)""",
    """CREATE TABLE sync_conflicts (
    owner_id UUID NOT NULL,
    id UUID NOT NULL,
    operation_id UUID NOT NULL,
    reason VARCHAR(64) NOT NULL,
    versions JSONB NOT NULL,
    resolution_operation_id UUID,
    PRIMARY KEY (owner_id, id),
    FOREIGN KEY(owner_id, operation_id) REFERENCES sync_submissions (owner_id, operation_id),
    CONSTRAINT uq_sync_conflict_operation UNIQUE (owner_id, operation_id),
    FOREIGN KEY(owner_id, resolution_operation_id)
        REFERENCES sync_submissions (owner_id, operation_id)
)""",
    """CREATE TABLE sync_receipts (
    owner_id UUID NOT NULL,
    operation_id UUID NOT NULL,
    intent_sha256 VARCHAR(64) NOT NULL,
    status VARCHAR(16) NOT NULL,
    result JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (owner_id, operation_id),
    FOREIGN KEY(owner_id, operation_id) REFERENCES sync_submissions (owner_id, operation_id),
    CONSTRAINT ck_receipt_status CHECK (status IN ('accepted','conflict','rejected'))
)""",
    """CREATE TABLE sync_resolutions (
    owner_id UUID NOT NULL,
    operation_id UUID NOT NULL,
    original_operation_id UUID NOT NULL,
    actor_device_id UUID NOT NULL,
    action VARCHAR(32) NOT NULL,
    evidence JSONB NOT NULL,
    received_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (owner_id, operation_id),
    FOREIGN KEY(actor_device_id, owner_id) REFERENCES sync_devices (id, owner_id),
    FOREIGN KEY(owner_id, operation_id) REFERENCES sync_submissions (owner_id, operation_id),
    FOREIGN KEY(owner_id, original_operation_id)
        REFERENCES sync_submissions (owner_id, operation_id)
)""",
    """CREATE INDEX ix_sync_resolutions_original_operation_id
        ON sync_resolutions (original_operation_id)""",
    """CREATE TABLE sync_change_events (
    owner_id UUID NOT NULL,
    stream_epoch UUID NOT NULL,
    seq BIGINT NOT NULL,
    event_index INTEGER NOT NULL,
    body JSONB NOT NULL,
    PRIMARY KEY (owner_id, stream_epoch, seq, event_index),
    FOREIGN KEY(owner_id, stream_epoch, seq)
        REFERENCES sync_change_groups (owner_id, stream_epoch, seq),
    CONSTRAINT ck_event_index CHECK (event_index >= 0)
)""",
]

IMMUTABLE = [
    "sync_submissions",
    "sync_receipts",
    "sync_change_groups",
    "sync_change_events",
    "sync_aliases",
    "sync_resolutions",
    "sync_adoptions",
    "sync_bootstrap_items",
]


def upgrade():
    for statement in DDL:
        op.execute(statement)
    op.execute("ALTER TABLE auth_sessions ADD COLUMN device_id uuid")
    op.execute("CREATE INDEX ix_auth_sessions_device_id ON auth_sessions(device_id)")
    op.execute(
        "ALTER TABLE auth_sessions ADD CONSTRAINT fk_session_device_owner "
        "FOREIGN KEY (device_id,user_id) REFERENCES sync_devices(id,owner_id)"
    )
    op.execute(
        "INSERT INTO sync_owner_state(owner_id,stream_epoch,committed_seq,protocol_version) "
        "SELECT id,gen_random_uuid(),0,1 FROM users"
    )
    op.execute("""CREATE FUNCTION doable_sync_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP = 'DELETE' AND TG_TABLE_NAME = 'sync_bootstrap_items' THEN
        IF EXISTS (SELECT 1 FROM sync_bootstraps WHERE owner_id=OLD.owner_id
            AND id=OLD.snapshot_id AND expires_at <= clock_timestamp()) THEN
          RETURN OLD;
        END IF;
      END IF;
      RAISE EXCEPTION 'Immutable sync evidence' USING ERRCODE='23514';
    END $$""")
    for table in IMMUTABLE:
        op.execute(
            f"CREATE TRIGGER immutable_evidence BEFORE UPDATE OR DELETE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION doable_sync_immutable()"
        )


def downgrade():
    op.execute("ALTER TABLE auth_sessions DROP CONSTRAINT fk_session_device_owner")
    op.execute("ALTER TABLE auth_sessions DROP COLUMN device_id")
    op.drop_table("sync_change_events")
    op.drop_table("sync_resolutions")
    op.drop_table("sync_receipts")
    op.drop_table("sync_conflicts")
    op.drop_table("sync_change_groups")
    op.drop_table("sync_bootstrap_items")
    op.drop_table("sync_aliases")
    op.drop_table("sync_submissions")
    op.drop_table("sync_bootstraps")
    op.drop_table("sync_adoptions")
    op.drop_table("sync_owner_state")
    op.drop_table("sync_devices")
    op.execute("DROP FUNCTION doable_sync_immutable()")
