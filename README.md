# Doable | Codex development handover V1.5

This is a specification and asset starter folder, not a working web app. All approved documents and 54 V1.5 visual references are included. The next action is Phase 0, planning and repository setup, not full implementation.

## Start on Windows
1. Extract the ZIP to a dedicated folder, e.g. `Documents/Doable`. Open the extracted `Doable_Codex_Starter_V1.5` folder as the workspace in Codex.
2. Keep the entire folder together. Review `AGENTS.md` and `docs/V1.5_OVERRIDES.md`. Open `design/Doable_Mobile_UI_V1.5.html` in Chrome or Edge for the board (online Google Fonts only in reference). `design/screens/` contains individual HTML references.
3. Copy `prompts/00-project-setup.md` into Codex. Ask it to perform only that phase. Review proposed structure and security decisions before proceeding. Do not provide secrets in chat or commit them.
4. Use subsequent prompts in order, one phase at a time, reviewing tests and actual mobile views. Development needs Git, supported Python and Node versions, and package installation; choose exact versions and lockfiles in Phase 0 after checking compatibility. No project-specific credentials or hosting account are included.

## Folder map
- AGENTS.md: persistent implementation instructions.
- docs/approved/: exact approved blueprint, design system and mobile wireframes.
- docs/: extracted Markdown blueprint (figures are in original), design system, later overrides, roadmap, security, decision register.
- design/: approved V1.5 board, 54 individual references, accepted visual direction and icon preview, mascot placement map.
- assets/: 38 original/custom SVGs, 13 static mascot originals and 13 UI derivatives, seven active GIFs and manifest. No sleep asset. Fonts intentionally not included; obtain approved fonts and licenses in setup. Google sign-in uses official control.
- prompts/: stage-by-stage instructions.
- tests/: acceptance test specification; no tests are represented as executed application tests.

## Verification status
The source documents are copied; Markdown text/tables extracted from the blueprint in document order. All 54 reference files and 13 pose pairs are present. SVGs were generated and rendered to an icon preview. GIF data decoded frame-by-frame and filenames corrected; production playback and exact style consistency remain to be checked. UI typography, real authentication, mobile offline persistence, production security and sync are not yet implemented or verified. No deployment or account creation has occurred.

## Phase 00 foundation added 28 November 2026

The original handover above is preserved. Local setup, empty configuration templates and
locked Python/Expo dependencies are now present. No feature screens, API, authentication,
vault, sync or deployable offline PWA has been implemented.

- [Development setup and commands](docs/DEVELOPMENT_SETUP.md)
- [Phase 00 architecture, dependencies, conflicts and open decisions](docs/PHASE_00_ARCHITECTURE.md)
- [Proposed route map for all 54 reference views](docs/ROUTE_MAP.md)
- [Testing plan](docs/TEST_PLAN.md) and [Phase 00 results](docs/PHASE_00_REPORT.md)

The frontend blank entry is only a compilation boundary. Do not treat it as an approved UI.
Review Phase 00 and explicitly approve Phase 01 before implementing the Python API.

## Phase 01 backend ready for review

The approved Phase 00 checkpoint is committed. The Python API foundation, real-PostgreSQL
migrations and security/ownership tests are implemented on phase-01-backend-foundation.
See [backend setup and API contract](docs/PHASE_01_BACKEND.md) and
[Phase 01 results and remaining gates](docs/PHASE_01_REPORT.md). The frontend remains blank.
No production credentials or hosting are configured. Phase 02 requires explicit approval.
