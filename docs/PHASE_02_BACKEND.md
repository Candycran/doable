# Phase 02 execution engine contract

Prepared 28 November 2026. This extends PHASE_01_BACKEND.md; authentication and
environment configuration remain unchanged. No production credentials are configured.
All paths below have prefix `/api/v1` and require the explicitly authorised owner session.
POST, PUT, PATCH and DELETE require the exact permitted Origin and session CSRF header.

## Requests, responses and concurrency

Creation requests supply UUID `id` fields for cycles, goals, habits, schedule versions,
activities, outcomes and one-off commitments. A habit request contains its first `schedule`.
The server supplies UUIDs for journal/audit records and deterministic UUIDv5 identifiers for
weekly plans and recurring occurrences. Every entity has a positive revision and UTC
created/updated timestamps. Responses omit owner identifiers. Numeric measurements are
decimal strings with at most 18 total digits and six fractional places; send strings to
avoid JavaScript floating-point conversion. Date fields are `YYYY-MM-DD` local dates.

Mutable records require a quoted `If-Match: "<revision>"`. For a new journal use `"0"`.
Responses from mutations and individual reads carry ETag. Missing preconditions return 428;
stale revisions, conflicting identifiers or domain constraints return 409. Invalid fields
return 422; foreign/missing resources return 404. Standard Phase 01 401/403/413/429/503
responses remain. There is no arbitrary owner field, arbitrary stored JSON or public API docs.

Collection/history reads use `limit` (1–100, default 50) and `offset` (0–10000). Weekly
snapshots are bounded by 100 habits per cycle, up to 21 slots per habit/week, up to 50 one-offs
on confirmation and a 2200-occurrence cap after revisions. Request bodies remain capped at
16 KiB. Existing mutation throttling remains 60/minute by default; integration fixtures use
the permitted test setting of 300/minute for the complete synthetic scenario.

Every mutation to an existing cycle locks its row for the transaction. Related rows are
refreshed after the lock before revision checks. The active-cycle partial unique index and
five-goal database trigger also enforce limits under competing connections. A failed
operation rolls back records and their audits together. No application startup creates tables.

## Routes

| Method and path | Contract |
| --- | --- |
| POST, GET `/cycles` | Create draft; list owner cycles, including archived |
| GET, PATCH `/cycles/{id}` | Read; replace title/mission/identity/colour with If-Match |
| POST `/cycles/{id}/start` | Draft with at least one active goal becomes active |
| POST `/cycles/{id}/end` | Explicit reason and If-Match; active becomes review, including early end |
| POST `/cycles/{id}/archive` | Reason and If-Match; draft/review becomes immutable archive |
| POST `/cycles/{id}/copy` | Archived source; new-cycle fields plus selected `habit_ids`; creates fresh draft/goals/habits |
| GET `/archive` | Paginated archived cycles |
| POST `/cycles/{id}/goals` | Title, motivation, baseline, target, unit and target date |
| PATCH `/goals/{id}` | Same definition plus active flag, reason and If-Match |
| POST `/goals/{id}/outcomes` | UUID, local date, value, optional note/reason |
| PATCH `/outcomes/{id}` | Correct same UUID with required reason and If-Match |
| POST `/cycles/{id}/habits` | UUID, primary goal, title/note and initial schedule |
| PATCH `/habits/{id}` | Title/note edit with If-Match; confirmed titles remain unchanged |
| POST `/habits/{id}/schedules` | Append later version using habit If-Match; returns new `habit_revision` |
| GET `/habits/{id}/schedules` | Immutable schedule versions in effective-week order |
| POST `/habits/{id}/archive` | Reason and If-Match; retain confirmed occurrences, omit future proposals |
| GET `/weeks/{cycle_id}/{number}` | Existing snapshot or calculated proposal, plus confirmed-only score |
| POST `/weeks/{cycle_id}/{number}/confirm` | Optional `one_offs`; freeze recurrence/targets into unique occurrences |
| POST `/weeks/{cycle_id}/{number}/revise` | Reason, plan If-Match and future one-off additions; never remove originals |
| POST `/occurrences/{id}/log` | UUID, local date, value, status, reason/note; one current log per occurrence |
| POST `/cycles/{id}/activities` | Unplanned activity with habit UUID; retained but excluded from score |
| PATCH `/logs/{id}` | Same UUID/allocation, required reason and If-Match; new audited revision |
| GET, PUT `/check-ins/{date}/morning` | Typed morning data, cycle UUID and optional reason; mood/sleep/energy 1–5, intention/obstacle/note |
| GET, PUT `/check-ins/{date}/evening` | Separate typed evening record; mood/energy/productivity, wins/blockers/change/reflection |
| GET, PUT `/daily-notes/{date}` | Typed note, cycle UUID, reason for corrections |
| GET, PUT `/reviews/{cycle_id}/{week}` | Wins, blockers, lessons, next adjustments and optional confidence 1–5 |
| GET, PUT `/retrospectives/{cycle_id}` | Review-state cycle; wins, unfinished work, lessons, next-cycle reflection, optional reset-week flag |
| GET `/cycles/{id}/records/{kind}` | Paginated goals, habits, activities, journals or outcomes |
| GET `/cycles/{id}/history/{entity_id}` | Paginated immutable snapshots and reasons, ordered by revision |
| GET `/scores?cycle_id=...&week=...` | Cycle or selected-week confirmed execution totals |
| GET `/insights?cycle_id=...` | Confirmed weekly scores, habit/weekday rates, scheduled streaks, outcomes, elapsed days and descriptive energy groups |
| GET `/today?cycle_id=...&day=...` | Dated occurrences, separate flexible slots, existing activity/journals and dated-only daily score |

The full field allowlists and bounds are in `backend/app/domain_schemas.py`. Existing vision
CRUD/history routes continue unchanged. A cycle copies its selected vision's content and
revision at creation so later vision edits do not rewrite the cycle's context.

## Calendar, recurrence and lifecycle

The inclusive end is start + 83 calendar days; week N starts at start + 7 × (N − 1).
Week values outside 1–12 are rejected. The cycle has an IANA timezone; UTC instants are
converted to local dates before determining today. Calendar arithmetic never adds 24-hour
durations in the cycle timezone. Dates/timezone are immutable after creation in this API;
create a replacement draft to change them. Title, mission and theme remain editable.
An end request is explicit and reasoned; it does not shorten the calendar or discard future
confirmed commitments. Reset-week reflection is metadata outside the scored 84 days.

Schedules support daily, unique ISO weekdays 1–7, and flexible quota 1–21; binary/count/
duration/quantity targets are positive. Binary target is 1; count targets/actuals are integral.
Optional start/end local dates constrain the schedule within its cycle. A quota on a partially
covered week keeps its explicitly selected number of slots, without automatic prorating;
logs must lie inside that week's covered dates. Its due date is the earlier of schedule end
and week end. The owner can select a smaller quota version before confirmation.

Versions take effect at cycle-week boundaries, increase monotonically, and cannot change
already confirmed weeks. For active cycles the boundary must be future. `enabled=false`
pauses a schedule; a later enabled version resumes it. Habit archive preserves all existing
commitments and logs. There is no destructive delete endpoint. No missed action is removed
when its goal becomes inactive or its habit changes or is archived.

## Identity, scoring and corrections

Recurring occurrence keys are `habit_uuid:effective_week:cycle_week:day:YYYY-MM-DD`
or `habit_uuid:effective_week:cycle_week:slot:N`. Quota slots start at 1 and have no assigned
day. UUIDv5 namespace is `103a989a-5338-4c7d-8499-09e1ecdd762f`; the name is
`cycle_uuid:occurrence_key`. Weekly-plan names are `cycle_uuid:week:N`. These are identity
derivations, not cryptographic security tokens. Python/TypeScript recurrence fixtures verify
the same canonical keys. Phase 03 must preserve this contract when assigning local IDs.

An activity explicitly selects one occurrence. Its UUID can never be rebound to another
slot; a unique database constraint allows only one current activity per occurrence. Corrections
revise that same activity. Clients must reuse the original UUID on retry. Identical activity
replays return the existing record even after midnight; different content returns 409.
Repeated confirmation returns the existing plan when its one-offs match; altered commitments
require explicit revision. New definitions with reused IDs conflict instead of creating duplicates.
This is direct-API integrity, not a sync acknowledgement protocol.

Execution = `100 × completed confirmed occurrences / confirmed occurrences`.
Target met means completed; below target is partial. Missing overdue records are shown as
missed. Skipped requires a reason and zero actual; all these states retain the denominator.
Unplanned records, check-ins and outcome values never supply execution credit. A quantity
does not spill excess into another quota slot. Daily scores exclude undated flexible slots.

Examples: 34/40 = 85%; 1/3 remains 33.333333333333336 until display rounding;
weeks with 1/1 and 1/9 aggregate to 2/10 = 20%, rather than averaging percentages.
Zero commitments returns `state: not_scored`, `percent: null`, not failure. Future
unconfirmed weeks contribute no rows; confirmed future actions are in the denominator and
the open-cycle/week score is labelled provisional. Default target is 85.

Backdated activity/outcome/day-based journal entries and all activity/outcome/journal
corrections require reasons. Audit snapshots
preserve old values and revision numbers; occurrence target snapshots never change. Archived
cycles are read-only. Copying selected habits copies their goal definitions and latest schedules
into a fresh draft, resets schedule date bounds to the new cycle, and copies no logs, check-ins,
plans, reviews, outcomes or completion credit. Fresh goals retain their source definition's
baseline/target for explicit review; a prior outcome does not silently become a new baseline.

## Insight semantics and phase boundary

Habit execution, weekday execution, scheduled-occurrence streaks, outcome progress and elapsed
time are distinct. Outcome progress supports increasing or decreasing targets and is not
clamped, so overshoot remains visible. Outcome history is available through the paginated records
route. Streaks count consecutive successful scheduled occurrences, including individual quota
slots, rather than consecutive calendar days. Pending actions do not create success.

Morning energy groups show mean daily execution only after seven paired dates with a dated
denominator and an energy rating. They are descriptive, not causal or predictive; quota-only
days have no dated denominator and are excluded. No fabricated observations are supplied.

Python is authoritative. Pure TypeScript uses calendar-date arithmetic, Intl timezone conversion
and scaled BigInt decimal comparisons, with shared JSON golden cases. No vault, IndexedDB,
outbox, sync transport, service worker or feature screen exists in this phase. Device timezone
database differences still need target-browser testing. Schema evolution, sync conflict handling,
vault encryption/recovery and production deployment retain their separate approval gates.
