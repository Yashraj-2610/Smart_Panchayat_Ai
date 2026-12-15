"""
Deployment readiness, security, privacy, retry logic, DB initialization, and end-to-end portal tests.
"""
import importlib.util
import os
import subprocess
import sys
import types
from pathlib import Path
from unittest.mock import MagicMock

import pytest
import requests
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError

from app.api.schemas import RecommendationResponse
from app.core.config import settings
from app.core.database import _normalize_database_url, get_database_stats
from app.main import (
    _ensure_household_owner_column,
    ensure_reference_data,
    init_default_users,
    validate_production_secret_key,
)
from app.models.family_member import FamilyMember
from app.models.household import Household
from app.models.issue import Issue, IssueCategory
from app.models.recommendation import AIRecommendation, RecommendationStatus
from app.models.scheme import Scheme, SchemeCategory
from app.models.user import User, UserRole
from app.models.ward import Ward
from app.services.household_service import HouseholdService
from app.services.issue_service import IssueService
from app.api.schemas import IssueCreate, IssueCategory as SchemaIssueCategory


REPO_ROOT = Path(__file__).resolve().parents[2]
PYTHON_EXE = sys.executable


def test_health_endpoint_healthy(client):
    """Health endpoint must return HTTP 200 when database is connected."""
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert "healthy" in body["database"]


def test_health_endpoint_returns_503_when_db_unhealthy(client, monkeypatch):
    """Health endpoint must return HTTP 503 when database connectivity fails."""
    monkeypatch.setattr(
        "app.main.check_database_health",
        lambda: {"connected": False, "error": "connection refused"},
    )
    res = client.get("/health")
    assert res.status_code == 503
    body = res.json()
    assert body["status"] == "unhealthy"
    assert body["database"] == "unhealthy"


def test_public_root_endpoint_hides_internal_details(client):
    """Public root endpoint must not expose environment or database configuration flags."""
    res = client.get("/")
    assert res.status_code == 200
    body = res.json()
    assert "environment" not in body
    assert "database_url_configured" not in body
    assert body["status"] == "ok"


def test_database_url_normalization():
    """PostgreSQL URLs and Supabase SSL params should normalize cleanly for Psycopg 3."""
    assert (
        _normalize_database_url("  'postgres://user:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres'  ")
        == "postgresql+psycopg://user:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=require"
    )
    assert (
        _normalize_database_url("postgresql://user:pw@db.xyz.supabase.co:5432/postgres?sslmode=require")
        == "postgresql+psycopg://user:pw@db.xyz.supabase.co:5432/postgres?sslmode=require"
    )
    assert (
        _normalize_database_url("postgresql+psycopg2://user:pw@localhost:5432/smart_panchayat")
        == "postgresql+psycopg://user:pw@localhost:5432/smart_panchayat"
    )


def test_postgres_stats_query_filters_schema(monkeypatch):
    """PostgreSQL table count query must filter to current_schema() and BASE TABLE."""
    captured_sql = []

    class _FakeResult:
        def scalar(self):
            return 8

    class _FakeConn:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def execute(self, stmt):
            captured_sql.append(str(stmt))
            return _FakeResult()

    class _FakeEngine:
        pool = types.SimpleNamespace(size=lambda: 3)

        def connect(self):
            return _FakeConn()

    monkeypatch.setattr("app.core.database.DATABASE_URL", "postgresql+psycopg://user:pw@localhost:5432/db")
    monkeypatch.setattr("app.core.database.engine", _FakeEngine())
    stats = get_database_stats()
    assert stats["table_count"] == 8
    assert "current_schema()" in captured_sql[0]
    assert "BASE TABLE" in captured_sql[0]


def test_production_secret_key_validation():
    """Production mode must reject empty, short, or placeholder SECRET_KEY values."""
    with pytest.raises(RuntimeError):
        validate_production_secret_key("production", "")
    with pytest.raises(RuntimeError):
        validate_production_secret_key("production", "too-short")
    with pytest.raises(RuntimeError):
        validate_production_secret_key("production", "replace-with-random-64-char-hex-secret")
    validate_production_secret_key("production", "a" * 64)
    validate_production_secret_key("development", "dev-key")


def test_ensure_reference_data_and_water_scheme_category(db_session):
    """Reference seeding must be idempotent and map Water & Sanitation schemes to SchemeCategory.WATER."""
    ensure_reference_data(db_session)
    assert db_session.query(Ward).count() == 6
    assert db_session.query(Scheme).count() == 8

    jjm = db_session.query(Scheme).filter(Scheme.scheme_id == "JJM-001").first()
    sbm = db_session.query(Scheme).filter(Scheme.scheme_id == "SBM-G-002").first()
    assert jjm is not None and jjm.category == SchemeCategory.WATER
    assert sbm is not None and sbm.category == SchemeCategory.WATER

    # Re-run must remain idempotent and non-destructive
    ensure_reference_data(db_session)
    assert db_session.query(Ward).count() == 6
    assert db_session.query(Scheme).count() == 8


def test_init_default_users_creates_sarpanch_from_env_secret(db_session, monkeypatch):
    """Sarpanch account must be created from DEFAULT_SARPANCH_PASSWORD without hardcoded passwords."""
    monkeypatch.setenv("DEFAULT_SARPANCH_PASSWORD", "TempSarpanchSecret!2026")
    monkeypatch.delenv("DEFAULT_ADMIN_PASSWORD", raising=False)
    monkeypatch.delenv("DEFAULT_RESIDENT_PASSWORD", raising=False)

    init_default_users(db_session)
    sarpanch = db_session.query(User).filter(User.username == "sarpanch").first()
    assert sarpanch is not None
    assert sarpanch.role == UserRole.SARPANCH


def test_init_db_script_succeeds_and_fails_nonzero_on_error(tmp_path):
    """backend/init_db.py must succeed on fresh SQLite DB and exit nonzero on DB failure."""
    fresh_db = tmp_path / "fresh_init.db"
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{fresh_db.as_posix()}"
    # SQLite is allowed only outside staging and production.
    env["ENVIRONMENT"] = "development"
    env["SECRET_KEY"] = "b" * 64
    env["ALLOWED_ORIGINS"] = "https://smart-panchayat-web.onrender.com"
    env["DEFAULT_SARPANCH_PASSWORD"] = "SarpanchInitPass!2026"

    ok_proc = subprocess.run(
        [PYTHON_EXE, str(REPO_ROOT / "backend" / "init_db.py")],
        cwd=str(REPO_ROOT),
        env=env,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
    )
    assert ok_proc.returncode == 0, ok_proc.stderr
    assert fresh_db.exists()

    # Verify failure exits nonzero (invalid directory / unreachable DB)
    bad_env = env.copy()
    bad_env["DATABASE_URL"] = "sqlite:///Z:/nonexistent_dir_xyz_999/cannot_open.db"
    fail_proc = subprocess.run(
        [PYTHON_EXE, str(REPO_ROOT / "backend" / "init_db.py")],
        cwd=str(REPO_ROOT),
        env=bad_env,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
    )
    assert fail_proc.returncode != 0


def test_owner_column_migration_handles_concurrent_race(tmp_path, monkeypatch):
    """_ensure_household_owner_column must succeed even if another worker adds the column first."""
    race_db = tmp_path / "race.db"
    race_engine = create_engine(f"sqlite:///{race_db.as_posix()}", connect_args={"check_same_thread": False})
    with race_engine.begin() as conn:
        conn.execute(
            __import__("sqlalchemy").text(
                "CREATE TABLE households (id INTEGER PRIMARY KEY, owner_user_id INTEGER)"
            )
        )

    # Simulate stale first inspect missing owner_user_id, followed by fresh inspect seeing it
    real_inspect = __import__("sqlalchemy").inspect
    calls = {"n": 0}

    class _StaleInspector:
        def __init__(self, inner):
            self._inner = inner

        def get_table_names(self):
            return self._inner.get_table_names()

        def get_columns(self, table_name):
            calls["n"] += 1
            cols = self._inner.get_columns(table_name)
            if calls["n"] == 1:
                return [c for c in cols if c["name"] != "owner_user_id"]
            return cols

    monkeypatch.setattr("app.main.engine", race_engine)
    monkeypatch.setattr("app.main.inspect", lambda eng: _StaleInspector(real_inspect(eng)))
    _ensure_household_owner_column()
    race_engine.dispose()


def test_seed_endpoints_error_hides_raw_db_details(client, monkeypatch):
    """Seed endpoints must return HTTP 500 without leaking raw exception details."""
    orig_key = settings.SEED_API_KEY
    orig_env = settings.ENVIRONMENT
    try:
        settings.SEED_API_KEY = "test-seed-secret-key"
        settings.ENVIRONMENT = "testing"

        def _boom():
            raise RuntimeError("SENSITIVE_DB_PASSWORD_OR_INTERNAL_HOST_LEAK")

        monkeypatch.setattr("app.main.ensure_reference_data", _boom)
        res = client.post("/seed-database", headers={"X-Seed-Key": "test-seed-secret-key"})
        assert res.status_code == 500
        assert "SENSITIVE_DB_PASSWORD_OR_INTERNAL_HOST_LEAK" not in res.text
    finally:
        settings.SEED_API_KEY = orig_key
        settings.ENVIRONMENT = orig_env


def test_seed_demo_data_disabled_in_production_and_non_destructive(client, tmp_path, monkeypatch):
    """/seed-demo-data must be blocked in production and never erase live household records."""
    from sqlalchemy.orm import sessionmaker
    from app.core.database import Base

    orig_key = settings.SEED_API_KEY
    orig_env = settings.ENVIRONMENT
    isolated_engine = create_engine(
        f"sqlite:///{(tmp_path / 'seed_guard.db').as_posix()}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=isolated_engine)
    IsolatedSession = sessionmaker(autocommit=False, autoflush=False, bind=isolated_engine)

    try:
        settings.SEED_API_KEY = "test-seed-secret-key"
        settings.ENVIRONMENT = "production"
        res = client.post("/seed-demo-data", headers={"X-Seed-Key": "test-seed-secret-key"})
        assert res.status_code == 403

        # Seed a live operational household record in the isolated DB
        with IsolatedSession() as s:
            ensure_reference_data(s)
            s.add(
                Household(
                    household_id="HH-W1-LIVE01",
                    head_name="Live Citizen",
                    head_age=40,
                    head_gender="Male",
                    contact_number="+919876543210",
                    address="House 1, Ward 1",
                    ward_id=1,
                )
            )
            s.commit()

        sys.path.insert(0, str(REPO_ROOT / "backend"))
        import seed_demo_data as sdd

        monkeypatch.setattr(sdd, "engine", isolated_engine)
        monkeypatch.setattr(sdd, "SessionLocal", IsolatedSession)
        settings.ENVIRONMENT = "testing"

        demo_res = client.post("/seed-demo-data", headers={"X-Seed-Key": "test-seed-secret-key"})
        assert demo_res.status_code == 200
        assert "Skipped" in demo_res.json()["message"]

        with IsolatedSession() as s:
            assert s.query(Household).filter(Household.head_name == "Live Citizen").count() == 1
    finally:
        isolated_engine.dispose()
        settings.SEED_API_KEY = orig_key
        settings.ENVIRONMENT = orig_env


def test_privacy_no_plaintext_aadhaar_or_phone_in_responses(client, db_session, auth_headers):
    """Aadhaar must never be stored in plaintext and phone numbers must not leak in API responses."""
    ensure_reference_data(db_session)
    me_res = client.get("/api/v1/auth/me", headers=auth_headers)
    assert me_res.status_code == 200
    assert "phone_number" not in me_res.json()

    hh_res = client.post(
        "/api/v1/household/register",
        headers=auth_headers,
        json={
            "head_name": "Privacy Check Head",
            "head_age": 45,
            "head_gender": "Female",
            "contact_number": "+919998887776",
            "address": "House 22, Ward 2",
            "ward_id": 2,
            "household_type": "BPL",
        },
    )
    assert hh_res.status_code == 201
    assert "contact_number" not in hh_res.json()

    hh_id = hh_res.json()["id"]
    mem_res = client.post(
        f"/api/v1/household/{hh_id}/members",
        headers=auth_headers,
        json={
            "full_name": "Member One",
            "age": 20,
            "gender": "Male",
            "relation_to_head": "Son",
            "aadhar_number": "123456789012",
        },
    )
    assert mem_res.status_code == 201
    assert "aadhar_number" not in mem_res.json()
    stored_member = db_session.query(FamilyMember).filter(FamilyMember.id == mem_res.json()["id"]).first()
    assert stored_member.aadhar_number is None


def test_transaction_rollback_on_service_errors(tmp_path, monkeypatch):
    """Household, family-member, and issue services must roll back on commit errors."""
    from sqlalchemy.orm import sessionmaker
    from app.core.database import Base

    rb_engine = create_engine(
        f"sqlite:///{(tmp_path / 'rollback.db').as_posix()}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=rb_engine)
    RbSession = sessionmaker(autocommit=False, autoflush=False, bind=rb_engine)

    try:
        with RbSession() as session:
            ensure_reference_data(session)
            hh = Household(
                household_id="HH-W1-ROLLBACK",
                head_name="Rollback Head",
                head_age=40,
                head_gender="Male",
                contact_number="+919876543210",
                address="Ward 1",
                ward_id=1,
            )
            session.add(hh)
            session.commit()
            session.refresh(hh)

            rollback_calls = {"count": 0}
            orig_rollback = session.rollback

            def _spy_rollback():
                rollback_calls["count"] += 1
                return orig_rollback()

            monkeypatch.setattr(session, "rollback", _spy_rollback)
            monkeypatch.setattr(
                session,
                "commit",
                lambda: (_ for _ in ()).throw(OperationalError("stmt", {}, Exception("fail"))),
            )

            from app.api.schemas import FamilyMemberCreate, Gender as SchemaGender, HouseholdCreate

            with pytest.raises(Exception):
                HouseholdService.create_household(
                    session,
                    HouseholdCreate(
                        head_name="Rollback Create Head",
                        head_age=41,
                        head_gender="Male",
                        contact_number="+919876543210",
                        address="Ward 1",
                        ward_id=1,
                    ),
                )
            with pytest.raises(Exception):
                HouseholdService.add_family_member(
                    session,
                    hh.id,
                    FamilyMemberCreate(
                        full_name="Test Member",
                        age=25,
                        gender=SchemaGender.MALE,
                        relation_to_head="Son",
                    ),
                )
            with pytest.raises(Exception):
                IssueService.create_issue(
                    session,
                    household_id=hh.id,
                    issue_in=IssueCreate(
                        category=SchemaIssueCategory.WATER,
                        title="Rollback issue",
                        description="Should trigger rollback on commit failure",
                        affected_count=1,
                    ),
                )
            assert rollback_calls["count"] == 3
    finally:
        rb_engine.dispose()


def test_recommendation_response_schema_accepts_string_scheme_ids():
    """RecommendationResponse must accept string scheme IDs like 'JJM-001'."""
    rec = AIRecommendation(
        id=1,
        recommendation_id="REC-ABC123",
        issue_id=1,
        priority_score=90.0,
        recommendation_text="Repair pipeline",
        evidence={"ward_id": 1},
        affected_wards=[1],
        affected_households=10,
        suggested_schemes=["JJM-001", "SBM-G-002"],
        estimated_cost=50000.0,
        estimated_timeline="2 weeks",
        status=RecommendationStatus.GENERATED,
        created_at=__import__("datetime").datetime.utcnow(),
    )
    validated = RecommendationResponse.model_validate(rec)
    assert validated.suggested_schemes == ["JJM-001", "SBM-G-002"]


def test_frontend_retries_and_logout_cleanup(monkeypatch):
    """Frontend fetch_api/post_api must retry connection/timeout/503 errors, never 401, and logout must clear session."""
    # Load frontend/utils.py with a lightweight fake streamlit module
    fake_st = types.ModuleType("streamlit")
    fake_st.secrets = {}
    fake_st.session_state = {
        "auth_token": "tok",
        "current_user": {"username": "u"},
        "user_role": "Family Head",
        "household_id": 5,
        "household_code": "HH-W1-1001",
        "agent_analysis": {"ok": True},
    }
    fake_st.errors = []
    fake_st.error = lambda msg: fake_st.errors.append(msg)
    fake_st.warning = lambda msg: None
    fake_st.info = lambda msg: None
    fake_st.success = lambda msg: None
    fake_st.rerun = lambda: None
    fake_st.cache_data = lambda **kwargs: (lambda fn: fn)

    monkeypatch.setitem(sys.modules, "streamlit", fake_st)
    spec = importlib.util.spec_from_file_location("frontend_utils_test", REPO_ROOT / "frontend" / "utils.py")
    fe_utils = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(fe_utils)

    sleep_calls = []
    monkeypatch.setattr(fe_utils.time, "sleep", lambda s: sleep_calls.append(s))

    # 1. Transient ConnectionError -> Timeout -> 503 -> 200 succeeds on 4th attempt
    attempts = {"n": 0}

    def _flaky_request(method, url, **kwargs):
        attempts["n"] += 1
        if attempts["n"] == 1:
            raise requests.exceptions.ConnectionError("cold start")
        if attempts["n"] == 2:
            raise requests.exceptions.Timeout("waking up")
        resp = MagicMock()
        if attempts["n"] == 3:
            resp.status_code = 503
            return resp
        resp.status_code = 200
        resp.json.return_value = {"ok": True}
        return resp

    monkeypatch.setattr(fe_utils.requests, "request", _flaky_request)
    res = fe_utils.fetch_api("https://example.onrender.com/api/v1", "schemes/")
    assert res == {"ok": True}
    assert attempts["n"] == 4
    assert sleep_calls == [2, 4, 8]

    # 2. 401 Unauthorized must NOT retry
    auth_attempts = {"n": 0}
    sleep_calls.clear()

    def _unauth_request(method, url, **kwargs):
        auth_attempts["n"] += 1
        resp = MagicMock()
        resp.status_code = 401
        resp.raise_for_status.side_effect = requests.exceptions.HTTPError(response=resp)
        return resp

    monkeypatch.setattr(fe_utils.requests, "request", _unauth_request)
    res_unauth = fe_utils.post_api("https://example.onrender.com/api/v1", "auth/login", {})
    assert res_unauth is None
    assert auth_attempts["n"] == 1
    assert sleep_calls == []

    # 3. logout_user clears all session keys
    fe_utils.logout_user()
    for key in ("auth_token", "current_user", "user_role", "household_id", "household_code", "agent_analysis"):
        assert key not in fake_st.session_state


def test_citizen_and_sarpanch_end_to_end_flow(client, db_session, auth_headers, sarpanch_headers):
    """Full flow: seed baseline wards/schemes, register household, add member, report issue, run AI analysis."""
    ensure_reference_data(db_session)

    hh_res = client.post(
        "/api/v1/household/register",
        headers=auth_headers,
        json={
            "head_name": "Ramesh Patil",
            "head_age": 42,
            "head_gender": "Male",
            "head_occupation": "Farmer",
            "contact_number": "+919876543210",
            "address": "House 12, Near Temple, Ward 1",
            "ward_id": 1,
            "household_type": "BPL",
            "annual_income": 45000,
            "ration_card_number": "RC-MH-111222",
        },
    )
    assert hh_res.status_code == 201
    hh_id = hh_res.json()["id"]

    mem_res = client.post(
        f"/api/v1/household/{hh_id}/members",
        headers=auth_headers,
        json={
            "full_name": "Sunita Patil",
            "age": 38,
            "gender": "Female",
            "relation_to_head": "Spouse",
            "education_level": "Secondary",
            "occupation": "Homemaker",
            "is_employed": False,
            "is_student": False,
            "has_health_issues": False,
        },
    )
    assert mem_res.status_code == 201

    issue_res = client.post(
        f"/api/v1/household/{hh_id}/issues",
        headers=auth_headers,
        json={
            "category": "Water",
            "title": "Broken drinking water pipeline",
            "description": "Main drinking water pipeline is leaking near Ward 1 chowk for 3 days.",
            "affected_count": 15,
            "language": "en",
        },
    )
    assert issue_res.status_code == 201

    ai_res = client.post("/api/v1/sarpanch/ai/analyze", headers=sarpanch_headers)
    assert ai_res.status_code == 200
    assert ai_res.json()["analysis_metadata"]["successful_agents"] >= 5

    rec_gen = client.post("/api/v1/sarpanch/ai/recommendations/generate", headers=sarpanch_headers)
    assert rec_gen.status_code == 200
    assert rec_gen.json()["recommendations_created"] >= 1

    recs = client.get("/api/v1/sarpanch/ai/recommendations", headers=sarpanch_headers)
    assert recs.status_code == 200
    assert recs.json()["total_recommendations"] >= 1

    scheme_search = client.get("/api/v1/schemes/search?query=drinking+water+pipeline")
    assert scheme_search.status_code == 200
    assert len(scheme_search.json()["matched_schemes"]) >= 1


def test_shared_login_resident_signup_helper_and_portal_wiring(monkeypatch):
    """Sidebar registration validates inputs, forces Family Head role, and updates session state."""
    fake_st = types.ModuleType("streamlit")
    fake_st.secrets = {}
    fake_st.session_state = {}
    fake_st.errors = []
    fake_st.successes = []
    fake_st.error = lambda msg: fake_st.errors.append(msg)
    fake_st.warning = lambda msg: None
    fake_st.info = lambda msg: None
    fake_st.success = lambda msg: fake_st.successes.append(msg)
    fake_st.caption = lambda msg: None
    fake_st.markdown = lambda *args, **kwargs: None
    fake_st.rerun = lambda: None
    fake_st.cache_data = lambda **kwargs: (lambda fn: fn)

    class _NoopCtx:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    fake_st.spinner = lambda msg: _NoopCtx()

    monkeypatch.setitem(sys.modules, "streamlit", fake_st)
    utils_spec = importlib.util.spec_from_file_location("utils", REPO_ROOT / "frontend" / "utils.py")
    fe_utils = importlib.util.module_from_spec(utils_spec)
    monkeypatch.setitem(sys.modules, "utils", fe_utils)
    utils_spec.loader.exec_module(fe_utils)

    login_spec = importlib.util.spec_from_file_location("shared_login_test", REPO_ROOT / "frontend" / "shared_login.py")
    shared_login = importlib.util.module_from_spec(login_spec)
    login_spec.loader.exec_module(shared_login)

    called_payloads = []

    def _fake_post_api(base_url, endpoint, payload):
        called_payloads.append((endpoint, payload))
        return {
            "access_token": "jwt-resident-token",
            "token_type": "bearer",
            "user": {
                "id": 10,
                "username": payload["username"],
                "email": payload["email"],
                "full_name": payload["full_name"],
                "role": "Family Head",
            },
        }

    monkeypatch.setattr(shared_login, "post_api", _fake_post_api)

    # 1. Invalid inputs fail client-side without calling API
    assert shared_login.register_resident_account("", "ab", "bademail", "123", "456") is False
    assert shared_login.register_resident_account("Asha", "asha_p", "asha@example.com", "pass123", "different") is False
    assert len(called_payloads) == 0
    assert len(fake_st.errors) == 2

    # 2. Valid signup calls auth/register strictly with role='Family Head'
    ok = shared_login.register_resident_account(
        full_name="Asha Patil",
        username="Asha_P",
        email="Asha@Example.com",
        password="securepass12",
        confirm_password="securepass12",
        preferred_language="mr",
    )
    assert ok is True
    assert len(called_payloads) == 1
    endpoint, sent = called_payloads[0]
    assert endpoint == "auth/register"
    assert sent["role"] == "Family Head"
    assert sent["username"] == "asha_p"
    assert sent["email"] == "asha@example.com"
    assert fake_st.session_state["auth_token"] == "jwt-resident-token"
    assert fake_st.session_state["user_role"] == "Family Head"

    # 3. Verify Family Portal enables sidebar signup while Sarpanch Dashboard keeps it disabled
    family_src = (REPO_ROOT / "frontend" / "family_portal.py").read_text(encoding="utf-8")
    sarpanch_src = (REPO_ROOT / "frontend" / "sarpanch_dashboard.py").read_text(encoding="utf-8")
    assert "show_login_interface(allow_signup=True" in family_src
    assert "allow_signup=True" not in sarpanch_src
