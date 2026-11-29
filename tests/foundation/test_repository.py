"""Preservation and configuration checks; no product acceptance claim."""

import hashlib
import importlib.util
import json
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("guard", ROOT / "scripts/check_repository.py")
guard = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(guard)


def test_approved_source_files_are_preserved():
    manifest = json.loads((ROOT / "docs/APPROVED_FILES.json").read_text())
    for name, record in manifest.items():
        content = (ROOT / name).read_bytes()
        if name in {"AGENTS.md", "README.md", "docs/DECISIONS.md", "docs/V1.5_OVERRIDES.md"}:
            content = content[: record["bytes"]]  # New notes may only be appended.
        assert hashlib.sha256(content).hexdigest() == record["sha256"], name


def test_fonts_match_official_downloads():
    folder = ROOT / "frontend/assets/fonts"
    manifest = json.loads((folder / "provenance.json").read_text())
    for record in manifest["files"]:
        assert (
            hashlib.sha256((folder / record["file"]).read_bytes()).hexdigest() == record["sha256"]
        )


@pytest.mark.parametrize("name", sorted(guard.TEMPLATES))
def test_configuration_examples_have_only_empty_values(name):
    assert guard.findings(name, (ROOT / name).read_bytes()) == []


def test_guard_rejects_secrets_without_echoing_them():
    synthetic = ("gh" + "p_" + "a" * 36).encode()
    assert guard.findings("example.txt", synthetic) == ["GitHub token"]
    assert guard.findings("backend/.env.example", b"DOABLE_SESSION_SECRET=nonempty")
    assert guard.findings("empty.txt", b"No credentials here.") == []


@pytest.mark.parametrize(
    "name",
    [
        ".env",
        "backend/.env.production",
        "local.sqlite3-wal",
        "data/activity.json",
        "credentials.json",
        "release.keystore",
        "frontend/node_modules/private.txt",
    ],
)
def test_sensitive_paths_are_ignored(name):
    result = subprocess.run(["git", "check-ignore", "-q", "--no-index", "--", name], cwd=ROOT)
    assert result.returncode == 0
