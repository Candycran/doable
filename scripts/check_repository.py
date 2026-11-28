"""Review tracked/untracked candidates or the exact Git index without printing secrets.

This is a local guard against common mistakes, not a comprehensive secret detector.
Review personal data manually; Git hooks can be bypassed and do not travel with a clone.
"""

import argparse
import io
import re
import subprocess
import zipfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEMPLATES = {"backend/.env.example", "frontend/.env.example"}
RULES = {
    "private key": rb"-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----",
    "GitHub token": rb"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b",
    "Google API key": rb"\bAIza[0-9A-Za-z_-]{30,}\b",
    "AWS access key": rb"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b",
    "JWT": rb"\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\b",
    "credential URL": rb"(?i)(?:postgres(?:ql)?|mysql|https?)://[^\s/:]+:[^\s/@]+@",
    "assigned secret": (
        rb"""(?im)\b(?:api[_-]?key|client[_-]?secret|password|access[_-]?token|refresh[_-]?token)"""
        rb"""\s*[=:]\s*["']([^"'\r\n]{8,})["']"""
    ),
}


def findings(name: str, data: bytes) -> list[str]:
    issues = []
    if name in TEMPLATES:
        for line in data.decode("utf-8").splitlines():
            if line.strip() and not line.lstrip().startswith("#"):
                if "=" not in line or line.partition("=")[2].strip():
                    issues.append("nonempty or invalid configuration template")
    blobs = [data]
    if name.endswith(".docx"):
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            blobs.extend(archive.read(n) for n in archive.namelist() if n.endswith(".xml"))
    if name.endswith(".pdf"):
        for stream in re.findall(rb"stream\r?\n(.*?)\r?\nendstream", data, re.S):
            try:
                blobs.append(zlib.decompress(stream))
            except zlib.error:
                pass
    for label, pattern in RULES.items():
        if any(re.search(pattern, blob) for blob in blobs):
            issues.append(label)
    return issues


def git(*args: str) -> bytes:
    return subprocess.check_output(["git", *args], cwd=ROOT)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--staged", action="store_true", help="Scan index blobs, not working files")
    args = parser.parse_args()
    options = ["--cached"] if args.staged else ["--cached", "--others", "--exclude-standard"]
    names = sorted(set(git("ls-files", "-z", *options).decode().strip("\0").split("\0")))
    failures = []
    for name in filter(None, names):
        path = ROOT / name
        if not args.staged and not path.exists():
            continue
        ignored = subprocess.run(
            ["git", "check-ignore", "-q", "--no-index", "--", name], cwd=ROOT
        ).returncode
        if ignored == 0:
            failures.append((name, "ignored/private/generated path included in index"))
        data = git("show", f":{name}") if args.staged else path.read_bytes()
        failures.extend((name, label) for label in findings(name, data))
    for name, label in failures:
        print(f"BLOCKED {name}: {label}")
    print(f"Reviewed {len(names)} file candidates; {len(failures)} findings (values redacted).")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
