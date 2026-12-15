"""Tests for the staging database guard (backend/app/core/db_guard.py).

These tests never open a database connection. They use fake host names and
fake project references, and the subprocess cases fail inside the guard
before an engine is built.
"""
import os
import subprocess
import sys
from pathlib import Path

import pytest

from app.core.db_guard import (
    DatabaseTargetError,
    describe_database_target,
    parse_database_target,
    validate_database_target,
)

REPO_ROOT = Path(__file__).resolve().parents[2]

STAGING_HOST = "aws-0-ap-southeast-1.pooler.supabase.com"
STAGING_REF = "stgref0123456789ab"
STAGING_URL = (
    f"postgresql://postgres.{STAGING_REF}:fake-password"
    f"@{STAGING_HOST}:5432/postgres"
)

PRODUCTION_REF = "prodref9876543210zy"
PRODUCTION_SAME_HOST_URL = (
    f"postgresql://postgres.{PRODUCTION_REF}:fake-password"
    f"@{STAGING_HOST}:5432/postgres"
)

_GUARD_ENV_KEYS = (
    "DATABASE_URL",
    "ENVIRONMENT",
    "EXPECTED_DATABASE_HOST",
    "EXPECTED_SUPABASE_PROJECT_REF",
    "FORBIDDEN_DATABASE_HOSTS",
    "FORBIDDEN_SUPABASE_PROJECT_REFS",
    "ALLOWED_ORIGINS",
    "SECRET_KEY",
)


def _run(code: str, overrides: dict) -> subprocess.CompletedProcess:
    env = os.environ.copy()
    for key in _GUARD_ENV_KEYS:
        env.pop(key, None)
    env.update(overrides)
    return subprocess.run(
        [sys.executable, "-c", code],
        cwd=str(REPO_ROOT),
        env=env,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        timeout=90,
    )


# --- Accepted targets ---------------------------------------------------------


def test_correct_staging_host_and_reference_accepted():
    target = validate_database_target(
        STAGING_URL,
        "staging",
        expected_host=STAGING_HOST,
        expected_project_ref=STAGING_REF,
    )
    assert target.host == STAGING_HOST
    assert target.project_ref == STAGING_REF
    assert target.is_supabase is True


def test_expected_host_with_port_is_accepted():
    target = validate_database_target(
        STAGING_URL,
        "production",
        expected_host=f"{STAGING_HOST}:5432",
        expected_project_ref=STAGING_REF,
    )
    assert target.host == STAGING_HOST


def test_local_socket_host_is_accepted_when_pinned():
    url = "postgresql+psycopg://postgres@/panchayat_staging?host=/tmp/pgdata"
    target = validate_database_target(
        url,
        "staging",
        expected_host="/tmp/pgdata",
    )
    assert target.host == "/tmp/pgdata"


# --- Rejected targets ---------------------------------------------------------


def test_wrong_host_is_rejected():
    with pytest.raises(DatabaseTargetError) as exc:
        validate_database_target(
            STAGING_URL,
            "staging",
            expected_host="aws-0-us-east-1.pooler.supabase.com",
        )
    assert "does not match EXPECTED_DATABASE_HOST" in str(exc.value)


def test_same_host_wrong_project_reference_is_rejected():
    """Supabase shares one pooler host, so the project reference is pinned too."""
    with pytest.raises(DatabaseTargetError) as exc:
        validate_database_target(
            PRODUCTION_SAME_HOST_URL,
            "staging",
            expected_host=STAGING_HOST,
            expected_project_ref=STAGING_REF,
        )
    assert "EXPECTED_SUPABASE_PROJECT_REF" in str(exc.value)


def test_production_project_reference_is_rejected():
    with pytest.raises(DatabaseTargetError) as exc:
        validate_database_target(
            PRODUCTION_SAME_HOST_URL,
            "staging",
            expected_host=STAGING_HOST,
            forbidden_refs=PRODUCTION_REF,
        )
    assert "forbidden Supabase project reference" in str(exc.value)


def test_production_reference_is_rejected_in_development_too():
    with pytest.raises(DatabaseTargetError):
        validate_database_target(
            PRODUCTION_SAME_HOST_URL,
            "development",
            forbidden_refs=PRODUCTION_REF,
        )


def test_forbidden_host_suffix_is_rejected():
    with pytest.raises(DatabaseTargetError) as exc:
        validate_database_target(
            STAGING_URL,
            "staging",
            expected_host=STAGING_HOST,
            forbidden_hosts=".pooler.supabase.com",
        )
    assert "forbidden host list" in str(exc.value)


@pytest.mark.parametrize("environment", ["staging", "production", "Production"])
def test_missing_expected_host_is_rejected(environment):
    with pytest.raises(DatabaseTargetError) as exc:
        validate_database_target(
            STAGING_URL,
            environment,
            expected_host="",
        )
    assert "EXPECTED_DATABASE_HOST is not set" in str(exc.value)


@pytest.mark.parametrize("environment", ["staging", "production"])
def test_missing_database_url_is_rejected(environment):
    with pytest.raises(DatabaseTargetError) as exc:
        validate_database_target(
            "",
            environment,
            expected_host=STAGING_HOST,
            database_url_set=False,
        )
    assert "DATABASE_URL is not set" in str(exc.value)


def test_unset_database_url_is_rejected_even_with_the_sqlite_default():
    """The application default is SQLite; staging must not fall back to it."""
    with pytest.raises(DatabaseTargetError) as exc:
        validate_database_target(
            "sqlite:///./smart_panchayat.db",
            "production",
            expected_host=STAGING_HOST,
            database_url_set=False,
        )
    assert "DATABASE_URL is not set" in str(exc.value)


def test_unsupported_scheme_is_rejected():
    with pytest.raises(DatabaseTargetError):
        validate_database_target("mysql://user@example.test/db", "staging")


# --- Development stays usable -------------------------------------------------


def test_development_sqlite_still_works_when_configured():
    target = validate_database_target("sqlite:///./local-dev.db", "development")
    assert target.kind == "sqlite"
    assert target.database == "./local-dev.db"


@pytest.mark.parametrize("environment", ["staging", "production", "Staging"])
def test_explicit_sqlite_is_rejected_in_staging_and_production(environment):
    with pytest.raises(DatabaseTargetError) as exc:
        validate_database_target(
            "sqlite:///./test.db",
            environment,
            database_url_set=True,
        )
    assert "SQLite is not allowed" in str(exc.value)


def test_sqlite_is_allowed_in_testing():
    """The test suite itself runs on SQLite with ENVIRONMENT=testing."""
    target = validate_database_target("sqlite:///./test.db", "testing")
    assert target.kind == "sqlite"


def test_sqlite_relative_path_is_parsed_for_development():
    target = validate_database_target("sqlite:///./smart_panchayat.db", "development")
    assert target.kind == "sqlite"
    assert target.database == "./smart_panchayat.db"


# --- Inspection ---------------------------------------------------------------


def test_inspection_reports_host_and_reference_without_password():
    described = describe_database_target(STAGING_URL)
    assert STAGING_HOST in described
    assert STAGING_REF in described
    assert "fake-password" not in described


def test_inspection_does_not_load_sqlalchemy_or_connect():
    code = (
        "import sys\n"
        "from backend.app.core.db_guard import describe_database_target\n"
        "print(describe_database_target(sys.argv[-1]))\n"
        "print('sqlalchemy' in sys.modules)\n"
    )
    proc = subprocess.run(
        [sys.executable, "-c", code, STAGING_URL],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=60,
        stdin=subprocess.DEVNULL,
    )
    assert proc.returncode == 0, proc.stderr
    assert "False" in proc.stdout.splitlines()[-1]
    assert "fake-password" not in proc.stdout


def test_verify_script_check_target_does_not_connect():
    env = os.environ.copy()
    for key in _GUARD_ENV_KEYS:
        env.pop(key, None)
    env.update(
        {
            "DATABASE_URL": STAGING_URL,
            "ENVIRONMENT": "staging",
            "EXPECTED_DATABASE_HOST": STAGING_HOST,
            "EXPECTED_SUPABASE_PROJECT_REF": STAGING_REF,
        }
    )
    result = subprocess.run(
        [sys.executable, "scripts/verify_staging_db.py", "--check-target"],
        cwd=str(REPO_ROOT),
        env=env,
        capture_output=True,
        text=True,
        timeout=90,
        stdin=subprocess.DEVNULL,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert "no database connection was opened" in result.stdout
    assert "fake-password" not in result.stdout


def test_verify_script_rejects_production_reference_without_connecting():
    env = os.environ.copy()
    for key in _GUARD_ENV_KEYS:
        env.pop(key, None)
    env.update(
        {
            "DATABASE_URL": PRODUCTION_SAME_HOST_URL,
            "ENVIRONMENT": "staging",
            "EXPECTED_DATABASE_HOST": STAGING_HOST,
            "FORBIDDEN_SUPABASE_PROJECT_REFS": PRODUCTION_REF,
        }
    )
    result = subprocess.run(
        [sys.executable, "scripts/verify_staging_db.py", "--check-target"],
        cwd=str(REPO_ROOT),
        env=env,
        capture_output=True,
        text=True,
        timeout=90,
        stdin=subprocess.DEVNULL,
    )
    assert result.returncode != 0
    assert "Target rejected" in result.stdout
    assert "fake-password" not in result.stdout + result.stderr


# --- Engine and startup are blocked -------------------------------------------


def test_engine_import_fails_on_wrong_host():
    proc = _run(
        "import backend.app.core.database\nprint('engine built')",
        {
            "DATABASE_URL": STAGING_URL,
            "ENVIRONMENT": "staging",
            "EXPECTED_DATABASE_HOST": "aws-0-us-east-1.pooler.supabase.com",
            "EXPECTED_SUPABASE_PROJECT_REF": STAGING_REF,
        },
    )
    assert proc.returncode != 0
    assert "does not match EXPECTED_DATABASE_HOST" in proc.stderr
    assert "engine built" not in proc.stdout


def test_engine_import_fails_when_production_url_has_no_pin():
    proc = _run(
        "import backend.app.core.database\nprint('engine built')",
        {
            "DATABASE_URL": STAGING_URL,
            "ENVIRONMENT": "production",
            "EXPECTED_DATABASE_HOST": "",
        },
    )
    assert proc.returncode != 0
    assert "EXPECTED_DATABASE_HOST is not set" in proc.stderr


def test_engine_import_fails_without_database_url_in_production():
    proc = _run(
        "import backend.app.core.database\nprint('engine built')",
        {
            "ENVIRONMENT": "production",
            "SECRET_KEY": "d" * 64,
            "ALLOWED_ORIGINS": "https://smart-panchayat-web-staging.onrender.com",
        },
    )
    assert proc.returncode != 0
    assert "DATABASE_URL is not set" in proc.stderr


def test_engine_import_refuses_explicit_sqlite_in_production(tmp_path):
    proc = _run(
        "import backend.app.core.database\nprint('engine built')",
        {
            "DATABASE_URL": f"sqlite:///{tmp_path / 'prod.db'}",
            "ENVIRONMENT": "production",
            "SECRET_KEY": "f" * 64,
            "ALLOWED_ORIGINS": "https://smart-panchayat-web-staging.onrender.com",
        },
    )
    assert proc.returncode != 0
    assert "SQLite is not allowed" in proc.stderr
    assert "engine built" not in proc.stdout


def test_init_db_refuses_explicit_sqlite_in_staging():
    env = os.environ.copy()
    for key in _GUARD_ENV_KEYS:
        env.pop(key, None)
    env.update(
        {
            "DATABASE_URL": "sqlite:///./staging-mistake.db",
            "ENVIRONMENT": "staging",
            "SECRET_KEY": "g" * 64,
            "EXPECTED_DATABASE_HOST": STAGING_HOST,
        }
    )
    result = subprocess.run(
        [sys.executable, "backend/init_db.py"],
        cwd=str(REPO_ROOT),
        env=env,
        capture_output=True,
        text=True,
        timeout=90,
        stdin=subprocess.DEVNULL,
    )
    assert result.returncode != 0
    assert "SQLite is not allowed" in result.stderr


def test_init_db_refuses_mismatched_target_before_migration():
    """Startup must stop before create_all when the target is not the pinned one."""
    env = os.environ.copy()
    for key in _GUARD_ENV_KEYS:
        env.pop(key, None)
    env.update(
        {
            "DATABASE_URL": STAGING_URL,
            "ENVIRONMENT": "production",
            "SECRET_KEY": "e" * 64,
            "ALLOWED_ORIGINS": "https://smart-panchayat-web-staging.onrender.com",
            "EXPECTED_DATABASE_HOST": STAGING_HOST,
            "EXPECTED_SUPABASE_PROJECT_REF": "anotherref0000000000",
        }
    )
    result = subprocess.run(
        [sys.executable, "backend/init_db.py"],
        cwd=str(REPO_ROOT),
        env=env,
        capture_output=True,
        text=True,
        timeout=90,
        stdin=subprocess.DEVNULL,
    )
    assert result.returncode != 0
    assert "EXPECTED_SUPABASE_PROJECT_REF" in result.stderr
    # The guard runs before create_all, so no schema work started.
    assert "create_all" not in result.stdout


def test_password_never_appears_in_error_message():
    with pytest.raises(DatabaseTargetError) as exc:
        validate_database_target(
            STAGING_URL,
            "staging",
            expected_host="wrong.example.test",
        )
    assert "fake-password" not in str(exc.value)


def test_parse_keeps_database_and_reference_only():
    target = parse_database_target(STAGING_URL)
    assert target.database == "postgres"
    assert target.port == 5432
    assert target.project_ref == STAGING_REF
