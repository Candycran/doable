"""Run tests on a fresh loopback-only PostgreSQL 18.7 cluster, then stop it.

Use the backend Python environment. --pg-bin points to an existing PostgreSQL bin
directory. This script never contacts or resets an existing application database.
Generated passwords stay in memory (and an ignored initdb password file briefly).
"""

import argparse
import os
import re
import secrets
import socket
import subprocess
import sys
import tempfile
from pathlib import Path

import psycopg
from psycopg import sql
from sqlalchemy.engine import URL

ROOT = Path(__file__).resolve().parents[1]


def run(args, **kwargs):
    return subprocess.run(
        [str(a) for a in args],
        check=True,
        creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        **kwargs,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pg-bin", type=Path, required=True)
    parser.add_argument("--timeout", type=int, default=7200)
    parser.add_argument("pytest_args", nargs="*")
    args = parser.parse_args()
    pg_bin = args.pg_bin.resolve()
    suffix = ".exe" if os.name == "nt" else ""
    version = subprocess.check_output([str(pg_bin / ("postgres" + suffix)), "--version"], text=True)
    if "18.7" not in version:
        raise SystemExit("This baseline requires PostgreSQL 18.7")
    print(version.strip(), flush=True)
    (ROOT / "tmp").mkdir(exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="postgres-tests-", dir=ROOT / "tmp"))
    cluster = folder / "cluster"
    password_file = folder / "bootstrap-secret"
    admin_password, app_password = secrets.token_hex(32), secrets.token_hex(32)
    password_file.write_text(admin_password, encoding="utf-8")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    started = False
    try:
        with (folder / "init.log").open("w") as log:
            run(
                [
                    pg_bin / ("initdb" + suffix),
                    "-D",
                    cluster,
                    "-U",
                    "doable_test_admin",
                    "--pwfile",
                    password_file,
                    "--auth=scram-sha-256",
                    "--encoding=UTF8",
                    "--locale=C",
                ],
                stdout=log,
                stderr=log,
            )
        password_file.unlink()
        run(
            [
                pg_bin / ("pg_ctl" + suffix),
                "-D",
                cluster,
                "-l",
                folder / "server.log",
                "-o",
                f"-h 127.0.0.1 -p {port}",
                "-w",
                "start",
            ],
            stdout=subprocess.DEVNULL,
        )
        started = True
        with psycopg.connect(
            host="127.0.0.1",
            port=port,
            user="doable_test_admin",
            password=admin_password,
            dbname="postgres",
            autocommit=True,
        ) as db:
            db.execute(
                sql.SQL(
                    "CREATE ROLE doable_test_app LOGIN PASSWORD {} "
                    "NOSUPERUSER NOCREATEDB NOCREATEROLE"
                ).format(sql.Literal(app_password))
            )
            for name in ["doable_phase01_test", "doable_phase01_migrations"]:
                db.execute(
                    sql.SQL("CREATE DATABASE {} TEMPLATE template0").format(sql.Identifier(name))
                )

        def url(user, password, database):
            return URL.create(
                "postgresql+psycopg",
                username=user,
                password=password,
                host="127.0.0.1",
                port=port,
                database=database,
            ).render_as_string(hide_password=False)

        admin_url = url("doable_test_admin", admin_password, "doable_phase01_test")
        environment = os.environ.copy()
        environment["DOABLE_DATABASE_URL"] = admin_url
        run(
            [sys.executable, "-m", "alembic", "-c", "backend/alembic.ini", "upgrade", "head"],
            cwd=ROOT,
            env=environment,
        )
        with psycopg.connect(
            host="127.0.0.1",
            port=port,
            user="doable_test_admin",
            password=admin_password,
            dbname="doable_phase01_test",
            autocommit=True,
        ) as db:
            db.execute("GRANT CONNECT ON DATABASE doable_phase01_test TO doable_test_app")
            db.execute("GRANT USAGE ON SCHEMA public TO doable_test_app")
            db.execute("REVOKE CREATE ON SCHEMA public FROM PUBLIC")
            for name in [
                "users",
                "auth_sessions",
                "login_challenges",
                "rate_limits",
                "visions",
                "vision_revisions",
                "cycles",
                "goals",
                "outcomes",
                "habits",
                "schedules",
                "weekly_plans",
                "occurrences",
                "activities",
                "journals",
                "domain_audit",
            ]:
                db.execute(
                    sql.SQL("GRANT SELECT, INSERT, UPDATE, DELETE ON {} TO doable_test_app").format(
                        sql.Identifier(name)
                    )
                )
            for name in ["sync_devices", "sync_owner_state", "sync_conflicts", "sync_bootstraps"]:
                db.execute(
                    sql.SQL("GRANT SELECT, INSERT, UPDATE ON {} TO doable_test_app").format(
                        sql.Identifier(name)
                    )
                )
            for name in [
                "sync_submissions",
                "sync_receipts",
                "sync_change_groups",
                "sync_change_events",
                "sync_aliases",
                "sync_resolutions",
                "sync_adoptions",
                "sync_bootstrap_items",
            ]:
                db.execute(
                    sql.SQL("GRANT SELECT, INSERT ON {} TO doable_test_app").format(
                        sql.Identifier(name)
                    )
                )
            db.execute("GRANT DELETE ON sync_bootstraps,sync_bootstrap_items TO doable_test_app")
        environment.pop("DOABLE_DATABASE_URL", None)
        environment.update(
            {
                "DOABLE_TEST_DISPOSABLE": "1",
                "DOABLE_TEST_DATABASE_URL": url(
                    "doable_test_app", app_password, "doable_phase01_test"
                ),
                "DOABLE_TEST_ADMIN_URL": admin_url,
                "DOABLE_TEST_MIGRATION_URL": url(
                    "doable_test_admin", admin_password, "doable_phase01_migrations"
                ),
            }
        )
        command = [
            sys.executable,
            "-m",
            "pytest",
            "-c",
            "backend/pyproject.toml",
            "backend/tests",
            "tests/foundation",
            *args.pytest_args,
        ]
        result = subprocess.run(
            command,
            cwd=ROOT,
            env=environment,
            capture_output=True,
            text=True,
            timeout=args.timeout,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
        output = (
            (result.stdout + result.stderr)
            .replace(admin_password, "[redacted]")
            .replace(app_password, "[redacted]")
        )
        # Pytest can abbreviate fixture representations before the full-password replacement.
        output = re.sub(r"postgresql\+psycopg://[^\s'\"]+", "[redacted database URL]", output)
        print(output, flush=True)
        (folder / "pytest.log").write_text(output, encoding="utf-8")
        return result.returncode
    finally:
        if password_file.exists():
            password_file.unlink()
        if started:
            run(
                [pg_bin / ("pg_ctl" + suffix), "-D", cluster, "-m", "fast", "-w", "stop"],
                stdout=subprocess.DEVNULL,
            )
            print(
                "Disposable PostgreSQL instance stopped; logs remain under ignored tmp/.",
                flush=True,
            )


if __name__ == "__main__":
    raise SystemExit(main())
