# Proposed pull-request checks

**Owner approval pending.** No workflow, branch rule or billing setting has changed. PR #3 had no reported GitHub check runs. The following is a proposed minimum for future PRs into main. It must first be demonstrated on a disposable PR.

## Four required checks

Use unique, stable job names on every `pull_request` targeting main, including documentation changes. Test the proposed merge tree. No path filters, privileged PR events, bypass flags, silent skips or ignored failures. Apply bounded timeouts, read-only repository permissions and no persisted checkout credentials. Pin actions by reviewed full commit SHA. Use disposable runners without deployment keys, environments, production data or a shared writable cache. Never upload profiles, databases, raw logs or credentials.

From the repository root use a clean checkout with full history and fetched base SHA. Pin the runner image and verified tool downloads when implementing. Use .python-version (3.13.15), .node-version (24.21.0), npm 11.19.0, a pinned uv version and exact PostgreSQL 18.7 binaries. Use `uv lock --project backend --check`, `uv sync --project backend --frozen` including dev tools, and `npm --prefix frontend ci --ignore-scripts` where needed. Use the backend virtual environment for Python commands. Require unchanged lockfiles. No live client ID or dotenv.

| Job | Blocking checks |
| --- | --- |
| `integrity` | Run `git diff --check "$BASE_SHA" HEAD`, `python scripts/check_repository.py`, `python scripts/check_history.py` and `python -m pytest tests/foundation -q`. Verify checkout is not shallow. Use the trusted base copy of the manifest and verifier independently of PR edits. Require 54 screen files and seven original GIFs with approved hashes. Byte-compare bundled GIFs with originals. Reject manifest replacements and protected changes, preserving existing append-only rules. Require owner review of guard, test or workflow edits. |
| `dependencies` | Run `npm --prefix frontend audit --json` and `uv run --project backend --frozen pip-audit --timeout 35`. Require successful database queries and no findings. Keep sanitised advisory IDs, versions and paths. An unavailable feed is inconclusive and blocks merge. Review direct and transitive lock diffs, Expo compatibility and the [plist discrepancy](PHASE_05_DEPENDENCIES.md). No automatic fixes or suppressed advisories. |
| `web-pwa` | Run the frontend commands below. Use installed Playwright from the lockfile and an isolated Chrome channel compatible with the installation harness. Record browser versions. Require an actual packaged worker and successful offline, update and restore assertions. |
| `postgres-api` | Run the Python commands below on a non-root runner. Supply the verified web export from the same merge SHA with an integrity digest, or rebuild it. Fail on absent export, PostgreSQL version mismatch, missing browser, no tests, unexpected skips or runner cleanup error. The explicit selection includes the Chromium portable restore case once. |

### Web and PWA

```sh
node scripts/check_typescript_format.mjs
npm --prefix frontend run check:expo
npm --prefix frontend run doctor
npm --prefix frontend run typecheck
npm --prefix frontend test
EXPO_NO_DOTENV=1 npm --prefix frontend run build:web
test -s frontend/dist/sw.js
DOABLE_TEST_CSP=$(PYTHONPATH=backend python -c 'from app.release import CSP; print(CSP)')
test -n "$DOABLE_TEST_CSP"
export DOABLE_TEST_CSP
node frontend/tests/ui/pwa.mjs chromium
```

### PostgreSQL and API

Install lockfile-matched Playwright Chromium for the sync harness. Set PG_BIN to the verified binaries directory. Run all shell blocks with immediate exit on failure.

```sh
ruff check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts
ruff format --check --config backend/pyproject.toml backend/app backend/tests backend/migrations tests/foundation scripts
test -s frontend/dist/sw.js
export DOABLE_TEST_EXPORT="$PWD/frontend/dist"
python scripts/run_postgres_tests.py --pg-bin "$PG_BIN" --timeout 495 -- -q -k "not test_sync_acceptance and not test_sync_browser or portable_restore"
```

## Enforcement sequence

1. Confirm the repository plan supports [protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches), a second eligible reviewer and an approved Actions budget. Obtain approval before adding CI. Demonstrate a green PR and controlled failures for changed references, failed audit and failing test. Record check names and source application. These Linux commands have not run on GitHub.
2. After separate settings approval, require PRs, all four checks from GitHub Actions against up-to-date main, resolved conversations and an independent approval dismissed on new commits. Include administrators, prohibit force pushes and deletion, and preserve merge commits. If reviewer availability or plan support is missing, escalate before enforcement.
3. Additionally require affected three-engine and recovery suites before merging vault, worker, auth or protocol changes. Use the [recorded commands](PHASE_07_REPORT.md) and schedule fresh audits with a budget. Keep hardware, hosted recovery and release approval separate. A green PR cannot clear them.
