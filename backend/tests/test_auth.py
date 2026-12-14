"""
Test authentication endpoints
"""
def test_user_registration_and_login(client):
    """Test user registration and login flow"""
    # Register new user
    user_data = {
        "username": "newuser",
        "email": "newuser@example.com",
        "password": "securepass123",
        "full_name": "New User",
        "role": "Family Head"
    }

    response = client.post("/api/v1/auth/register", json=user_data)
    assert response.status_code == 201
    assert "access_token" in response.json()
    assert response.json()["user"]["username"] == "newuser"

    # Login with same credentials
    login_data = {
        "username_or_email": "newuser",
        "password": "securepass123"
    }

    response = client.post("/api/v1/auth/login", json=login_data)
    assert response.status_code == 200
    assert "access_token" in response.json()
    assert response.json()["user"]["username"] == "newuser"


def test_duplicate_registration(client):
    """Test that duplicate username/email fails"""
    user_data = {
        "username": "duplicate",
        "email": "duplicate@example.com",
        "password": "pass123",
        "full_name": "Duplicate User",
        "role": "Family Head"
    }

    # First registration
    response = client.post("/api/v1/auth/register", json=user_data)
    assert response.status_code == 201

    # Duplicate username
    user_data["email"] = "different@example.com"
    response = client.post("/api/v1/auth/register", json=user_data)
    assert response.status_code == 400
    assert "already taken" in response.json()["detail"]

    # Duplicate email
    user_data["username"] = "differentuser"
    user_data["email"] = "duplicate@example.com"
    response = client.post("/api/v1/auth/register", json=user_data)
    assert response.status_code == 400
    assert "already registered" in response.json()["detail"]


def test_invalid_login(client):
    """Test login with invalid credentials"""
    # Non-existent user
    response = client.post(
        "/api/v1/auth/login",
        json={"username_or_email": "nonexistent", "password": "wrongpass"}
    )
    assert response.status_code == 401

    # Wrong password
    response = client.post(
        "/api/v1/auth/login",
        json={"username_or_email": "sarpanch", "password": "wrongpass"}
    )
    assert response.status_code == 401


def test_public_family_head_registration_and_portal_access(client):
    """Public signup creates a Family Head account that can log in and access citizen endpoints only."""
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "username": "Asha_Patil",
            "email": "Asha.Patil@example.com",
            "password": "residentpass99",
            "full_name": "Asha Patil",
            "role": "Family Head",
            "preferred_language": "mr",
        },
    )
    assert reg_res.status_code == 201
    reg_body = reg_res.json()
    assert reg_body["user"]["username"] == "asha_patil"
    assert reg_body["user"]["role"] == "Family Head"

    # Resident can sign in immediately with newly created credentials
    login_res = client.post(
        "/api/v1/auth/login",
        json={"username_or_email": "asha_patil", "password": "residentpass99"},
    )
    assert login_res.status_code == 200
    headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

    # Citizen endpoints work, privileged endpoints are forbidden
    assert client.get("/api/v1/household/my", headers=headers).status_code == 200
    assert client.get("/api/v1/sarpanch/dashboard/overview", headers=headers).status_code == 403


def test_registration_rejects_short_password_and_case_insensitive_duplicate(client):
    """Registration must validate password length and reject case-insensitive duplicate usernames."""
    short_pw = client.post(
        "/api/v1/auth/register",
        json={
            "username": "shortpwuser",
            "email": "shortpw@example.com",
            "password": "123",
            "full_name": "Short PW",
            "role": "Family Head",
        },
    )
    assert short_pw.status_code == 422

    first = client.post(
        "/api/v1/auth/register",
        json={
            "username": "CitizenOne",
            "email": "citizen1@example.com",
            "password": "validpassword1",
            "full_name": "Citizen One",
            "role": "Family Head",
        },
    )
    assert first.status_code == 201

    dup = client.post(
        "/api/v1/auth/register",
        json={
            "username": "citizenone",
            "email": "other@example.com",
            "password": "validpassword1",
            "full_name": "Citizen Duplicate",
            "role": "Family Head",
        },
    )
    assert dup.status_code == 400
    assert "already taken" in dup.json()["detail"]