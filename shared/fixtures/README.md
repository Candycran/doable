# Shared execution fixtures

`execution.json` contains 46 synthetic Phase 02 golden cases. Both
`backend/tests/test_calculations.py` and `frontend/tests/domain.test.ts` consume the same
operation inputs and expected JSON. Neither production implementation imports this file.

Cases cover calendar/week boundaries, leap days, DST/local dates, elapsed time, daily and
selected weekdays, flexible slots, prospective revisions, pause and date bounds, decimal
completion thresholds, duplicates/corrections, all non-completion states, unplanned records,
unrounded execution percentages and aggregate counts. Partial-week quotas keep the explicit
slot count. Measurement strings have at most six decimal places.

Case names and schema constitute fixture format v1. Update the documented contract, both
implementations and expectations together when a reviewed rule changes. Do not generate
expected results from either implementation: these are independently specified golden values.
All values and identifiers are synthetic. No personal records or production identifiers belong here.

The one-active-cycle/five-goal rules, locked persistence, archive and rollback are separately
tested against actual PostgreSQL; JSON calculator fixtures cannot establish database integrity.
