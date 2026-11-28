# Phase 00 completion report

Prepared 28 November 2026. Phase 00 is complete for review. Phase 01 has not started.
This repository is a verified development foundation, not a working habit-tracking application.

## Work completed

Read AGENTS.md, README.md, V1.5_OVERRIDES.md, PRODUCT_BLUEPRINT.md, DESIGN_SYSTEM.md,
DEVELOPMENT_ROADMAP.md, SECURITY_REQUIREMENTS.md, DECISIONS.md, ACCEPTANCE_TESTS.md,
the Phase 00 prompt, mascot placement and animation/icon documentation. Reviewed the original
DOCX contents, 25-page mobile wireframe PDF, accepted visual reference, and all 54 V1.5 HTML
views. Rendered the 54 views in headless Edge with the locally obtained approved fonts.

Extracted the supplied package into the current workspace, preserving the previously prepared
.gitignore. All 152 approved package files were initially verified byte for byte against the
ZIP. APPROVED_FILES.json now protects their hashes. Only README.md and DECISIONS.md have
append-only setup notes; their original bytes remain intact. No approved reference or artwork
was replaced, recoloured or regenerated. The source inventory includes 54 screen references,
38 custom SVG icons, 13 mascot originals, 13 WebP derivatives and seven active GIFs.

Completed the earlier requested Git checkpoint: commit `07d8802`, titled
`Initial project specifications and design assets`, is pushed to `origin/main` at
https://github.com/Candycran/doable. Remote and local commit hashes were equal after the push.
The repository remains public under the owner's explicit instruction. Phase 00 additions and
notes remain local and uncommitted for review; they have not been pushed.

Created isolated backend and frontend dependency environments, pinned direct versions and
generated full lockfiles. The backend has no endpoints or database. The frontend is a
client-only Expo Router compilation shell whose index renders nothing; no product screens,
sample records, fake Google control or replacement visual identity were introduced.

Downloaded Fredoka and Plus Jakarta Sans variable fonts from a pinned commit of the official
Google Fonts repository, preserving both OFL notices and source/hash provenance. Runtime
loading and phone typography acceptance remain later work.

Added empty environment templates, broader secret/database/personal-record exclusions, binary
Git attributes, local tool-version files, editor conventions, preservation tests and a local
pre-commit guard. Activated `core.hooksPath=.githooks` for this clone. The guard scans staged
blobs and reports only filenames/rules, never credential values. It detects common secret
formats and nonempty templates; it is not a guarantee against every secret or personal record.
Manual staged review is still required. New clones must activate the hook themselves.

Documented the architecture, 54-view route mapping, domain entities, offline/security boundaries,
compatible dependency requirements, future test coverage, unresolved decisions and phase gates.
No cloud account, database instance, OAuth client, deployment or paid service was created.

## Resulting structure

```text
doable/
  .editorconfig, .gitattributes, .gitignore
  .node-version, .python-version
  .githooks/pre-commit
  AGENTS.md                         original instructions
  README.md                         original handover plus setup links
  assets/                           all original animations, icons and mascots
  design/                           original board, 54 screens and placement map
  docs/
    approved/                       original DOCX/PDF documents
    [original specifications]       unchanged
    DECISIONS.md                    append-only Phase 00 register
    APPROVED_FILES.json             original file hashes and lengths
    DEVELOPMENT_SETUP.md            requirements and exact local commands
    PHASE_00_ARCHITECTURE.md         scope, dependencies, risks and decisions
    PHASE_00_REPORT.md               this report
    ROUTE_MAP.md                    all 54 references mapped to future routes/states
    TEST_PLAN.md                    phase-to-acceptance coverage plan
  backend/
    .env.example                    all values empty
    pyproject.toml, uv.lock
    app/__init__.py                 package boundary only
    migrations/README.md            database approval/migration requirements
    tests/test_environment.py
    .venv/                          ignored local Python environment
  frontend/
    .env.example                    all values empty
    package.json, package-lock.json
    app.json, tsconfig.json
    app/_layout.tsx, app/index.tsx   blank compilation shell
    assets/fonts/                   two fonts, two OFLs, provenance and README
    src/README.md                   future client module boundaries
    packaging/README.md             deferred PWA/cache/update requirements
    tests/foundation.test.ts
    node_modules/, .expo/, dist/     ignored dependencies and generated output
  scripts/check_repository.py       source/index secret and config guard
  shared/fixtures/README.md          future synthetic Python/TS golden fixtures
  tests/
    ACCEPTANCE_TESTS.md              original specification, NOT RUN
    foundation/test_repository.py
  prompts/                          original phased instructions
  tmp/review/                       ignored reference-review text and screenshots
```

## Checks performed and results

Commands below use repository root unless a directory is stated. Dependency versions are
recorded in PHASE_00_ARCHITECTURE.md and the manifests/locks; the source records the full set.

| Command / inspection | Result |
| --- | --- |
| `python --version`, `node --version`, `npm --version`, `uv --version` | Python 3.13.15, Node 24.21.0, npm 11.19.0, uv 0.12.15 |
| `uv lock --project backend --check` | Passed, 64-package resolution agrees with lockfile |
| `uv run --project backend --frozen pytest -c backend/pyproject.toml backend/tests tests/foundation` | 18 passed; dependencies, source hashes, font hashes, empty templates, guard behavior and ignored paths |
| `uv run --project backend --frozen ruff check --config backend/pyproject.toml backend/app backend/tests tests/foundation scripts` | Passed |
| `uv run --project backend --frozen ruff format --check --config backend/pyproject.toml backend/app backend/tests tests/foundation scripts` | Passed, four Python files already formatted |
| `npm run typecheck` in frontend | Passed |
| `npm test` in frontend | Two tests passed; 54-view/13-pose inventory and valid non-sleeping asset references |
| `npm run check:expo` in frontend | Dependencies are up to date |
| `npm run doctor` in frontend | 20/20 checks passed |
| `npm run build:web` in frontend | Passed; Metro bundled 785 modules and exported the blank shell to ignored dist/ |
| `npm audit` / installation audit | Final tree: zero reported vulnerabilities |
| `uv run --frozen pip-audit` in backend | No known vulnerabilities found |
| `node -e "require('@expo/fingerprint').createFingerprintAsync(process.cwd(),{platforms:['web']}).then(r=>console.log(r.hash))"` in frontend | Fingerprint generated successfully with the patched minimatch dependency |
| `python scripts/check_repository.py` | Candidate-source scan passed, zero findings; includes DOCX XML and decompressed PDF streams |
| `python scripts/check_repository.py --staged` | Existing committed/index source scan passed, zero findings |
| Original ZIP comparison and image decoding | All 152 source files matched; supplied image/GIF frames decoded successfully |
| `node tmp/review-designs.cjs` | All 54 references rendered in Edge at 430px viewport with their 390px phone frames and local fonts; contact sheets reviewed |
| `git diff --check` | Passed for Phase 00 changes |
| `git ls-remote origin refs/heads/main` against `git rev-parse HEAD` | Both `07d880211559ac100c6eb55796745bd2133d5117` after initial push |

Reference review artifacts are local: tmp/review/screens/ contains the individual renders;
contact-1.png through contact-6.png show all 54; wireframes.png shows the original PDF pages.
These are reference-study evidence, not implemented-product screenshots. No product visual
comparison or physical-phone testing is claimed.

## Issues encountered and corrected

- Expo rejected TypeScript 7 as outside its supported package set. Pinned 6.0.3 and added the
  test tooling's Node types; final typecheck and Expo compatibility checks pass.
- npm initially reported three moderate entries stemming from one minimatch advisory. Applied
  a narrow @expo/fingerprint override to patched 11.0.1, then verified Doctor, export,
  fingerprinting and the final clean audit. No forced Expo downgrade was used.
- The sandbox blocked uv cache access, pytest cache permissions and Node worker creation.
  Re-ran affected checks under approved execution permissions. The failed temporary pytest
  cache was removed; subsequent commands completed successfully. These were not counted as passes.
- Ruff found formatting/line-length issues in new test/support scripts. Corrected them and
  reran lint/format checks using the same project configuration.
- Git treated the original PDF as text during the initial whitespace check. Added binary
  attributes and restaged the original bytes; no source PDF edits were made.
- Unauthenticated GitHub font metadata lookup hit a rate limit. Used the official repository's
  Git commit and immutable raw file URLs; font source and integrity remain recorded.

## Outstanding requirements and approval gate

Phase 00 introduces no hidden product decisions. PostgreSQL is the recommended server engine,
but engine/version, integration-test database setup, provider, region, costs and backups need
approval before relevant implementation/provisioning. The installed psycopg driver is preparation.
Google OAuth origins/client configuration and exact owner issuer/sub must be supplied through
untracked settings before real authentication can work. No secrets should be placed in chat.

Vault KDF parameters, PIN/passphrase policy, key wrapping, recovery secret and device/session
lifecycle need an approved threat model before Phase 03. Sync conflict/rejected-operation UX
must preserve both versions and pending changes. Browser storage eviction, low-entropy PINs,
XSS and interrupted updates remain material risks until implementation and tests exist.

One unresolved visual conflict remains: evening-success reference 10B/placement uses encourage,
while explicit V1.5 text requires reflective static art. Recommend reflect; obtain the owner's
decision before building that view. Explicit V1.5 already resolves sleeping GIFs, five-tab
navigation, the exact tagline and prohibited older decorative treatments.

Confirm target Android/iOS models and browser versions. All application acceptance tests
AT-01 through AT-12 remain unrun: authentication, ownership, DB migrations, scoring parity,
vault encryption, sync, backups, installability, actual cold offline restart, accessibility,
performance and production security. Future gates and their required evidence are in TEST_PLAN.md.

Review this foundation and approve Phase 01 explicitly before Python API/domain/auth work begins.
No Phase 01 implementation will start as part of this task.

## Approval checkpoint, 28 November 2026

The owner approved this report and the setup/architecture documents. Subsequent
clarifications approve PostgreSQL 18.7 for Phase 01, require actual database integration
and migration tests, prohibit first-login ownership, and resolve 10B to Reflective Do.
See the append-only V1.5 overrides and decision register. The original phase results
above are historical; Phase 01 is now authorised on a dedicated branch.
