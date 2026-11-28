# Test foundation and release evidence

Phase 00 tests verify environment, asset preservation, local font provenance, empty config
examples, secret-guard behavior and ignored paths. TypeScript also checks the mascot placement
inventory. None of these tests proves authentication, scoring, offline use or release readiness.
tests/ACCEPTANCE_TESTS.md is preserved and remains NOT RUN for the unbuilt application.

| Phase | Required new executable coverage | Acceptance references |
| --- | --- | --- |
| 01 | Fail-closed settings; verified Google tokens including bad issuer/audience/expiry/signature; owner isolation; secure sessions/revocation; CSRF/Origin/CORS; production docs/debug disabled; rate limits; selected database constraints/migrations | AT-06, AT-10, AT-11 |
| 02 | Python and TypeScript golden fixtures; date/timezone/leap/DST boundaries; one active cycle, five active goals; quotas, duplicates, locked revisions, aggregate scoring; check-in uniqueness and history | AT-02, AT-03, AT-04, AT-05 |
| 03 | Actual browser IndexedDB/crypto; atomic record+outbox persistence; wrong key, lock, interrupted write, restart, replay, rejected operation, conflict and reauth; preserve unsynced data | AT-01, AT-06, AT-09, AT-10, AT-11 |
| 04–05 | React Native interaction tests; accessible controls, focus/keyboard/touch and zoom; real saved data; approved fonts/icons/mascots; correct/deduplicated GIF triggers, static reduced-motion fallbacks | AT-04, AT-08 |
| 06 | Portable encrypted backup, malformed/wrong-key import, atomic restore; manifest/HTTPS/service worker, public-only cache, cache updates without data loss; installed cold offline restart | AT-01, AT-07, AT-09, AT-12 |
| 07 | End-to-end journeys, security review, vulnerability/history scans, no fake data, performance and actual-device regression | All AT-01 through AT-12 |

Playwright is installed for later browser tests and reference review. There are no fake passing
end-to-end product tests. Browser tests must exercise real persistence rather than mocking away
IndexedDB, transactions, encryption or network failure. Google verification tests may use
controlled signed test tokens, but production authentication must never gain a bypass.

Visual evidence later must cover 320/360/390/430 CSS px, keyboard-open and landscape, 200% zoom,
long text, empty/error/pending/conflict states, safe areas and reduced motion. Reference HTML
renders in tmp/review are design-study evidence only, not screenshots of an implemented app.
Actual Android Chrome and iOS Safari/home-screen tests must record model, OS/browser version,
date, online enrolment, airplane-mode cold start and restart persistence. Desktop emulation
cannot satisfy that gate. Proposed performance targets remain unmeasured: cached launch <=5 s
and local save <=500 ms on the selected reference phone.

## Phase 01 evidence and offline phase distinction

Phase 01 now has real PostgreSQL 18.7 integration/migration coverage and server auth/CSRF/owner
checks; results are in PHASE_01_REPORT.md. Live Google production configuration and full
release acceptance remain unverified. The acceptance specification itself is unchanged.

As explicitly approved: Phase 03 must exercise independent offline data operations with
network/backend unavailable, including local unlock, transactions, computation and outbox.
Phase 06 separately tests offline application launching, service-worker cache/readiness,
installation and safe updates on actual phones. Passing one gate does not establish the other.

## Phase 02 evidence

PHASE_02_REPORT.md records 133 passing Python tests against the disposable PostgreSQL 18.7
runner and 49 passing frontend tests. All 63 prior foundation/auth tests remain in the full run.
The 46 shared golden fixtures are consumed independently by Python and TypeScript, including
date windows, DST, quota identities, duplicates, exact measurement comparisons and aggregates.

Execution integration covers full 12-week history (12/30 = 40%), missed/partial/skipped and empty
weeks, prospective schedule revisions, confirmed denominators, unplanned exclusion, correction
reasons and audits, separate check-ins, weekly reviews, retrospective, archive and definition-only
copy. Direct database tests exercise concurrent five-goal inserts, invalid journal shapes,
duplicate periods, immutable allocation/history, cross-owner links and transaction rollback.
HTTP tests exercise concurrent cycle starts/corrections and owner/session/CSRF protection.
Migration evidence includes all-version round trips and populated 0002 -> 0003 preservation.

Run the same disposable runner for future regressions; do not replace it with mocked SQL.
`scripts/check_history.py` supplements the existing candidate scan with reachable historical
blob scanning. `scripts/check_typescript_format.mjs` uses the locked TypeScript formatter.
Phone/offline release tests remain explicitly unrun, with Phase 03/06 gates unchanged.
