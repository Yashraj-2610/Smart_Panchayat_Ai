"""Tests for production hardening: CORS validation, role hierarchy, PostgreSQL-safe behaviour."""
import os
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.api.endpoints.sarpanch import set_user_active
from app.api.schemas import UserActiveUpdate
from app.core.config import validate_allowed_origins
from app.core.database import Base
from app.core.security import hash_password
from app.models.household import Household, HouseholdType
from app.models.issue import Issue, IssueCategory, IssuePriority, IssueStatus
from app.models.issue_update import IssueUpdate
from app.models.user import User, UserRole
from app.models.ward import Ward


def _make_user(db, username: str, role: UserRole, password: str = "hardening-pass-123") -> User:
    user = User(
        username=username,
        email=f"{username}@test.gov.in",
        hashed_password=hash_password(password),
        full_name=username.replace("_", " ").title(),
        role=role,
        preferred_language="en",
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _login(client, username: str, password: str = "hardening-pass-123") -> dict:
    response = client.post(
        "/api/v1/auth/login",
        json={"username_or_email": username, "password": password},
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _ward(db, number: int = 21) -> Ward:
    ward = Ward(ward_number=number, ward_name=f"Ward {number} - Hardening")
    db.add(ward)
    db.commit()
    db.refresh(ward)
    return ward


def _household(client, headers, ward_id: int, contact: str = "+919876543210") -> dict:
    response = client.post(
        "/api/v1/household/register",
        json={
            "head_name": "Hardening Head",
            "head_age": 40,
            "head_gender": "Male",
            "contact_number": contact,
            "address": "House 1, Hardening Ward",
            "ward_id": ward_id,
            "household_type": "APL",
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _issue(client, headers, household_id: int) -> dict:
    response = client.post(
        f"/api/v1/household/{household_id}/issues",
        json={
            "category": "Water",
            "title": "Hardening test grievance",
            "description": "A real description long enough for validation to accept it.",
            "affected_count": 4,
            "language": "en",
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture
def fk_session(tmp_path):
    """SQLite session with foreign-key enforcement, like PostgreSQL."""
    engine = create_engine(
        f"sqlite:///{tmp_path / 'fk.db'}",
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(engine, "connect")
    def _enable_foreign_keys(dbapi_connection, _record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


# --- CORS / production configuration -----------------------------------------


@pytest.mark.parametrize(
    "raw",
    ["", "*", "http://localhost:3000", "https://example.com/path", "https://example.com, *"],
)
def test_production_rejects_invalid_origins(raw):
    with pytest.raises(RuntimeError):
        validate_allowed_origins(raw, "production")


def test_production_accepts_exact_https_origin():
    assert validate_allowed_origins(
        "https://smart-panchayat-web.onrender.com/", "production"
    ) == ["https://smart-panchayat-web.onrender.com"]


def test_development_keeps_local_origins():
    assert validate_allowed_origins("*", "development") == ["*"]


def test_init_db_rejects_wildcard_origin_in_production(tmp_path):
    """The startup path must fail loudly when production CORS is a wildcard."""
    repo_root = Path(__file__).resolve().parents[2]
    env = os.environ.copy()
    # A pinned PostgreSQL URL passes the database guard, so the run reaches the
    # CORS check. No connection is made: the CORS check raises first.
    env.update(
        {
            "DATABASE_URL": "postgresql://postgres@db.example.test:5432/postgres",
            "ENVIRONMENT": "production",
            "SECRET_KEY": "c" * 64,
            "ALLOWED_ORIGINS": "*",
            "EXPECTED_DATABASE_HOST": "db.example.test",
        }
    )

    proc = subprocess.run(
        [sys.executable, str(repo_root / "backend" / "init_db.py")],
        cwd=str(repo_root),
        env=env,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
    )

    assert proc.returncode != 0
    assert "ALLOWED_ORIGINS" in proc.stderr


# --- Role hierarchy -----------------------------------------------------------


def test_sarpanch_cannot_deactivate_system_admin(client, db_session, sarpanch_headers):
    admin = _make_user(db_session, "sysadmin_target", UserRole.SYSTEM_ADMIN)

    response = client.patch(
        f"/api/v1/sarpanch/users/{admin.id}/active",
        json={"is_active": False},
        headers=sarpanch_headers,
    )

    assert response.status_code == 403
    db_session.refresh(admin)
    assert admin.is_active is True


def test_system_admin_can_deactivate_sarpanch(client, db_session, test_sarpanch):
    _make_user(db_session, "sysadmin_actor", UserRole.SYSTEM_ADMIN)
    headers = _login(client, "sysadmin_actor")

    response = client.patch(
        f"/api/v1/sarpanch/users/{test_sarpanch.id}/active",
        json={"is_active": False},
        headers=headers,
    )

    assert response.status_code == 200, response.text
    assert response.json()["is_active"] is False


def test_last_active_system_admin_cannot_be_disabled(db_session):
    actor = _make_user(db_session, "sysadmin_stale", UserRole.SYSTEM_ADMIN)
    target = _make_user(db_session, "sysadmin_last", UserRole.SYSTEM_ADMIN)
    actor.is_active = False
    db_session.commit()

    with pytest.raises(HTTPException) as exc:
        set_user_active(
            user_id=target.id,
            payload=UserActiveUpdate(is_active=False),
            current_user=actor,
            db=db_session,
        )

    assert exc.value.status_code == 400
    db_session.refresh(target)
    assert target.is_active is True


# --- Input validation ---------------------------------------------------------


def test_profile_phone_length_is_validated(client, db_session, auth_headers, test_user):
    too_long = client.patch(
        "/api/v1/auth/me",
        json={"phone_number": "+123456789012345"},
        headers=auth_headers,
    )
    assert too_long.status_code == 422

    accepted = client.patch(
        "/api/v1/auth/me",
        json={"phone_number": "+91 98765 43210"},
        headers=auth_headers,
    )
    assert accepted.status_code == 200, accepted.text
    db_session.refresh(test_user)
    assert test_user.phone_number == "+919876543210"


def test_household_contact_number_length_is_validated(client, db_session, auth_headers):
    ward = _ward(db_session)
    response = client.post(
        "/api/v1/household/register",
        json={
            "head_name": "Too Long Phone",
            "head_age": 40,
            "head_gender": "Male",
            "contact_number": "+123456789012345",
            "address": "House 2, Hardening Ward",
            "ward_id": ward.id,
            "household_type": "APL",
        },
        headers=auth_headers,
    )
    assert response.status_code == 422


def test_invalid_household_type_filter_returns_400(client, sarpanch_headers):
    response = client.get(
        "/api/v1/sarpanch/households?household_type=NOT_A_TYPE",
        headers=sarpanch_headers,
    )
    assert response.status_code == 400


def test_global_search_escapes_wildcards(client, db_session, sarpanch_headers):
    ward = _ward(db_session)
    db_session.add_all([
        Household(
            household_id="HH-PCT-1",
            head_name="100% Nagar",
            ward_id=ward.id,
            household_type=HouseholdType.APL,
        ),
        Household(
            household_id="HH-PCT-2",
            head_name="Plain Nagar",
            ward_id=ward.id,
            household_type=HouseholdType.APL,
        ),
    ])
    db_session.commit()

    literal = client.get(
        "/api/v1/sarpanch/search", params={"q": "100%"}, headers=sarpanch_headers
    )
    assert literal.status_code == 200
    assert [row["head_name"] for row in literal.json()["households"]] == ["100% Nagar"]

    wildcard = client.get(
        "/api/v1/sarpanch/search", params={"q": "1%N"}, headers=sarpanch_headers
    )
    assert wildcard.status_code == 200
    assert wildcard.json()["households"] == []


# --- Grievance timeline -------------------------------------------------------


def test_assignment_and_reopen_are_tracked(client, db_session, auth_headers, sarpanch_headers):
    ward = _ward(db_session)
    household = _household(client, auth_headers, ward.id)
    issue = _issue(client, auth_headers, household["id"])

    assigned = client.patch(
        f"/api/v1/sarpanch/issues/{issue['id']}",
        json={"assigned_to": "Water Supervisor"},
        headers=sarpanch_headers,
    )
    assert assigned.status_code == 200, assigned.text

    detail = client.get(
        f"/api/v1/sarpanch/issues/{issue['id']}", headers=sarpanch_headers
    ).json()
    assert detail["timeline"][-1]["note"] == "Assigned to Water Supervisor"

    resolved = client.patch(
        f"/api/v1/sarpanch/issues/{issue['id']}",
        json={"status": "Resolved", "note": "Pipeline repaired"},
        headers=sarpanch_headers,
    )
    assert resolved.status_code == 200
    assert resolved.json()["resolution_notes"] == "Pipeline repaired"

    reopened = client.patch(
        f"/api/v1/sarpanch/issues/{issue['id']}",
        json={"status": "Under Review", "note": "Citizen reopened the grievance"},
        headers=sarpanch_headers,
    )
    assert reopened.status_code == 200
    assert reopened.json()["resolution_notes"] is None
    assert reopened.json()["resolved_at"] is None

    resident_view = client.get("/api/v1/household/my/issues", headers=auth_headers).json()
    tracked = next(row for row in resident_view if row["id"] == issue["id"])
    notes = [entry["note"] for entry in tracked["timeline"]]
    assert "Assigned to Water Supervisor" in notes


# --- PostgreSQL foreign-key behaviour ----------------------------------------


def test_issue_updates_cascade_when_issue_is_deleted(fk_session):
    ward = _ward(fk_session, number=31)
    household = Household(
        household_id="HH-FK-1",
        head_name="FK Head",
        ward_id=ward.id,
        household_type=HouseholdType.APL,
    )
    fk_session.add(household)
    fk_session.commit()

    issue = Issue(
        issue_id="WAT-FK01",
        household_id=household.id,
        category=IssueCategory.WATER,
        title="FK cascade test",
        description="Deleting this issue must remove its timeline rows.",
        priority=IssuePriority.MEDIUM,
        status=IssueStatus.SUBMITTED,
    )
    fk_session.add(issue)
    fk_session.commit()
    fk_session.add(IssueUpdate(issue_id=issue.id, to_status="Submitted", note="created"))
    fk_session.commit()

    fk_session.delete(issue)
    fk_session.commit()

    assert fk_session.query(IssueUpdate).count() == 0


def test_reset_demo_data_respects_foreign_keys(fk_session):
    from seed_demo_data import reset_demo_data

    ward = _ward(fk_session, number=32)
    household = Household(
        household_id="HH-FK-2",
        head_name="Reset Head",
        ward_id=ward.id,
        household_type=HouseholdType.APL,
    )
    fk_session.add(household)
    fk_session.commit()

    issue = Issue(
        issue_id="WAT-FK02",
        household_id=household.id,
        category=IssueCategory.WATER,
        title="Reset order test",
        description="The demo reset must delete timeline rows before issues.",
        priority=IssuePriority.MEDIUM,
        status=IssueStatus.SUBMITTED,
    )
    fk_session.add(issue)
    fk_session.commit()
    fk_session.add(IssueUpdate(issue_id=issue.id, to_status="Submitted", note="created"))
    fk_session.commit()

    reset_demo_data(fk_session)

    assert fk_session.query(IssueUpdate).count() == 0
    assert fk_session.query(Issue).count() == 0
    assert fk_session.query(Household).count() == 0
