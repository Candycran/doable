"""Complete habit lifecycle and harden cross-record constraints after checkpoint 0002."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

JOURNAL_SHAPE = (
    "(kind IN ('morning','evening','note') AND local_date IS NOT NULL AND week IS NULL) "
    "OR (kind = 'review' AND week IS NOT NULL AND week BETWEEN 1 AND 12 "
    "AND local_date IS NULL) OR (kind = 'retrospective' "
    "AND week IS NULL AND local_date IS NULL)"
)


def upgrade():
    op.add_column("habits", sa.Column("archived_at", sa.DateTime(timezone=True)))
    op.add_column("schedules", sa.Column("start_date", sa.Date()))
    op.add_column("schedules", sa.Column("end_date", sa.Date()))
    op.create_check_constraint(
        "ck_schedule_dates",
        "schedules",
        "start_date IS NULL OR end_date IS NULL OR start_date <= end_date",
    )
    op.create_check_constraint(
        "ck_schedule_count", "schedules", "target_type != 'count' OR target = trunc(target)"
    )
    op.drop_constraint("ck_journal_shape", "journals", type_="check")
    op.create_check_constraint("ck_journal_shape", "journals", JOURNAL_SHAPE)
    op.execute("""
CREATE FUNCTION doable_execution_integrity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE old_data jsonb; new_data jsonb; field_name text;
        cycle_first date; cycle_last date; linked_habit uuid;
        target_kind text; scheduled date; due date; schedule_first date;
        selected_cycle uuid;
BEGIN
  new_data := to_jsonb(NEW);
  IF TG_TABLE_NAME = 'cycles' THEN
    IF TG_OP = 'UPDATE' THEN
      IF NEW.revision <> OLD.revision + 1 OR NEW.vision_id IS DISTINCT FROM OLD.vision_id
         OR (NEW.status <> OLD.status AND NOT (
             (OLD.status = 'draft' AND NEW.status IN ('active','archived')) OR
             (OLD.status = 'active' AND NEW.status = 'review') OR
             (OLD.status = 'review' AND NEW.status = 'archived'))) THEN
        RAISE EXCEPTION 'Invalid cycle transition' USING ERRCODE = '23514';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    old_data := to_jsonb(OLD);
    FOREACH field_name IN ARRAY ARRAY['goal_id','habit_id','number','confirmed_at',
                                     'key','kind','week','created_at'] LOOP
      IF new_data ? field_name AND
         new_data->field_name IS DISTINCT FROM old_data->field_name THEN
        RAISE EXCEPTION 'Historical link is immutable' USING ERRCODE = '23514';
      END IF;
    END LOOP;
    IF TG_TABLE_NAME = 'journals' AND
       new_data->'local_date' IS DISTINCT FROM old_data->'local_date' THEN
      RAISE EXCEPTION 'Journal date is immutable' USING ERRCODE = '23514';
    END IF;
    IF TG_TABLE_NAME = 'habits' AND old_data->>'archived_at' IS NOT NULL THEN
      RAISE EXCEPTION 'Archived habit is read-only' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'outcomes' THEN
    SELECT cycle_id INTO selected_cycle FROM goals WHERE id = NEW.goal_id;
  ELSIF TG_TABLE_NAME = 'schedules' THEN
    SELECT cycle_id INTO selected_cycle FROM habits WHERE id = NEW.habit_id;
  ELSE
    selected_cycle := NEW.cycle_id;
  END IF;
  SELECT start_date, end_date INTO cycle_first, cycle_last
    FROM cycles WHERE id = selected_cycle;
  IF TG_TABLE_NAME IN ('activities','outcomes','journals') THEN
    IF NEW.local_date IS NOT NULL AND
       NEW.local_date NOT BETWEEN cycle_first AND cycle_last THEN
      RAISE EXCEPTION 'Date outside cycle' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'goals' AND
     (new_data->>'target_date')::date NOT BETWEEN cycle_first AND cycle_last THEN
    RAISE EXCEPTION 'Goal date outside cycle' USING ERRCODE = '23514';
  END IF;
  IF TG_TABLE_NAME = 'schedules' THEN
    IF (NEW.start_date IS NOT NULL AND NEW.start_date NOT BETWEEN cycle_first AND cycle_last)
       OR (NEW.end_date IS NOT NULL AND NEW.end_date NOT BETWEEN cycle_first AND cycle_last)
       OR jsonb_typeof(NEW.weekdays) <> 'array' THEN
      RAISE EXCEPTION 'Invalid schedule dates or weekdays' USING ERRCODE = '23514';
    END IF;
    IF (NEW.kind = 'weekdays' AND jsonb_array_length(NEW.weekdays) NOT BETWEEN 1 AND 7)
       OR (NEW.kind <> 'weekdays' AND NEW.weekdays <> '[]'::jsonb)
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.weekdays) day
                  WHERE day NOT IN ('1','2','3','4','5','6','7'))
       OR (SELECT count(DISTINCT day) FROM jsonb_array_elements(NEW.weekdays) day)
          <> jsonb_array_length(NEW.weekdays) THEN
      RAISE EXCEPTION 'Invalid weekday selection' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'activities' THEN
    IF NEW.status <> 'recorded' AND NEW.value <> 0 THEN
      RAISE EXCEPTION 'Invalid non-recorded actual' USING ERRCODE = '23514';
    END IF;
    IF NEW.occurrence_id IS NOT NULL THEN
      SELECT o.habit_id, o.target_type, o.scheduled_date, o.due_date,
             greatest(c.start_date + (w.number - 1) * 7, s.start_date)
        INTO linked_habit, target_kind, scheduled, due, schedule_first
        FROM occurrences o JOIN weekly_plans w ON w.id = o.week_id
        JOIN cycles c ON c.id = o.cycle_id LEFT JOIN schedules s ON s.id = o.schedule_id
        WHERE o.id = NEW.occurrence_id;
      IF NEW.habit_id IS DISTINCT FROM linked_habit OR
         (scheduled IS NOT NULL AND NEW.local_date <> scheduled) OR
         (scheduled IS NULL AND NEW.local_date NOT BETWEEN schedule_first AND due) OR
         (target_kind = 'binary' AND NEW.value NOT IN (0,1)) OR
         (target_kind = 'count' AND NEW.value <> trunc(NEW.value)) THEN
        RAISE EXCEPTION 'Invalid activity allocation' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
""")
    for table in (
        "cycles",
        "goals",
        "habits",
        "schedules",
        "weekly_plans",
        "activities",
        "outcomes",
        "journals",
    ):
        op.execute(
            f"CREATE TRIGGER integrity_{table} BEFORE INSERT OR UPDATE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION doable_execution_integrity()"
        )


def downgrade():
    for table in (
        "cycles",
        "goals",
        "habits",
        "schedules",
        "weekly_plans",
        "activities",
        "outcomes",
        "journals",
    ):
        op.execute(f"DROP TRIGGER integrity_{table} ON {table}")
    op.execute("DROP FUNCTION doable_execution_integrity()")
    op.drop_constraint("ck_journal_shape", "journals", type_="check")
    op.create_check_constraint(
        "ck_journal_shape", "journals", JOURNAL_SHAPE.replace("week IS NOT NULL AND ", "")
    )
    op.drop_constraint("ck_schedule_count", "schedules", type_="check")
    op.drop_constraint("ck_schedule_dates", "schedules", type_="check")
    op.drop_column("schedules", "end_date")
    op.drop_column("schedules", "start_date")
    op.drop_column("habits", "archived_at")
