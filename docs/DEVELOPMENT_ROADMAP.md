# Development roadmap
Each phase ends with review, tests, and an explicit owner decision to advance. See corresponding prompt. Keep code in backend/ and frontend/; preserve specs and reference assets.

| Phase | Deliverables | Gate |
|---|---|---|
| 00 | Repository/environment plan, dependencies, compatibility checks, AGENTS rules, test plan, decision register | Owner accepts scope and setup; no full app yet |
| 01 | Python domain/API foundation, DB migrations, verified Google login, secure sessions, owner allowlist | CRUD/auth/ownership tests pass; no fake Google auth in release |
| 02 | Cycle/goal/habit schedules, locked weekly occurrences, execution rules, check-in and review models; shared fixtures | Python and TS parity tests, dates and score invariants |
| 03 | Local encrypted vault, IndexedDB transactions, outbox, conflict-aware sync and reauth handling | Offline save/restart/replay/expired session tests |
| 04 | React Native component library, actual fonts, navigation, sign-in, onboarding, cycle setup and daily workflow | Screenshot comparison at mobile widths; real persisted data |
| 05 | Goals/habits, weekly plan, reviews, insights, archive, all check-in states and mascot motion | Complete journey + data/animation/reduced-motion tests |
| 06 | Settings, legal pages, backup/restore, installability, service worker, cache/version migration, deployment plan | Cold-launch airplane-mode and recovery tests; owner approves hosting before deployment |
| 07 | End-to-end security, accessibility, visual, performance and device QA | All critical acceptance tests pass, publish only with explicit approval |

No production deployment, paid service or real Google credentials before owner approval. Use local test fixtures only where clearly separated from production. Record open decisions, version choices, commands, tests and screenshots.
