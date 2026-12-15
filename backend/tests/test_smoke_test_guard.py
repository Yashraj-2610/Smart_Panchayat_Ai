"""Tests for the target guard in scripts/staging_smoke_test.py.

The smoke test creates records, so an unsafe target must be refused before a
requests session exists. These tests monkeypatch the session class to prove
that no request is created.
"""
import importlib.util
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "staging_smoke_test.py"

spec = importlib.util.spec_from_file_location("staging_smoke_test", SCRIPT)
smoke = importlib.util.module_from_spec(spec)
spec.loader.exec_module(smoke)

PRODUCTION_URL = "https://panchayat-backend-adyy.onrender.com/api/v1"
STAGING_URL = "https://panchayat-backend-staging.onrender.com/api/v1"
PRODUCTION_REF = "prodref9876543210zy"


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch):
    monkeypatch.delenv("FORBIDDEN_DATABASE_HOSTS", raising=False)
    monkeypatch.delenv("FORBIDDEN_SUPABASE_PROJECT_REFS", raising=False)
    monkeypatch.delenv("ENVIRONMENT", raising=False)


class _ForbiddenSession:
    def __init__(self, *args, **kwargs):
        raise AssertionError("a requests session was created before target validation")


@pytest.fixture
def no_network(monkeypatch):
    monkeypatch.setattr(smoke.requests, "Session", _ForbiddenSession)


# --- Target validation --------------------------------------------------------


def test_production_backend_url_is_rejected():
    with pytest.raises(smoke.SmokeTargetError) as exc:
        smoke.validate_smoke_target(PRODUCTION_URL)
    assert "production backend" in str(exc.value)


def test_production_backend_url_with_path_is_rejected():
    with pytest.raises(smoke.SmokeTargetError):
        smoke.validate_smoke_target("https://panchayat-backend-adyy.onrender.com/")


def test_uppercase_production_host_is_rejected():
    with pytest.raises(smoke.SmokeTargetError):
        smoke.validate_smoke_target("https://PANCHAYAT-BACKEND-ADYY.ONRENDER.COM/api/v1")


def test_forbidden_supabase_reference_is_rejected(monkeypatch):
    monkeypatch.setenv("FORBIDDEN_SUPABASE_PROJECT_REFS", PRODUCTION_REF)
    with pytest.raises(smoke.SmokeTargetError) as exc:
        smoke.validate_smoke_target(f"https://{PRODUCTION_REF}.supabase.co/functions/v1")
    assert "forbidden Supabase project reference" in str(exc.value)


def test_forbidden_host_is_rejected(monkeypatch):
    monkeypatch.setenv("FORBIDDEN_DATABASE_HOSTS", "db.internal.example")
    with pytest.raises(smoke.SmokeTargetError):
        smoke.validate_smoke_target("https://db.internal.example/api/v1")


def test_environment_production_is_rejected():
    with pytest.raises(smoke.SmokeTargetError) as exc:
        smoke.validate_smoke_target(STAGING_URL, "production")
    assert "ENVIRONMENT=production" in str(exc.value)


def test_staging_url_is_accepted():
    assert smoke.validate_smoke_target(STAGING_URL) == STAGING_URL


def test_trailing_slash_is_normalised():
    assert smoke.validate_smoke_target(STAGING_URL + "/") == STAGING_URL


def test_localhost_is_accepted_over_http():
    assert smoke.validate_smoke_target("http://127.0.0.1:8010/api/v1") == "http://127.0.0.1:8010/api/v1"


def test_plain_http_remote_target_is_rejected():
    with pytest.raises(smoke.SmokeTargetError) as exc:
        smoke.validate_smoke_target("http://panchayat-backend-staging.onrender.com/api/v1")
    assert "https" in str(exc.value)


def test_url_without_api_v1_is_rejected():
    with pytest.raises(smoke.SmokeTargetError) as exc:
        smoke.validate_smoke_target("https://panchayat-backend-staging.onrender.com")
    assert "/api/v1" in str(exc.value)


# --- main() refuses before any request ---------------------------------------


def test_main_rejects_production_url_before_any_request(no_network, capsys):
    code = smoke.main(["--base-url", PRODUCTION_URL, "--confirm-staging", "--sarpanch-password", "x"])
    assert code == 1
    assert "Target rejected" in capsys.readouterr().out


def test_main_requires_confirmation_before_any_request(no_network, capsys):
    code = smoke.main(["--base-url", STAGING_URL, "--sarpanch-password", "x"])
    assert code == 2
    assert "--confirm-staging" in capsys.readouterr().out


def test_main_rejects_production_environment_before_any_request(no_network, monkeypatch, capsys):
    monkeypatch.setenv("ENVIRONMENT", "production")
    code = smoke.main(["--base-url", STAGING_URL, "--confirm-staging", "--sarpanch-password", "x"])
    assert code == 1
    assert "ENVIRONMENT=production" in capsys.readouterr().out


def test_main_rejects_forbidden_reference_before_any_request(no_network, monkeypatch, capsys):
    monkeypatch.setenv("FORBIDDEN_SUPABASE_PROJECT_REFS", PRODUCTION_REF)
    code = smoke.main(
        [
            "--base-url",
            f"https://{PRODUCTION_REF}.supabase.co/api/v1",
            "--confirm-staging",
            "--sarpanch-password",
            "x",
        ]
    )
    assert code == 1
    assert "forbidden Supabase project reference" in capsys.readouterr().out
