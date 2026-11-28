"""Execution engine schema; frozen SQL, independent of future ORM definitions."""

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.execute(
        """
CREATE TABLE cycles (
    vision_id UUID,
    vision_snapshot JSONB NOT NULL,
    title VARCHAR(160) NOT NULL,
    mission VARCHAR(2000) NOT NULL,
    identity VARCHAR(16) NOT NULL,
    color VARCHAR(7) NOT NULL,
    timezone VARCHAR(64) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    status VARCHAR(16) NOT NULL,
    archived_at TIMESTAMP WITH TIME ZONE,
    id UUID NOT NULL,
    owner_id UUID NOT NULL,
    revision INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_cycles_owner UNIQUE (id, owner_id),
    CONSTRAINT ck_cycles_revision CHECK (revision > 0),
    FOREIGN KEY(vision_id, owner_id) REFERENCES visions (id, owner_id),
    CONSTRAINT ck_cycle_84 CHECK (end_date = start_date + 83),
    CONSTRAINT ck_cycle_status CHECK (status IN ('draft','active','review','archived')),
    CONSTRAINT ck_cycle_identity CHECK (identity IN
('explorer','builder','athlete','zen','scholar')),
    CONSTRAINT ck_cycle_color CHECK (color IN
('#E24A33','#4CAF50','#1E293B','#FFF975','#2E7D32')),
    FOREIGN KEY(owner_id) REFERENCES users (id)
)
"""
    )
    op.execute("CREATE INDEX ix_cycles_owner_id ON cycles (owner_id)")
    op.execute("CREATE UNIQUE INDEX uq_active_cycle ON cycles (owner_id) WHERE status = 'active'")
    op.execute(
        """
CREATE TABLE domain_audit (
    cycle_id UUID NOT NULL,
    entity_id UUID NOT NULL,
    entity_type VARCHAR(32) NOT NULL,
    reason VARCHAR(1000) NOT NULL,
    snapshot JSONB NOT NULL,
    id UUID NOT NULL,
    owner_id UUID NOT NULL,
    revision INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_domain_audit_owner UNIQUE (id, owner_id),
    CONSTRAINT ck_domain_audit_revision CHECK (revision > 0),
    CONSTRAINT fk_domain_audit_cycle FOREIGN KEY(cycle_id, owner_id) REFERENCES cycles
(id, owner_id),
    UNIQUE (entity_id, revision),
    FOREIGN KEY(owner_id) REFERENCES users (id)
)
"""
    )
    op.execute("CREATE INDEX ix_domain_audit_cycle_id ON domain_audit (cycle_id)")
    op.execute("CREATE INDEX ix_domain_audit_entity_id ON domain_audit (entity_id)")
    op.execute("CREATE INDEX ix_domain_audit_owner_id ON domain_audit (owner_id)")
    op.execute(
        """
CREATE TABLE goals (
    cycle_id UUID NOT NULL,
    title VARCHAR(160) NOT NULL,
    motivation VARCHAR(2000) NOT NULL,
    baseline NUMERIC(18, 6) NOT NULL,
    target NUMERIC(18, 6) NOT NULL,
    unit VARCHAR(40) NOT NULL,
    target_date DATE NOT NULL,
    active BOOLEAN NOT NULL,
    id UUID NOT NULL,
    owner_id UUID NOT NULL,
    revision INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_goals_owner UNIQUE (id, owner_id),
    CONSTRAINT ck_goals_revision CHECK (revision > 0),
    CONSTRAINT fk_goals_cycle FOREIGN KEY(cycle_id, owner_id) REFERENCES cycles (id,
owner_id),
    UNIQUE (id, cycle_id, owner_id),
    CONSTRAINT ck_goal_target CHECK (baseline != target),
    FOREIGN KEY(owner_id) REFERENCES users (id)
)
"""
    )
    op.execute("CREATE INDEX ix_goals_cycle_id ON goals (cycle_id)")
    op.execute("CREATE INDEX ix_goals_owner_id ON goals (owner_id)")
    op.execute(
        """
CREATE TABLE journals (
    cycle_id UUID NOT NULL,
    kind VARCHAR(16) NOT NULL,
    key VARCHAR(100) NOT NULL,
    local_date DATE,
    week INTEGER,
    data JSONB NOT NULL,
    id UUID NOT NULL,
    owner_id UUID NOT NULL,
    revision INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_journals_owner UNIQUE (id, owner_id),
    CONSTRAINT ck_journals_revision CHECK (revision > 0),
    CONSTRAINT fk_journals_cycle FOREIGN KEY(cycle_id, owner_id) REFERENCES cycles (id,
owner_id),
    UNIQUE (owner_id, key),
    CONSTRAINT ck_journal_shape CHECK ((kind IN ('morning','evening','note') AND
local_date IS NOT NULL AND week IS NULL) OR (kind = 'review' AND week BETWEEN 1 AND 12 AND
local_date IS NULL) OR (kind = 'retrospective' AND week IS NULL AND local_date IS NULL)),
    CONSTRAINT ck_journal_kind CHECK (kind IN
('morning','evening','note','review','retrospective')),
    FOREIGN KEY(owner_id) REFERENCES users (id)
)
"""
    )
    op.execute("CREATE INDEX ix_journals_cycle_id ON journals (cycle_id)")
    op.execute("CREATE INDEX ix_journals_owner_id ON journals (owner_id)")
    op.execute(
        "CREATE UNIQUE INDEX uq_cycle_journal ON journals (cycle_id, week) WHERE kind = 'review'"
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_daily_journal ON journals (owner_id, local_date, kind) "
        "WHERE kind IN ('morning','evening','note')"
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_retrospective ON journals (cycle_id) WHERE kind = 'retrospective'"
    )
    op.execute(
        """
CREATE TABLE weekly_plans (
    cycle_id UUID NOT NULL,
    number INTEGER NOT NULL,
    confirmed_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    id UUID NOT NULL,
    owner_id UUID NOT NULL,
    revision INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_weekly_plans_owner UNIQUE (id, owner_id),
    CONSTRAINT ck_weekly_plans_revision CHECK (revision > 0),
    CONSTRAINT fk_weekly_plans_cycle FOREIGN KEY(cycle_id, owner_id) REFERENCES cycles
(id, owner_id),
    UNIQUE (cycle_id, number),
    UNIQUE (id, cycle_id, owner_id),
    CONSTRAINT ck_plan_week CHECK (number BETWEEN 1 AND 12),
    FOREIGN KEY(owner_id) REFERENCES users (id)
)
"""
    )
    op.execute("CREATE INDEX ix_weekly_plans_cycle_id ON weekly_plans (cycle_id)")
    op.execute("CREATE INDEX ix_weekly_plans_owner_id ON weekly_plans (owner_id)")
    op.execute(
        """
CREATE TABLE habits (
    cycle_id UUID NOT NULL,
    goal_id UUID NOT NULL,
    title VARCHAR(160) NOT NULL,
    note VARCHAR(2000) NOT NULL,
    id UUID NOT NULL,
    owner_id UUID NOT NULL,
    revision INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_habits_owner UNIQUE (id, owner_id),
    CONSTRAINT ck_habits_revision CHECK (revision > 0),
    CONSTRAINT fk_habits_cycle FOREIGN KEY(cycle_id, owner_id) REFERENCES cycles (id,
owner_id),
    UNIQUE (id, cycle_id, owner_id),
    FOREIGN KEY(goal_id, cycle_id, owner_id) REFERENCES goals (id, cycle_id, owner_id),
    FOREIGN KEY(owner_id) REFERENCES users (id)
)
"""
    )
    op.execute("CREATE INDEX ix_habits_cycle_id ON habits (cycle_id)")
    op.execute("CREATE INDEX ix_habits_owner_id ON habits (owner_id)")
    op.execute(
        """
CREATE TABLE outcomes (
    goal_id UUID NOT NULL,
    local_date DATE NOT NULL,
    value NUMERIC(18, 6) NOT NULL,
    note VARCHAR(2000) NOT NULL,
    id UUID NOT NULL,
    owner_id UUID NOT NULL,
    revision INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_outcomes_owner UNIQUE (id, owner_id),
    CONSTRAINT ck_outcomes_revision CHECK (revision > 0),
    FOREIGN KEY(goal_id, owner_id) REFERENCES goals (id, owner_id),
    FOREIGN KEY(owner_id) REFERENCES users (id)
)
"""
    )
    op.execute("CREATE INDEX ix_outcomes_goal_id ON outcomes (goal_id)")
    op.execute("CREATE INDEX ix_outcomes_owner_id ON outcomes (owner_id)")
    op.execute(
        """
CREATE TABLE schedules (
    habit_id UUID NOT NULL,
    effective_week INTEGER NOT NULL,
    kind VARCHAR(16) NOT NULL,
    weekdays JSONB NOT NULL,
    quota INTEGER NOT NULL,
    target_type VARCHAR(16) NOT NULL,
    target NUMERIC(18, 6) NOT NULL,
    unit VARCHAR(40) NOT NULL,
    enabled BOOLEAN NOT NULL,
    id UUID NOT NULL,
    owner_id UUID NOT NULL,
    revision INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_schedules_owner UNIQUE (id, owner_id),
    CONSTRAINT ck_schedules_revision CHECK (revision > 0),
    FOREIGN KEY(habit_id, owner_id) REFERENCES habits (id, owner_id),
    UNIQUE (habit_id, effective_week),
    CONSTRAINT ck_schedule_week CHECK (effective_week BETWEEN 1 AND 12),
    CONSTRAINT ck_schedule_kind CHECK (kind IN ('daily','weekdays','quota')),
    CONSTRAINT ck_schedule_type CHECK (target_type IN
('binary','count','duration','quantity')),
    CONSTRAINT ck_schedule_target CHECK (target > 0 AND (target_type != 'binary' OR target
= 1)),
    CONSTRAINT ck_schedule_quota CHECK (quota BETWEEN 1 AND 21),
    FOREIGN KEY(owner_id) REFERENCES users (id)
)
"""
    )
    op.execute("CREATE INDEX ix_schedules_habit_id ON schedules (habit_id)")
    op.execute("CREATE INDEX ix_schedules_owner_id ON schedules (owner_id)")
    op.execute(
        """
CREATE TABLE occurrences (
    cycle_id UUID NOT NULL,
    week_id UUID NOT NULL,
    habit_id UUID,
    schedule_id UUID,
    goal_id UUID NOT NULL,
    key VARCHAR(160) NOT NULL,
    title VARCHAR(160) NOT NULL,
    scheduled_date DATE,
    due_date DATE NOT NULL,
    slot INTEGER NOT NULL,
    target_type VARCHAR(16) NOT NULL,
    target NUMERIC(18, 6) NOT NULL,
    unit VARCHAR(40) NOT NULL,
    id UUID NOT NULL,
    owner_id UUID NOT NULL,
    revision INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_occurrences_owner UNIQUE (id, owner_id),
    CONSTRAINT ck_occurrences_revision CHECK (revision > 0),
    CONSTRAINT fk_occurrences_cycle FOREIGN KEY(cycle_id, owner_id) REFERENCES cycles (id,
owner_id),
    FOREIGN KEY(week_id, cycle_id, owner_id) REFERENCES weekly_plans (id, cycle_id,
owner_id),
    FOREIGN KEY(habit_id, cycle_id, owner_id) REFERENCES habits (id, cycle_id, owner_id),
    FOREIGN KEY(schedule_id, owner_id) REFERENCES schedules (id, owner_id),
    FOREIGN KEY(goal_id, cycle_id, owner_id) REFERENCES goals (id, cycle_id, owner_id),
    UNIQUE (id, cycle_id, owner_id),
    UNIQUE (week_id, key),
    CONSTRAINT ck_occurrence_target CHECK (target > 0),
    FOREIGN KEY(owner_id) REFERENCES users (id)
)
"""
    )
    op.execute("CREATE INDEX ix_occurrences_cycle_id ON occurrences (cycle_id)")
    op.execute("CREATE INDEX ix_occurrences_owner_id ON occurrences (owner_id)")
    op.execute("CREATE INDEX ix_occurrences_week_id ON occurrences (week_id)")
    op.execute(
        """
CREATE TABLE activities (
    cycle_id UUID NOT NULL,
    occurrence_id UUID,
    habit_id UUID,
    local_date DATE NOT NULL,
    value NUMERIC(18, 6) NOT NULL,
    status VARCHAR(16) NOT NULL,
    reason VARCHAR(1000) NOT NULL,
    note VARCHAR(2000) NOT NULL,
    id UUID NOT NULL,
    owner_id UUID NOT NULL,
    revision INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_activities_owner UNIQUE (id, owner_id),
    CONSTRAINT ck_activities_revision CHECK (revision > 0),
    CONSTRAINT fk_activities_cycle FOREIGN KEY(cycle_id, owner_id) REFERENCES cycles (id,
owner_id),
    FOREIGN KEY(occurrence_id, cycle_id, owner_id) REFERENCES occurrences (id, cycle_id,
owner_id),
    FOREIGN KEY(habit_id, cycle_id, owner_id) REFERENCES habits (id, cycle_id, owner_id),
    UNIQUE (occurrence_id),
    CONSTRAINT ck_activity_value CHECK (value >= 0),
    CONSTRAINT ck_activity_status CHECK (status IN ('recorded','skipped','missed')),
    CONSTRAINT ck_activity_skip_reason CHECK (status != 'skipped' OR length(reason) > 0),
    FOREIGN KEY(owner_id) REFERENCES users (id)
)
"""
    )
    op.execute("CREATE INDEX ix_activities_cycle_id ON activities (cycle_id)")
    op.execute("CREATE INDEX ix_activities_owner_id ON activities (owner_id)")
    op.execute(
        """

CREATE FUNCTION doable_goal_limit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM id FROM cycles WHERE id = NEW.cycle_id FOR UPDATE;
  IF NEW.active AND (SELECT count(*) FROM goals WHERE cycle_id = NEW.cycle_id
       AND active AND id <> NEW.id) >= 5 THEN
    RAISE EXCEPTION 'Active goal limit' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER goal_limit BEFORE INSERT OR UPDATE ON goals FOR EACH ROW EXECUTE FUNCTION
doable_goal_limit();

CREATE FUNCTION doable_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Immutable execution history' USING ERRCODE = '23514';
END $$;
CREATE TRIGGER immutable_occurrence BEFORE UPDATE OR DELETE ON occurrences FOR EACH ROW
EXECUTE FUNCTION doable_immutable();
CREATE TRIGGER immutable_schedule BEFORE UPDATE OR DELETE ON schedules FOR EACH ROW
EXECUTE FUNCTION doable_immutable();
CREATE TRIGGER immutable_audit BEFORE UPDATE OR DELETE ON domain_audit FOR EACH ROW
EXECUTE FUNCTION doable_immutable();
CREATE TRIGGER retain_plan BEFORE DELETE ON weekly_plans FOR EACH ROW EXECUTE FUNCTION
doable_immutable();

CREATE FUNCTION doable_cycle_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.status = 'archived' OR
     NEW.start_date <> OLD.start_date OR NEW.end_date <> OLD.end_date OR
     NEW.timezone <> OLD.timezone OR NEW.owner_id <> OLD.owner_id OR NEW.id <> OLD.id OR
     NEW.vision_snapshot <> OLD.vision_snapshot THEN
    RAISE EXCEPTION 'Cycle history is protected' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cycle_guard BEFORE UPDATE OR DELETE ON cycles FOR EACH ROW EXECUTE FUNCTION
doable_cycle_guard();

CREATE FUNCTION doable_record_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE selected_cycle uuid; selected_status text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Records must be retained' USING ERRCODE = '23514';
  END IF;
  IF TG_TABLE_NAME = 'outcomes' THEN
    SELECT cycle_id INTO selected_cycle FROM goals WHERE id = NEW.goal_id;
  ELSIF TG_TABLE_NAME = 'schedules' THEN
    SELECT cycle_id INTO selected_cycle FROM habits WHERE id = NEW.habit_id;
  ELSE
    selected_cycle := NEW.cycle_id;
  END IF;
  SELECT status INTO selected_status FROM cycles WHERE id = selected_cycle FOR UPDATE;
  IF selected_status = 'archived' THEN
    RAISE EXCEPTION 'Archive is read-only' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id <> OLD.id OR NEW.owner_id <> OLD.owner_id OR NEW.revision <> OLD.revision +
1 THEN
      RAISE EXCEPTION 'Identity/revision protected' USING ERRCODE = '23514';
    END IF;
    IF TG_TABLE_NAME NOT IN ('outcomes', 'schedules') AND
       (to_jsonb(NEW)->>'cycle_id') IS DISTINCT FROM (to_jsonb(OLD)->>'cycle_id') THEN
      RAISE EXCEPTION 'Cycle linkage protected' USING ERRCODE = '23514';
    END IF;
    IF TG_TABLE_NAME = 'activities' AND
       ((to_jsonb(NEW)->>'occurrence_id') IS DISTINCT FROM
(to_jsonb(OLD)->>'occurrence_id') OR
        (to_jsonb(NEW)->>'habit_id') IS DISTINCT FROM (to_jsonb(OLD)->>'habit_id')) THEN
      RAISE EXCEPTION 'Activity allocation protected' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER retain_goals BEFORE INSERT OR UPDATE OR DELETE ON goals FOR EACH ROW
EXECUTE FUNCTION doable_record_guard();
CREATE TRIGGER retain_habits BEFORE INSERT OR UPDATE OR DELETE ON habits FOR EACH ROW
EXECUTE FUNCTION doable_record_guard();
CREATE TRIGGER retain_outcomes BEFORE INSERT OR UPDATE OR DELETE ON outcomes FOR EACH ROW
EXECUTE FUNCTION doable_record_guard();
CREATE TRIGGER retain_schedules BEFORE INSERT OR UPDATE OR DELETE ON schedules FOR EACH
ROW EXECUTE FUNCTION doable_record_guard();
CREATE TRIGGER retain_weekly_plans BEFORE INSERT OR UPDATE OR DELETE ON weekly_plans FOR
EACH ROW EXECUTE FUNCTION doable_record_guard();
CREATE TRIGGER retain_occurrences BEFORE INSERT OR UPDATE OR DELETE ON occurrences FOR
EACH ROW EXECUTE FUNCTION doable_record_guard();
CREATE TRIGGER retain_activities BEFORE INSERT OR UPDATE OR DELETE ON activities FOR EACH
ROW EXECUTE FUNCTION doable_record_guard();
CREATE TRIGGER retain_journals BEFORE INSERT OR UPDATE OR DELETE ON journals FOR EACH ROW
EXECUTE FUNCTION doable_record_guard();
"""
    )


def downgrade():
    op.drop_table("activities")
    op.drop_table("occurrences")
    op.drop_table("schedules")
    op.drop_table("outcomes")
    op.drop_table("habits")
    op.drop_table("weekly_plans")
    op.drop_table("journals")
    op.drop_table("goals")
    op.drop_table("domain_audit")
    op.drop_table("cycles")
    op.execute("DROP FUNCTION doable_record_guard()")
    op.execute("DROP FUNCTION doable_cycle_guard()")
    op.execute("DROP FUNCTION doable_immutable()")
    op.execute("DROP FUNCTION doable_goal_limit()")
