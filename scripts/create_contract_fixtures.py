"""Author explicit synthetic cases, without deriving expected validation from either runtime."""

import hashlib
import json
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ID = "11111111-1111-4111-8111-111111111111"
cases = []


def case(name, model, data, valid=True):
    cases.append(
        dict(
            name=name,
            model=model,
            input=data,
            valid=valid,
            error=None if valid else "INVALID_INPUT",
        )
    )


cycle = dict(
    id=ID,
    title="Synthetic",
    mission="",
    identity="explorer",
    color="#4CAF50",
    start_date="2028-01-03",
    timezone="Europe/London",
)
goal = dict(id=ID, title="Synthetic", baseline="0", target="100", target_date="2028-03-26")
schedule = dict(id=ID, effective_week=1, kind="daily", target_type="binary", target="1")
activity = dict(id=ID, local_date="2028-01-03", value="1")
case("cycle", "NewCycle", cycle)
for key, value in [
    ("identity", "unapproved"),
    ("color", "#FFFFFF"),
    ("timezone", "Not/AZone"),
    ("start_date", "2027-02-29"),
    ("start_date", "2100-01-01"),
    ("title", " "),
    ("extra", True),
]:
    case(f"cycle invalid {key} {value}", "NewCycle", cycle | {key: value}, False)
case("leap date", "NewCycle", cycle | {"start_date": "2028-02-29"})
case("timezone exact case", "NewCycle", cycle | {"timezone": "europe/london"}, False)
case("date whitespace", "NewCycle", cycle | {"start_date": " 2028-01-03"}, False)
case("date is not timestamp", "NewCycle", cycle | {"start_date": "2028-01-03T00:00:00"}, False)
case("literal whitespace", "NewCycle", cycle | {"identity": " explorer "}, False)
case("negative zero normalizes", "ActivityInput", activity | {"value": "-0.00"})
case("missing required", "NewCycle", {k: v for k, v in cycle.items() if k != "title"}, False)
case("unicode codepoints at limit", "NewCycle", cycle | {"title": "\U0001f331" * 160})
case("unicode codepoints above limit", "NewCycle", cycle | {"title": "\U0001f331" * 161}, False)
case("goal", "GoalInput", goal)
for value in ["01", "1e2", "+1", "1.0000001", "1000000000000", 1, "NaN"]:
    case(f"decimal syntax {value!r}", "GoalInput", goal | {"target": value}, False)
case("exact upper decimal", "GoalInput", goal | {"target": "999999999999.999999"})
case("negative baseline", "GoalInput", goal | {"baseline": "-3.000001"})
case("equal baseline target", "GoalInput", goal | {"baseline": "100.000000"}, False)
case("schedule daily", "ScheduleInput", schedule)
case("schedule weekdays", "ScheduleInput", schedule | {"kind": "weekdays", "weekdays": [1, 3, 7]})
for override in [
    {"kind": "weekdays"},
    {"kind": "weekdays", "weekdays": [1, 1]},
    {"weekdays": [1]},
    {"quota": 22},
    {"effective_week": 0},
    {"effective_week": True},
    {"target": "2"},
    {"target_type": "count", "target": "1.5"},
    {"start_date": "2028-03-02", "end_date": "2028-03-01"},
]:
    case(f"schedule invalid {override}", "ScheduleInput", schedule | override, False)
case(
    "duration precision",
    "ScheduleInput",
    schedule | {"target_type": "duration", "target": "0.000001"},
)
case(
    "quantity precision",
    "ScheduleInput",
    schedule | {"target_type": "quantity", "target": "123.456789"},
)
case("activity", "ActivityInput", activity)
case(
    "skipped reason",
    "ActivityInput",
    activity | {"value": "0", "status": "skipped", "reason": "Synthetic reason"},
)
for override in [
    {"value": "-1"},
    {"status": "skipped", "value": "0"},
    {"status": "missed"},
    {"reason": "x" * 1001},
]:
    case(f"activity invalid {override.keys()}", "ActivityInput", activity | override, False)
case("vision", "VisionInput", {"vision": "Synthetic future"})
case("vision partial", "VisionPatch", {"annual_direction": "Synthetic direction"})
case("vision empty patch", "VisionPatch", {}, False)
case("vision null patch", "VisionPatch", {"vision": None}, False)
case("morning", "Morning", {"energy": 5})
case("morning rating", "Morning", {"energy": 6}, False)
case("evening", "Evening", {"reflection": "Synthetic"})
case("note", "DailyNote", {"note": "Synthetic"})
case("review", "Review", {"confidence": 3})
case("retrospective reset", "Retrospective", {"reset_week": True})
case("reason whitespace", "ReasonInput", {"reason": " \t "}, False)
case("confirmation empty", "Confirm", {})
case("revision reason missing", "WeekRevision", {}, False)

# Fixed RFC UUIDv5 calculation, independently from application functions.
namespace = uuid.UUID("103a989a-5338-4c7d-8499-09e1ecdd762f")
names = [f"{ID}:week:1", f"{ID}:week:12", f"{ID}:{ID}:3:4:day:2028-01-26", f"{ID}:{ID}:1:1:slot:2"]
identities = [
    dict(name=n, uuid=str(uuid.uuid5(namespace, n)), bytes=uuid.uuid5(namespace, n).bytes.hex())
    for n in names
]
canon = [
    ({"z": None, "a": [True, "é", 3]}, '{"a":[true,"é",3],"z":null}'),
    ({"b": "e\u0301", "a": "é"}, '{"a":"é","b":"é"}'),
    ({"\ue000": 2, "\U00010000": 1}, '{"𐀀":1,"":2}'),
    ({}, "{}"),
    ({"a": None}, '{"a":null}'),
]
canonical = [
    dict(input=v, encoded=s, sha256=hashlib.sha256(s.encode()).hexdigest()) for v, s in canon
]
(ROOT / "shared/contracts/validation.json").write_text(
    json.dumps(
        dict(validation=cases, identities=identities, canonical=canonical),
        ensure_ascii=False,
        indent=2,
    )
    + "\n",
    encoding="utf-8",
)

steps = []
cid = ID
gid = "22222222-2222-4222-8222-222222222222"
hid = "33333333-3333-4333-8333-333333333333"


def step(name, command, method, route, status, error=None):
    steps.append(
        dict(
            name=name,
            command={"command_id": str(uuid.uuid5(namespace, name)), **command},
            method=method,
            route="/api/v1" + route,
            status=status,
            error=error,
        )
    )


step("create cycle", dict(type="cycle.create", payload=cycle), "post", "/cycles", 201)
step(
    "start requires goal",
    dict(type="cycle.start", entity_id=cid, expected_revision=1, payload={}),
    "post",
    f"/cycles/{cid}/start",
    409,
    "GOAL_REQUIRED",
)
step(
    "create goal",
    dict(type="goal.create", cycle_id=cid, payload=goal | {"id": gid}),
    "post",
    f"/cycles/{cid}/goals",
    201,
)
step(
    "create habit",
    dict(
        type="habit.create",
        cycle_id=cid,
        payload=dict(
            id=hid,
            goal_id=gid,
            title="Synthetic",
            schedule=schedule | {"id": "66666666-6666-4666-8666-666666666666"},
        ),
    ),
    "post",
    f"/cycles/{cid}/habits",
    201,
)
step(
    "start cycle",
    dict(type="cycle.start", entity_id=cid, expected_revision=1, payload={}),
    "post",
    f"/cycles/{cid}/start",
    200,
)
step(
    "stale cycle edit",
    dict(
        type="cycle.edit",
        entity_id=cid,
        expected_revision=1,
        payload={k: cycle[k] for k in ["title", "mission", "identity", "color"]},
    ),
    "patch",
    f"/cycles/{cid}",
    409,
    "REVISION_CONFLICT",
)
step(
    "active cannot archive",
    dict(type="cycle.archive", entity_id=cid, expected_revision=2, payload={"reason": "Synthetic"}),
    "post",
    f"/cycles/{cid}/archive",
    409,
    "INVALID_STATE",
)
step(
    "confirm week",
    dict(type="week.confirm", cycle_id=cid, week=1, payload={}),
    "post",
    f"/weeks/{cid}/1/confirm",
    200,
)
step(
    "idempotent confirm",
    dict(type="week.confirm", cycle_id=cid, week=1, payload={}),
    "post",
    f"/weeks/{cid}/1/confirm",
    200,
)
step(
    "future schedule",
    dict(
        type="schedule.append",
        entity_id=hid,
        expected_revision=1,
        payload=schedule | {"id": "44444444-4444-4444-8444-444444444444", "effective_week": 3},
    ),
    "post",
    f"/habits/{hid}/schedules",
    201,
)
step(
    "end cycle",
    dict(
        type="cycle.end",
        entity_id=cid,
        expected_revision=2,
        payload={"reason": "Synthetic early end"},
    ),
    "post",
    f"/cycles/{cid}/end",
    200,
)
step(
    "review cannot start",
    dict(type="cycle.start", entity_id=cid, expected_revision=3, payload={}),
    "post",
    f"/cycles/{cid}/start",
    409,
    "INVALID_STATE",
)
step(
    "archive cycle",
    dict(
        type="cycle.archive",
        entity_id=cid,
        expected_revision=3,
        payload={"reason": "Synthetic archived"},
    ),
    "post",
    f"/cycles/{cid}/archive",
    200,
)
step(
    "archived definitions read only",
    dict(
        type="goal.create",
        cycle_id=cid,
        payload=goal | {"id": "55555555-5555-4555-8555-555555555555"},
    ),
    "post",
    f"/cycles/{cid}/goals",
    409,
    "ARCHIVED",
)
(ROOT / "shared/contracts/lifecycle.json").write_text(
    json.dumps(steps, indent=2) + "\n", encoding="utf-8"
)
