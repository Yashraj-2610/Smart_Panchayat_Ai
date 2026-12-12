"""
Security, RBAC, Household Ownership, and Seed Endpoint Protection Tests
"""
from app.models.ward import Ward
from app.models.user import User, UserRole
from app.core.security import hash_password
from app.core.config import settings


def test_public_registration_blocks_privileged_roles(client):
    """Public registration must reject Sarpanch, Panchayat Admin, and System Admin roles."""
    for role in ["Sarpanch", "Panchayat Admin", "System Admin"]:
        res = client.post(
            "/api/v1/auth/register",
            json={
                "username": f"attacker_{role.lower().replace(' ', '_')}",
                "email": f"attacker_{role.lower().replace(' ', '_')}@example.com",
                "password": "password123",
                "full_name": "Attacker User",
                "role": role,
            },
        )
        assert res.status_code == 403


def test_sarpanch_and_admin_endpoints_require_auth_and_role(client, auth_headers, sarpanch_headers):
    """Sarpanch, scheme-seed, and DB stats endpoints must enforce authentication and privileged roles."""
    protected_gets = [
        "/api/v1/sarpanch/dashboard/overview",
        "/api/v1/sarpanch/analytics/population",
        "/api/v1/sarpanch/analytics/wards",
        "/api/v1/sarpanch/wards",
        "/api/v1/sarpanch/issues/all",
        "/api/v1/sarpanch/ai/recommendations",
        "/api/v1/sarpanch/reports/summary",
        "/api/v1/auth/audit-logs",
        "/admin/database/stats",
        "/health/database",
    ]
    for path in protected_gets:
        assert client.get(path).status_code == 401, f"Expected 401 for unauth GET {path}"
        assert client.get(path, headers=auth_headers).status_code == 403, f"Expected 403 for citizen GET {path}"
        assert client.get(path, headers=sarpanch_headers).status_code == 200, f"Expected 200 for sarpanch GET {path}"

    assert client.post("/api/v1/sarpanch/ai/analyze").status_code == 401
    assert client.post("/api/v1/sarpanch/ai/analyze", headers=auth_headers).status_code == 403
    assert client.post("/api/v1/sarpanch/ai/analyze", headers=sarpanch_headers).status_code == 200

    assert client.post("/api/v1/schemes/seed").status_code == 401
    assert client.post("/api/v1/schemes/seed", headers=auth_headers).status_code == 403


def test_household_ownership_isolation(client, db_session, auth_headers, sarpanch_headers):
    """Citizens can only view/modify their own household; Sarpanch can view any."""
    ward = Ward(ward_number=1, ward_name="Ward 1 - Central")
    db_session.add(ward)

    other_user = User(
        username="other_resident",
        email="other@example.com",
        hashed_password=hash_password("otherpass123"),
        full_name="Other Resident",
        role=UserRole.FAMILY_HEAD,
        is_active=True,
    )
    db_session.add(other_user)
    db_session.commit()
    db_session.refresh(ward)

    # Unauthenticated household calls must fail
    assert client.get("/api/v1/household/my").status_code == 401
    assert client.post("/api/v1/household/1/issues", json={"category": "Water", "title": "Test issue", "description": "Testing auth guard"}).status_code == 401

    # Citizen 1 registers household
    res_hh = client.post(
        "/api/v1/household/register",
        headers=auth_headers,
        json={
            "head_name": "Test Citizen",
            "head_age": 38,
            "head_gender": "Male",
            "contact_number": "+919876543210",
            "address": "House 10, Ward 1",
            "ward_id": ward.id,
            "household_type": "APL",
        },
    )
    assert res_hh.status_code == 201
    hh_id = res_hh.json()["id"]
    hh_code = res_hh.json()["household_id"]

    # Citizen 1 can access their own household
    assert client.get(f"/api/v1/household/{hh_id}", headers=auth_headers).status_code == 200
    assert client.get(f"/api/v1/household/code/{hh_code}", headers=auth_headers).status_code == 200
    assert client.get("/api/v1/household/my", headers=auth_headers).status_code == 200

    # Login as Citizen 2
    login_other = client.post(
        "/api/v1/auth/login",
        json={"username_or_email": "other_resident", "password": "otherpass123"},
    )
    other_headers = {"Authorization": f"Bearer {login_other.json()['access_token']}"}

    # Citizen 2 is blocked from viewing or modifying Citizen 1's household
    assert client.get(f"/api/v1/household/{hh_id}", headers=other_headers).status_code == 403
    assert client.get(f"/api/v1/household/code/{hh_code}", headers=other_headers).status_code == 403
    assert client.get(f"/api/v1/household/{hh_id}/members", headers=other_headers).status_code == 403
    assert (
        client.post(
            f"/api/v1/household/{hh_id}/members",
            headers=other_headers,
            json={"full_name": "Intruder", "age": 25, "gender": "Male", "relation_to_head": "Other"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/household/{hh_id}/issues",
            headers=other_headers,
            json={"category": "Water", "title": "Unauthorized issue", "description": "Should be rejected by ownership check"},
        ).status_code
        == 403
    )

    # Sarpanch can access Citizen 1's household
    assert client.get(f"/api/v1/household/{hh_id}", headers=sarpanch_headers).status_code == 200


def test_seed_endpoints_require_secret(client):
    """Seed endpoints must always reject missing or wrong X-Seed-Key."""
    orig_key = settings.SEED_API_KEY
    try:
        settings.SEED_API_KEY = ""
        assert client.post("/seed-database").status_code == 403
        assert client.post("/seed-demo-data").status_code == 403

        settings.SEED_API_KEY = "super-secret-seed-key"
        assert client.post("/seed-database").status_code == 403
        assert client.post("/seed-database", headers={"X-Seed-Key": "wrong-key"}).status_code == 403
        assert client.post("/seed-demo-data", headers={"X-Seed-Key": "wrong-key"}).status_code == 403
    finally:
        settings.SEED_API_KEY = orig_key
