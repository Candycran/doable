# Doable development instructions

## Start here
Read README.md, docs/V1.5_OVERRIDES.md, docs/PRODUCT_BLUEPRINT.md, docs/DESIGN_SYSTEM.md, docs/DEVELOPMENT_ROADMAP.md, docs/SECURITY_REQUIREMENTS.md, tests/ACCEPTANCE_TESTS.md and design/mascot-placement.json before changing code. Inspect relevant V1.5 screen HTML and the accepted visual reference. Original approved DOCX and PDF are in docs/approved. The explicit V1.5 overrides supersede older contradictions; functional and security requirements are otherwise unchanged. The HTML is a visual reference, not production code. Never paste it into an app and declare implementation complete.

## Architecture and boundaries
- Mobile-first PWA: Expo + React Native + TypeScript + React Native Web; Python FastAPI API, SQLAlchemy, Alembic. Do not introduce Node/Next.js backend or desktop-only architecture. Propose dependency versions after checking supported compatibility. Preserve offline operations without running a Python server on the phone.
- Single owner, online verified Google identity, device-local offline unlock and encrypted IndexedDB records/outbox, durable hosted database. Offline client mirrors required Python domain logic using shared golden fixtures. Prefer same-origin HTTPS; local development only may use localhost. Use explicit migrations and idempotent sync, no private API response cache, no silent overwrites.
- Never insert secrets into frontend or repo. Public Google client ID is configuration, not a client secret. Use untracked environment files, documented examples with empty values, least privilege, owner checks and rate limits. No paid accounts, deployment, cloud changes or destructive actions without owner's authorization.
- Use exact approved palette/fonts and mascot files. No sleep pose or animation. No Lucide, pure-white page, gradients, shadows, decorative ribbons, emojis, bento grids, excessive cards, skeletons, hover animation, or generic template design. Read full design exclusions. Bundle fonts locally from official sources and keep license notices; no remote runtime fonts. Official Google control only. Use custom SVG icon paths, labels, 44px minimum touch targets, focus, contrast and reduced motion. No fake data in release.

## Workflow
Complete only the phase requested. Before edits, report intended files, assumptions, risks and tests. Stop for material product/security decisions, not routine implementation details. Build small vertical slices. After edits, run appropriate tests and report exact commands/results, failing or unrun tests, screenshots/phone viewport evidence and remaining blockers. Do not claim a test passed if not run. Use Git checkpoints when requested; do not commit secrets. Never overwrite approved reference files; log changes in docs/DECISIONS.md. Do not scaffold the whole product at once. Review gate at each phase; wait for explicit approval before advancing.


## Mandatory stack clarification approved 29 November 2026
- The application backend must remain entirely Python using FastAPI.
- The frontend must remain React Native, Expo, React Native Web and TypeScript.
- Feature screens must use reusable React Native TSX components.
- The HTML files under design/ are visual references only.
- Browser-specific TypeScript/JavaScript required for IndexedDB, Web Crypto, workers and service workers is permitted.
- Node.js is permitted for development, testing and compilation only, not as an application backend.
- Do not replace the approved stack without explicit owner approval.
