"""Tests for the grievance lifecycle, resident tracking and administrative read models."""
from app.models.ward import Ward


def _create_ward(db_session, number: int = 1) -> Ward:
    ward = Ward(ward_number=number, ward_name=f"Ward {number} - Test")
    db_session.add(ward)
    db_session.commit()
    db_session.refresh(ward)
    return ward


def _register_household(client, auth_headers, ward_id: int) -> dict:
    response = client.post(
        "/api/v1/household/register",
        json={
            "head_name": "Test Householder",
            "head_age": 42,
            "head_gender": "Male",
            "contact_number": "+919876543210",
            "address": "House 1, Test Ward",
            "ward_id": ward_id,
            "household_type": "APL",
        },
        headers=auth_headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _submit_issue(client, auth_headers, household_id: int) -> dict:
    response = client.post(
        f"/api/v1/household/{household_id}/issues",
        json={
            "category": "Water",
            "title": "Broken pipeline near school",
            "description": "The pipeline has leaked for three days and twelve families have no water.",
            "affected_count": 12,
            "language": "en",
        },
        headers=auth_headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_resident_ward_reference_data(client, db_session, auth_headers):
    ward = _create_ward(db_session)
    response = client.get("/api/v1/household/wards", headers=auth_headers)
    assert response.status_code == 200
    body = response.json()
    assert any(item["id"] == ward.id and item["ward_number"] == 1 for item in body)


def test_grievance_lifecycle_timeline_and_rbac(client, db_session, auth_headers, sarpanch_headers):
    ward = _create_ward(db_session)
    household = _register_household(client, auth_headers, ward.id)
    issue = _submit_issue(client, auth_headers, household["id"])

    mine = client.get("/api/v1/household/my/issues", headers=auth_headers)
    assert mine.status_code == 200
    tracked = next(item for item in mine.json() if item["id"] == issue["id"])
    assert tracked["status"] == "Submitted"
    assert tracked["timeline"][0]["to_status"] == "Submitted"

    # Residents cannot use the administrative update endpoint.
    denied = client.patch(
        f"/api/v1/sarpanch/issues/{issue['id']}",
        json={"status": "Resolved", "note": "Handled"},
        headers=auth_headers,
    )
    assert denied.status_code == 403

    # Resolving without a note is rejected.
    missing_note = client.patch(
        f"/api/v1/sarpanch/issues/{issue['id']}",
        json={"status": "Resolved"},
        headers=sarpanch_headers,
    )
    assert missing_note.status_code == 400

    updated = client.patch(
        f"/api/v1/sarpanch/issues/{issue['id']}",
        json={"status": "Resolved", "note": "Pipeline repaired", "assigned_to": "Water Supervisor"},
        headers=sarpanch_headers,
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()
    assert body["status"] == "Resolved"
    assert body["resolution_notes"] == "Pipeline repaired"
    assert body["assigned_to"] == "Water Supervisor"
    assert body["resolved_at"]

    detail = client.get(f"/api/v1/sarpanch/issues/{issue['id']}", headers=sarpanch_headers)
    assert detail.status_code == 200
    timeline = detail.json()["timeline"]
    assert [entry["to_status"] for entry in timeline] == ["Submitted", "Resolved"]


def test_admin_households_are_searchable_and_masked(client, db_session, auth_headers, sarpanch_headers):
    ward = _create_ward(db_session, number=2)
    household = _register_household(client, auth_headers, ward.id)

    listing = client.get("/api/v1/sarpanch/households?search=Test", headers=sarpanch_headers)
    assert listing.status_code == 200
    row = next(item for item in listing.json() if item["id"] == household["id"])
    assert "contact_number" not in row
    assert row["contact_masked"] == "+91****210"

    detail = client.get(f"/api/v1/sarpanch/households/{household['id']}", headers=sarpanch_headers)
    assert detail.status_code == 200
    member = detail.json()["members"][0]
    assert member["full_name"] == "Test Householder"
    assert "aadhar_number" not in member

    citizen = client.get("/api/v1/sarpanch/households", headers=auth_headers)
    assert citizen.status_code == 403


def test_gram_sabha_meeting_crud(client, db_session, auth_headers, sarpanch_headers):
    created = client.post(
        "/api/v1/sarpanch/gram-sabha",
        json={
            "title": "Monthly Gram Sabha",
            "meeting_date": "2026-12-20",
            "agenda": ["Water supply in Ward 2"],
            "action_items": [],
        },
        headers=sarpanch_headers,
    )
    assert created.status_code == 201, created.text
    meeting = created.json()
    assert meeting["status"] == "Scheduled"

    updated = client.patch(
        f"/api/v1/sarpanch/gram-sabha/{meeting['id']}",
        json={
            "status": "Completed",
            "decisions": "Approve pipeline repair in Ward 2.",
            "action_items": [{"title": "Repair pipeline", "owner": "Water Supervisor", "status": "Open"}],
        },
        headers=sarpanch_headers,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["status"] == "Completed"
    assert updated.json()["action_items"][0]["owner"] == "Water Supervisor"

    denied = client.post(
        "/api/v1/sarpanch/gram-sabha",
        json={"title": "Citizen meeting", "meeting_date": "2026-12-21"},
        headers=auth_headers,
    )
    assert denied.status_code == 403
