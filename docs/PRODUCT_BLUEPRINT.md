<!-- Text and tables extracted from the approved DOCX; visual figures retained in original. Read V1.5_OVERRIDES.md first. -->

# DOABLE

Product blueprint

Mobile-first offline edition  |  Version 1.1

Product requirements, experience design, technical architecture and release criteria

26 November 2026  •  Revised implementation baseline

Purpose

A personal habit and execution application inspired by The 12 Week Year. Doable turns a defined vision into a manageable cycle, weekly commitments and daily action. It records progress locally, supports reflection and uses an original mascot to encourage consistency without punishment or pressure.

Scope: single-owner, phone-first installable web app (PWA) with Python backend and React Native frontend. First Google sign-in and device enrolment require internet; thereafter local unlock and core activities work offline. Desktop access is secondary. This is a specification, not a tested application.

## Contents

| Section | Subject | Page |
| --- | --- | --- |
| 01 | Product direction and scope | 3 |
| 02 | 12-week execution model | 4 |
| 03 | Habit tracking and scoring rules | 5 |
| 04 | Daily check-ins and weekly reviews | 6 |
| 05 | Information architecture and navigation | 7 |
| 06 | Screen requirements: setup and execution | 8 |
| 07 | Screen requirements: review and management | 9 |
| 08 | Brand identity and visual system | 10 |
| 09 | Five cycle identities | 11 |
| 10 | Mascot motion and interaction system | 12 |
| 11 | Anti-vibe-coded design standards | 13 |
| 12 | Offline architecture and installation | 14 |
| 13 | Data model and integrity | 15 |
| 14 | API contract and source structure | 16 |
| 15 | Security, privacy and recovery | 17 |
| 16 | Implementation plan and testing | 18 |
| 17 | Release acceptance and decision register | 19 |
| 18 | Reference materials and asset inventory | 20 |

Reading guide: the product rules and design exclusions are binding for V1. Suggested implementation defaults are identified as such and may be revised before development. Requirement IDs can be used to track implementation and test coverage.

## 01  Product direction and scope

### Product intent

Doable is a private execution workspace for one owner. It resembles a personal planner: clear daily actions, a visible 12-week horizon, useful feedback and an encouraging character. Google sign-in establishes identity; no advertising, pricing page or social feed.

### Objectives and success measures

| Objective | Evidence of success |
| --- | --- |
| Plan with purpose | Create a cycle, choose an identity, define up to five goals and attach actionable measures. |
| Act consistently | Open Today, check in, record an activity and see the updated score without internet. |
| Reflect and adapt | Complete weekly reviews, retain original commitments and make reasoned adjustments. |
| Preserve ownership | Restart, export, restore and review past cycles without losing saved records. |
| Build an identifiable product | Use the approved mascot, fonts, colour system and motion rules consistently. |

### Release scope

V1: Google sign-in, device enrolment and offline PIN; installable mobile PWA; vision, cycles, goals, habits, commitments, daily logs, both check-ins, scores, reviews, insights and archive; five cycle identities, eight animations, sync, backup, import/export, settings and legal pages.

V2 candidates: strategic, buffer and breakout time blocks; focus timer and focus mode; more advanced insights, confidence tracking, personal rules and recovery suggestions; reminder scheduling outside the app; optional accountability exports. Habit weighting, if added, must be a separate metric rather than changing the official execution score. Mood and energy check-ins are already included in V1. V3 candidates: optional local or online AI planning, accountability partners and expanded multi-device collaboration, subject to separate approval.

Out of scope: paid subscriptions, external analytics, multi-user administration, social comparisons and mandatory AI APIs. A hosted HTTPS Python API and web bundle are required. Independent phone use is mandatory; a desktop server or computer must not be needed.

## 02  12-week execution model

The 12 Week Year emphasises focused execution over a compressed planning horizon, weekly measurement and regular accountability. Its official materials recommend an 85% execution benchmark [1, 2]. Doable adapts these principles into an original personal workflow; the five-goal limit, mascot themes and check-ins are Doable-specific design decisions.

### Cycle lifecycle

| Stage | Required behaviour |
| --- | --- |
| Vision | Store a longer-term vision, annual direction and reason for the current cycle. Editing the vision does not rewrite past cycles. |
| Draft | Choose title, mission, start date, identity, colour marker and one to five goals. Preview the 84-day calendar and first week. |
| Active | Only one active cycle. Week 1 begins on the chosen start date; days 1–84 form twelve consecutive seven-day weeks. |
| Review | Review outcomes and execution after day 84. Optionally take seven days for reflection, rest and the next plan; these days are not scored as part of the cycle. |
| Archive | Retain goals, schedules, activity logs, reviews and outcomes. Opening a past cycle does not activate it. |

### Goals and measures

Each goal has a name, motivation, outcome target, baseline, target date and optional unit. Lag measures record the desired result; lead measures capture controllable actions that contribute to it. A goal may have several recurring habits and one-off weekly commitments. A shared action has one primary goal and may optionally be linked to other goals without counting twice.

Example: a goal to complete a portfolio project might have a lag measure of one finished project, with lead actions of four focused coding sessions per week and one weekly progress review. Completion of sessions increases execution; finishing the project updates the outcome measure.

### Cycle theme rules

Choose one of five static mascot identities per cycle, regardless of the number of goals. The five-goal cap is independent of the five identity options. Allow edits to the title, mission and theme, but preserve the date and score history of a started cycle. Require a confirmation before ending a cycle early.

## 03  Habit tracking and scoring rules

### Habit definition and activity recording

A habit has a title, linked goal, schedule, start/end dates, completion type (binary, count, duration or quantity), target, unit and optional note. Support selected weekdays, daily schedules and flexible weekly frequency. Convert schedules into identifiable planned occurrences. For flexible weekly quotas, count completed distinct occurrences up to the quota, without forcing them into particular days.

| Status | Meaning and scoring |
| --- | --- |
| Pending | Planned action not yet due or not yet recorded; no automatic claim of success. |
| Completed | Recorded target met; counts once toward execution. |
| Partial | Recorded value below target; progress visible, but not a completed action. |
| Missed | Due period ended without completion; remains in the original denominator. |
| Skipped / excused | User records a reason; remains in the locked denominator. Approved plan changes apply prospectively. |
| Unscheduled | Extra activity; retained in history but does not inflate planned execution. |

### Score formula and edge cases

Weekly execution (%) = 100 × completed planned action occurrences ÷ committed occurrences. Example: 34 completed out of 40 planned = 85%. For a week in progress, display completed out of all committed actions, and label it provisional. Show a separate due-to-date completion rate if useful. A week with no commitments is “Not scored”, never 0% or 100%.

Daily execution uses that day’s scheduled occurrences; flexible weekly actions are shown separately until assigned. Cycle execution is total completed occurrences divided by total committed occurrences across scored weeks; weekly average, if displayed, is labelled separately. Calculate with full precision and round only for presentation. Never combine mood, check-in participation, lag outcomes or unplanned extra actions into the official score.

Lock a weekly commitment snapshot when the user confirms the plan. Later edits create a recorded revision and cannot silently remove missed actions from the original score. Backdated corrections require a reason and update the affected score with an audit trail. Use streaks as optional indicators of consecutive scheduled successes, not a penalty or a replacement for execution.

## 04  Daily check-ins and weekly reviews

### Morning check-in (FR-01)

Open from Today or Dashboard, with a configurable preferred time. Ask for mood, sleep quality, energy (1–5), main intention and anticipated obstacle. Use text-labelled mascot expressions rather than emojis. Optional notes may be left blank. Save one morning entry per local calendar day; allow edits and show saved status. Show the daily priorities after submission and play the short check-in animation once.

### Evening check-in (FR-02)

Automatically show planned and completed activities from the daily tracker. Ask what went well, what blocked incomplete actions, perceived productivity and what to change tomorrow. Capture an optional mood/energy rating and reflection. Do not make the user re-enter completion records. Unlogged actions remain editable; saving a reflection does not mark them complete. The wind-down animation follows a successful save.

### Weekly planning and review (FR-03)

Before a week begins, propose actions from active schedules and unfinished future commitments. Allow review and explicit confirmation of the week’s commitments. At the end of each week, present planned/completed totals, execution percentage and outcome progress. Ask for wins, blockers, lessons, next-week adjustments and a confidence rating if desired. Save the review even when the score is below target.

### Cycle retrospective (FR-04)

Summarise goal outcomes against baseline and target, weekly scores, completed actions, strongest habits, unfinished work and lessons. Provide an archive action and optional reset week. Offer to copy selected habits into a new draft without copying old completions.

### Recovery without guilt

If a streak breaks, show the actual record, a supportive message and a practical next step. Suggest rescheduling future actions or reducing future commitments, not rewriting past data. Check-ins remain optional and editable. Reminders are local, configurable and suppressible; V1 in-app reminders work while the application is open. Closed-app reminders require separately tested OS scheduling.

Example feedback: “You completed 6 of 8 planned actions. What would make the next week easier to follow?” The app must not make the mascot appear ill, abandoned or harmed when activities are missed.

## 05  Information architecture and navigation

All ten approved sections remain. On phones, bottom navigation provides Home, Today, Plan, Insights and More; nested routes expose all sections. Desktop may use a sidebar. Check-ins live in Today and Dashboard. Preserve safe areas and avoid horizontal overflow.

| Route | Primary purpose |
| --- | --- |
| /dashboard | Current cycle, day/week context, next action, daily check-in status, weekly execution and mascot. |
| /cycle | Vision, cycle overview, mission, dates, selected identity and 12-week timeline. |
| /weekly | Week selector, scheduled actions, commitments, confirmation and score. |
| /today | Morning/evening check-ins, due actions, quick logging and daily notes. |
| /habits | Habit library, schedules, targets, pause/resume and activity history. |
| /goals | Up to five active goals; lead/lag measures and progress updates. |
| /reviews | Weekly reviews, retrospective and saved reflection history. |
| /insights | Actual data: trends, completion patterns and optional mood/energy associations. |
| /archive | Past cycles with read-only overview and export; create new draft from selected items. |
| /settings | Profile, preferences, security, backup, restore, privacy and terms. |

### Entry and flow rules

First launch: Google sign-in online, enrol device/PIN, cache and verify offline readiness, welcome/vision, create cycle, weekly plan, Today. Returning launch: local unlock, Dashboard or intended route. Check-ins lead to Today; weekly review leads to next plan; week 12 leads to retrospective.

Public routes: Google sign-in, local unlock and legal pages. Local data routes require an unlocked device vault; server routes require a valid server session and ownership. Deep links restore the intended safe route after unlock. No active cycle: offer creation.

## 06  Screen requirements: setup and execution

| Screen / ID | Functional specification and primary action |
| --- | --- |
| Setup and login<br>FR-05 | First sign-in online using official Google button; show legal links. Enrol local PIN/passphrase, prepare offline data/assets and show readiness. Returning user unlocks offline. Google reauth for server sync only; recovery warns of unsynced loss. |
| Onboarding<br>FR-06 | Short mascot welcome; explain cycle method; enter vision and create first draft. Allow skipping optional fields and resume saved draft. Primary: Create my cycle. |
| Dashboard<br>FR-07 | Show active cycle and identity, week/day, check-in status, next actions, provisional weekly score and progress. Use a dominant action appropriate to time/status. Primary: Check in or Open Today. |
| 12-Week Plan<br>FR-08 | Edit title, mission, identity, colour, vision; view weeks 1–12, dates and outcome summaries. Start only after valid plan; show reset week as optional. Primary: Start cycle or Edit plan. |
| Weekly Plan<br>FR-09 | Show planned occurrences grouped by goal, week dates and commitment counts; confirm snapshot; show revisions explicitly. Primary: Confirm weekly plan. |
| Today<br>FR-10 | Show date, two check-in entry points, scheduled activities grouped by priority or goal, flexible weekly actions, activity input, notes and undo. Show pending/completed state with text. Primary: Record activity. |
| Habits<br>FR-11 | List habits with schedule and target; create/edit, pause, resume, archive and inspect history. Validate positive targets and valid schedules. Primary: Add habit. |
| Goals<br>FR-12 | Display goal outcomes and linked actions; create/edit up to five active goals, log outcome measure and archive without deleting history. Primary: Add goal or Update progress. |

Design loading, empty, success, validation, offline, server unavailable, reauthentication, conflict and draft states. A local transaction confirms Saved on device; only server acknowledgement confirms Synced. Preserve drafts and offer retry; animations never block saving.

## 07  Screen requirements: review and management

| Screen / ID | Functional specification and primary action |
| --- | --- |
| Reviews<br>FR-13 | Select week; see execution score, planned vs completed counts, outcome changes and notes; complete review or retrospective; edit with revision history. Primary: Save review. |
| Insights<br>FR-14 | Weekly execution chart, completion by habit, weekday breakdown, streaks and goal outcome trend. Show date filters, units, denominator, empty states and accessible text summaries. Primary: Select period. |
| Archive<br>FR-15 | Browse completed/abandoned cycles, identity, dates, goals, scores and review history. Export or copy selected definitions into a draft. Primary: View cycle. |
| Settings<br>FR-16 | Display name, time zone, check-in times, target, motion, auto-lock, device storage, sync status, Google account and backup. Lock vs sign-out distinct. |
| Backup & restore<br>FR-17 | Export encrypted portable backup from local vault, including pending changes, or activity CSV. Validate import/version/integrity; preview and confirm; retain pre-restore copy. Reconcile imports safely. |
| Privacy & terms<br>FR-18 | Legal pages accessible online and cached offline. Explain Google sign-in, hosting, local data, sync, retention, deletion, export, risks and no tracking. |

### Insights rules

Python verifies authoritative calculations on sync. Offline, TypeScript reproduces the same deterministic formulas over local records, with shared fixtures. Show counts, missing observations and descriptive associations only. Proposed minimum seven paired observations; disclose sample size and provide labelled table alternatives.

### Editing and history

Changes to schedules affect future uncommitted occurrences. Logs can be corrected with timestamps and reasons. Archive records rather than deleting linked historical data. A full reset requires a backup offer and explicit confirmation. The app must never populate fake statistics; any development fixture must be labelled and disabled in the release build.

## 08  Brand identity and visual system

The product uses a warm, structured editorial aesthetic. The mascot supplies personality; navigation, data and forms remain calm and readable. The approved logo concept, red body, leaf and green scarf form the core brand identity.

| Fill | Token | Use |
| --- | --- | --- |
|  | #E24A33  Brand red | Brand marks, selected emphasis; test contrast. |
|  | #4CAF50  Growth green | Progress fills and illustrative accents. |
|  | #1E293B  Deep slate | Headings, navigation and strong structure. |
|  | #FFF975  Highlight yellow | Occasional highlight with dark text. |
|  | #F7F7F2  Warm white | Main application background. |
|  | #EEF1EB  Muted surface | Secondary surface and subtle grouping. |
|  | #152033  Dark text | Primary readable text. |
|  | #C53B28  Error red | Error emphasis, paired with clear text. |
|  | #2E7D32  Success green | Success text, buttons if contrast passes. |

### Typography and layout tokens

Fredoka: logo, major headings (36–40 px), section headings (24–28 px) and prominent numbers (40–48 px). Plus Jakarta Sans: body (16 px), labels (12–14 px), controls (14–16 px), subheadings (18–20 px) and tabular data. Bundle both locally, including license files; test actual font weights and numerical alignment.

Spacing: 4, 8, 12, 16, 24, 32, 48, 64 px. Corners: 0, 2, 4, 6 px only for standard controls and panels. No interface drop shadows. Use fine borders, open sections and alignment rather than stacks of cards. Custom SVG icons from a consistent family; no Lucide or emoji substitutions.

Accessibility targets: WCAG 2.2 AA contrast (4.5:1 for normal text; 3:1 for large text and relevant controls), keyboard focus, labelled controls, meaningful status text and responsive type. These are implementation targets, not verified compliance.

## 09  Five cycle identities

The identities below are static illustrations chosen during cycle creation. They are thematic and remain distinct from the eight animated feedback assets. Each cycle stores one identity key and a separately selected marker colour. Identity selection never restricts the goals that can be created.

|  | Explorer / Trailblazer<br>Career pivots, new projects, new skills and unfamiliar challenges. Curious and adventurous.<br>Source: trailblazing_mascot_adventure.png |
| --- | --- |
|  | Builder / Maker<br>Coding, studying, writing and building routines. Steady, practical progress.<br>Source: chibi_builder_mascot_laying_bricks.png |
|  | Athlete / Energizer<br>Fitness, nutrition, sleep and hydration. Determined and active.<br>Source: energetic_fruit_mascot_workout_pose.png |
|  | Zen / Recharge<br>Recovery, reading, mindfulness and decluttering. Calm and low-pressure.<br>Source: zen_mascot_with_warm_tea.png |
|  | Scholar / Strategist<br>Exams, financial planning, reading and life administration. Thoughtful and organised.<br>Source: scholar_strategist_mascot_study_scene.png |

Asset usage: onboarding identity picker, active cycle banner, cycle summary and archive thumbnail. Maintain consistent scale and framing. The artwork may contain illustrated highlights or celebratory marks; these are not a licence to add decorative sparkle icons, gradients or shadows to the interface itself.

## 10  Mascot motion and interaction system

Doable uses one recognisable mascot with a red body, green scarf and leaf. The eight short GIFs already generated form the initial motion library. Each event selects a single animation, with a static fallback and a reduced-motion option. The five identity illustrations are not animated.

| Asset key | Trigger and playback |
| --- | --- |
| welcome.gif | Onboarding welcome or first launch after setup. Play once. |
| idle.gif | Ready state when dashboard is settled. Gentle loop; stop off-screen. |
| check-in.gif | Morning check-in successfully saved. Play once. |
| recovery.gif | Missed streak or recovery prompt. Supportive reaction; play once. |
| habit-success.gif | A planned action becomes completed. Play once; suppress duplicate triggers. |
| milestone.gif | Weekly target achieved or a major goal milestone. Play once per event. |
| wind-down.gif | Evening check-in saved. Play once; calm transition. |
| planning.gif | Weekly planning or focus on drafting. Brief contextual loop only. |

### Motion specification

Button press: 100–150 ms; activity completion: 200–400 ms; route transition: 200–300 ms; progress fill: 400–600 ms; score reveal: 600–1,000 ms. Mascot event motion should generally stay within 1–3 seconds; onboarding may use 2–4 seconds. Current GIF assets have six frames and require playback/loop verification before release; durations are targets, not measured UI performance.

Prefer React Native Reanimated for interface motion and locally bundled GIFs for the mascot. Verify web playback and one-shot control; if the renderer cannot stop a looping GIF, switch to the static PNG after its intended duration or re-encode the asset. Do not block saving or route changes on playback. Respect OS reduced-motion preference and a local full-motion/off setting.

No hover animation, animated arrows, flashing, marquee, unnecessary simultaneous loops or continuous decoration. Mascot encouragement should be tied to real progress or recovery; never punish the user for a missed streak. Do not add further GIFs unless justified; absolute initial library maximum is ten.

## 11  Anti-vibe-coded design standards

All exclusions are binding. The seven reference videos informed the additional implementation rules below; the owner’s original list overrides any conflicting recommendation in a video.

| Category | Prohibited patterns |
| --- | --- |
| Colour and effects | Harsh gradients; gradient text; pure white backgrounds; rainbow colouring; liquid glass; drop shadows; purple and black theme; radial orbs; dot grids; neon colours; basic pastel schemes. |
| Composition | Three feature cards in a row; bento grids; coloured left stripes; decorative terminal windows; overly soft corner radii; repetitive nested cards; arbitrary badges or redundant eyebrow labels. |
| Typography and icons | Lucide icons; emojis; Inter, Geist or Space Grotesk; em dashes in UI copy; checkmark bullets; decorative sparkle icons; random italicised text; unnecessary monospace text. |
| Content and trust | Fake testimonials; three pricing tiers; absence of real product demos; “it’s not X, it’s Y” copy; vague marketing slogans; invented statistics; missing terms of service or privacy policy. |
| Interaction | Skeleton loaders; animated arrows; hover animations; false buttons; motion that blocks completion; distracting effects or unlabelled status changes. |

### Positive acceptance rules

Every page must have one primary action and a clear reading order. Use an open layout, optical alignment, consistent spacing, accessible contrast and useful empty states. Add secondary actions only when necessary. Show meaningful progress, loading, success and error feedback through text and restrained indicators rather than skeletons. Forms use visible labels and actionable validation.

Use real data and operational demonstrations. No fake charts or placeholders in release. Review at phone widths first, then desktop, long text, empty/populated states and reduced motion. No design-system substitutions without explicit approval.

The 30 original restrictions are represented above. Where the mascot itself includes highlights, check symbols or celebration details, retain the approved artwork; the ban concerns generic UI decoration and bullet styles. Functional habit-completion controls and accessible status indicators remain permitted.

## 12  Offline architecture and installation

V1 is an installable HTTPS PWA. Expo exports the React Native Web frontend; a hosted Python FastAPI API and database handle identity and authoritative sync. A service worker caches the application shell, fonts and mascot assets. IndexedDB stores the phone’s encrypted data vault and durable outbox. No PC is required.

| Layer | Technology and responsibility |
| --- | --- |
| Frontend | React Native + TypeScript, Expo, React Native Web; Expo Router client mode; service worker, web manifest, Dexie/IndexedDB, locally bundled assets and Reanimated. |
| Backend | Python FastAPI, Uvicorn, Pydantic, SQLAlchemy, Alembic; verified Google identity, authoritative domain logic, sync and server exports. Offline client mirrors required logic. |
| Persistence | Encrypted IndexedDB vault + durable outbox on phone; PostgreSQL preferred on server (durable SQLite single-instance alternative). Transactions and migrations on both. |
| Runtime | Hosted same-origin HTTPS site/API. Google enrolment online; local vault unlock offline. Sync on foreground/reconnect/manual retry; no PC dependence. |
| Packaging | Expo static web export, PWA manifest and service worker. Cache all core routes, fonts, GIFs and legal pages; installation instructions for Android/iOS. Verify offline readiness. |
| Transport | HTTPS mandatory in production; secure host-only session cookies and CSRF protection. Localhost development exception only. |

### Offline access and synchronisation

After online enrolment, unlock with a local PIN/passphrase; Google authentication cannot occur offline. Save records and outbox entries atomically; update scores locally. Sync on launch, reconnect, foreground and manual retry when authenticated. An expired server session pauses sync, not local access. Never discard pending changes.

### Installation and updates

Install from the browser after Google sign-in. Verify cache and vault readiness before promising offline use. Request persistent storage where supported; eviction remains possible. Stage updates and migrations without deleting queued records. Show pending counts and last sync; provide portable encrypted backup. Background sync is optional, not guaranteed.

## 13  Data model and integrity

Use client-generated UUIDs, stable device IDs, ownership paths, UTC timestamps, local dates and cycle time zone. Retain server revisions and tombstones, and a per-device sync cursor. Device storage uses encrypted records and a transactionally maintained outbox; server database is authoritative after reconciliation.

| Entity | Key fields and constraints |
| --- | --- |
| User, Session, Settings | User: Google issuer/sub unique, display name. Session: token hash, expiry, revocation. Device: UUID, owner, cursor, last sync. Settings: timezone, motion, check-in times, target. |
| Vision, Cycle | Vision text; Cycle: owner, title, mission, start/end, timezone, theme_key, marker, status. Partial unique index for one active cycle. |
| Goal, OutcomeLog | Goal: cycle, title, motivation, baseline, target, unit, state. OutcomeLog: goal, date, value, note; preserve history. Enforce max five active goals. |
| Habit, ScheduleVersion | Habit: primary goal, type, target, unit, state. Version: recurrence, effective date, end, weekly quota. Future-only edits. |
| WeeklyPlan, Occurrence | Plan: cycle, week number 1–12, locked_at, revision. Occurrence: plan, habit/one-off, due date or week, target snapshot, unique key. |
| ActivityLog | Occurrence or unscheduled action, actual value, status, note, recorded time, revision. Idempotency key and uniqueness prevent duplicate completion. |
| CheckIn, DailyNote | Owner, local date, morning/evening type unique; mood, energy, sleep, intention, reflection and blocker. Notes linked to date/cycle. |
| WeeklyReview, CycleReview | Unique cycle/week or cycle; reflection fields, score snapshot reference, outcome summary, revisions. |
| AuditEvent, PlaybackEvent | Audit and playback event IDs deduplicate corrections and animations. Sync operation: UUID, device, entity, base revision, payload, status; revision/tombstone and cursor for changes. Never log secrets. |

Enforce foreign keys, ownership, valid ranges, unique keys and version checks. Offline writes carry operation IDs and base revisions; server deduplicates transactionally. Conflicts preserve both versions for review, never silently overwrite. Keep rejected operations recoverable. Scores use locked occurrences and latest valid logs.

## 14  API contract and source structure

Versioned JSON REST API /api/v1. Public endpoints: Google auth, health and legal documents. All other requests need server session, ownership and CSRF checks on mutations. Local unlock grants device access only. Validate payloads and return field errors without stack traces.

| Resource | Proposed endpoints |
| --- | --- |
| Auth | POST /auth/google, /auth/logout; GET /auth/session; POST /devices/register; DELETE /devices/{id}. Local PIN enrol/unlock is device-side only. |
| Cycles and goals | GET/POST /cycles; GET/PATCH /cycles/{id}; POST /cycles/{id}/start or /archive; GET/POST /goals; PATCH /goals/{id}; POST /goals/{id}/outcomes. |
| Habits and weeks | GET/POST /habits; PATCH /habits/{id}; GET /weeks/{cycle_id}/{week}; POST /weeks/{cycle_id}/{week}/confirm; POST /occurrences/{id}/log; PATCH /logs/{id}; POST /weeks/{cycle_id}/{week}/revise. |
| Daily and reviews | GET /today?date=; PUT /check-ins/{date}/{period}; GET/PUT /daily-notes/{date}; GET/PUT /reviews/{cycle_id}/{week}; GET/PUT /retrospectives/{cycle_id}. |
| Insights and export | GET /scores, /insights, /archive; POST /sync/push; GET /sync/pull?cursor=; POST /restore/validate and /restore/confirm; GET /exports/activities; GET/PATCH /settings. Local export/import offline. |

Use 200/201/204, 422, 401, 403, 404, 409 and 429 appropriately. Mutation IDs, revision checks and transaction-based limits apply to direct and queued writes. Sync returns per-operation acknowledgement, conflict/rejection and a change cursor. No destructive GET requests.

### Proposed repository

| Directory | Contents |
| --- | --- |
| backend/app/ | main.py; config.py; db/; models/; schemas/; api/; services/ (auth, cycles, scoring, habits, checkins, reviews, insights, backups); security/. |
| backend/migrations/; tests/ | Alembic migrations, unit tests, API integration tests and fixtures. |
| frontend/app/; src/ | Expo routes; components/, features/, theme/, hooks/, api/, state/, accessibility/. |
| frontend/assets/; packaging/ | Fonts and licenses, PNGs, GIFs, icons; PWA manifest, service worker, local vault, outbox, migration and hosting configuration. |
| docs/; scripts/ | Blueprint, API schema, test matrix, design tokens, asset manifest, build and QA instructions. |

## 15  Security, privacy and recovery

Treat on-device and hosted data as private. HTTPS and Google identity do not encrypt local data automatically. Protect the local vault, server sessions and database; test account isolation, XSS and lost-device scenarios. The following checks are mandatory.

| Security checklist | Implementation and verification |
| --- | --- |
| Secrets and configuration | No keys in frontend or Git; environment/config validation; secret scan including history; no debug mode, reload or public API docs in release. |
| Authentication and permissions | Verify Google ID token signature, issuer, audience, expiry and nonce/CSRF as applicable; use issuer/sub, owner allowlist, opaque expiring sessions; Secure, HttpOnly, SameSite cookie. Local PIN derives vault key with vetted KDF; auto-lock and throttling. No admin routes. |
| XSS and input | Pydantic allowlists, length/range validation, plain text rendering, no untrusted HTML, output encoding, restrictive tested CSP and safe URL handling. |
| SQL injection and DB rules | Parameterized ORM; scoped access, foreign keys, unique constraints and private server DB. Validate queued changes server-side; encrypted local vault, no private API responses in service-worker cache. |
| CSRF and CORS | CSRF token and Origin validation; exact development CORS, same-origin production. Validate Google callback/state/nonce as appropriate; no wildcard credentialed CORS. |
| Rate limits and spend | Rate-limit auth and sensitive routes, sync batch/size/time limits. No paid services without approval; hosting budget cap/alerts where supported. |
| File import and export | Allowlist backup/CSV types, limit size, verify format/schema, reject path traversal and executable content; parse in safe staging area. No arbitrary attachments in V1. |
| HTTPS and headers | HTTPS required, no ignored certificate warnings. CSP compatible with Google Identity Services, frame-ancestors, nosniff, referrer and cache controls. Disable debug and public docs. |
| Data recovery | Authenticated encrypted vault/backups with vetted crypto, unique nonces and user-held recovery secret; no plaintext PIN or key at rest. PIN alone has limited entropy; offer passphrase. Atomic restore and pre-restore copy; storage eviction and XSS risks remain. |

Privacy/terms: disclose Google identity, hosting, local storage, sync, retention, export/deletion and no tracking. Forgot PIN: online Google reauth; recover synced data or restore encrypted backup. Warn that unsynced data may be unrecoverable without its key; never silently erase it. Lock preserves data; sign-out warns about pending changes.

## 16  Implementation plan and testing

Develop in increments with a review gate after each stage. Do not allow the coding agent to generate all screens and logic in one uncontrolled pass. Store the specification and design tokens in the repository; changes must be recorded.

| Phase | Deliverable and gate |
| --- | --- |
| 0. Specification | Approve blueprint, scope, open decisions and asset manifest. Write test cases before implementation. |
| 1. Experience design | Mobile-first wireframes and all screen states; approve high-fidelity designs and tokens before UI implementation. |
| 2. Backend foundation | Python hosted API, Google verification, DB, ownership, sessions and tests. Gate: protected CRUD and reauthentication pass. |
| 3. Execution engine | Implement Python domain engine and offline TypeScript parity fixtures, IndexedDB, durable outbox and idempotent sync. Gate: date/score and conflict tests pass. |
| 4. Frontend core | Implement setup, dashboard, plan, weekly, Today, habits and goals using React Native. Gate: end-to-end workflow with real persisted data. |
| 5. Reflection and assets | Implement both check-ins, reviews, insights, archive and eight GIFs/five identity poses. Gate: correct triggers, accessible reduced motion and no fake data. |
| 6. Recovery and packaging | Implement backup/restore, legal pages, service worker, manifest, cached assets and HTTPS deployment. Gate: cold offline restart on actual phones. |
| 7. Release QA | Run security, accessibility, visual, persistence and regression tests. Fix critical defects, verify build, tag V1.0 and document maintenance. |

### Quality strategy

Python pytest: scoring, recurrence, auth, ownership, revisions, idempotency and backup. Frontend tests: mirrored scoring fixtures, service worker, IndexedDB transactions, keyboard/touch, routing and sync failures. Test real Android Chrome and iOS Safari/home-screen PWA; 320–430 px first, then tablet/desktop.

Proposed targets: cached launch within five seconds and local activity save within 500 ms on the reference phone. Measure on actual hardware. No network requirement for core flows after enrolment. Test low storage, app termination, offline restart and interrupted updates.

## 17  Release acceptance and decision register

| Test ID | Release acceptance evidence |
| --- | --- |
| AT-01 Offline | After online Google enrolment/cache readiness, enable airplane mode; cold-launch, PIN unlock, create cycle/habit, log, check in, review and export. Restart and verify records. |
| AT-02 Cycle | Only one active cycle; sixth active goal rejected server-side; correct 84-day duration across month/year boundaries; reset week excluded. |
| AT-03 Score | 34/40 = 85%; zero-plan week not scored; duplicate, partial, missed, skip, extra and revised records handled as specified. |
| AT-04 Check-ins | One morning and evening entry per date; editable, optional notes, history retained; no duplicate activity logging. |
| AT-05 History | Future schedule edits preserve past snapshots; archive retains outcomes, notes and scores; cycle template copying creates no old completions. |
| AT-06 Security | Verify Google token validation, server session, ownership, CSRF/CORS, XSS, injection, rate limits, secret scan, device vault/lock and production HTTPS. |
| AT-07 Recovery | Offline encrypted backup/restore includes pending changes; wrong key or malformed input fails safely; pre-restore copy retained. Warn on storage removal. |
| AT-08 Design | All exclusions, touch targets, contrast, keyboard, safe areas, reduced motion, real data and GIF playback; test Android/iOS and desktop. |
| AT-09 Runtime | Interrupt sync, reconnect, retry, expire session, replay duplicates and conflict changes. No false synced status, loss or duplicate counts. Offline cold restart and update preserve outbox. |

### Decisions requiring implementation confirmation

Defaults to confirm: hosting and persistent server database (PostgreSQL preferred; SQLite only with durable single-instance storage), Google client configuration, vault KDF/PIN recovery, browser installation and sync conflict UX. Retain locked plans, unweighted score, optional reset week and seven paired observations. No paid hosting selected.

No release until core offline, security, persistence and scoring tests pass. V1 is not yet implemented; the blueprint records requirements and proposed defaults rather than completed validation. Any exception to a mandatory restriction needs an explicit change record.

## 18  Reference materials and asset inventory

### Framework and technical references

[1] The 12 Week Year Company. The 12 Week Year methodology and execution approach. https://12weekyear.com/

[2] The 12 Week Year Company. The Game of Work. https://12weekyear.com/post/the-game-of-work (weekly execution benchmark).

[3] Expo documentation. Publish websites. https://docs.expo.dev/guides/publishing-websites/ ; MDN. Using Service Workers. https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers

[4] Google Identity Services. Verify the Google ID token. https://developers.google.com/identity/gsi/web/guides/verify-google-id-token

[5] FastAPI. About HTTPS. https://fastapi.tiangolo.com/deployment/https/ ; MDN. Background Synchronization API. https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API

Product basis: prior Doable design decisions, original 30 exclusions, owner’s security checklist, seven supplied design reference videos (previous visual review, not a full audio transcript), and original mascot assets. The full book text was not supplied; the framework reference is to publicly available official materials, not a chapter-by-chapter study.

### Animation asset manifest

| Current supplied filename | Release filename |
| --- | --- |
| chibi_mascot_welcome_animation.png | welcome.gif |
| kawaii_leaf_mascot_animation_frames.png | idle.gif |
| chibi_check_in_celebration_animation.png | check-in.gif |
| kawaii_mascot_recovery_animation.png | recovery.gif |
| cheerful_mascot_success_animation.png | habit-success.gif |
| celebrating_star_trophy_mascot_animation.png | milestone.gif |
| chibi_mascot_s_sleepy_wind_down.png | wind-down.gif |
| kawaii_mascot_planning_loop.png | planning.gif |

The eight supplied files were inspected: each contains GIF data with six frames, despite its .png extension. Rename on packaging; verify transparency, frame alignment, loop behaviour and consistent style. The five cycle identity PNGs shown on page 11 and Doable-refined-mascot.png are static assets. No animations or source code are embedded in this Word specification.
