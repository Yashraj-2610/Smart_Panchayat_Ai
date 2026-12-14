"""
Pytest configuration and fixtures for Smart Panchayat AI tests.
Sets up isolated temporary SQLite databases and test environment variables
BEFORE importing application modules so real databases are never touched.
"""
import os
import sys
import tempfile
import pytest
from typing import Generator
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import NullPool
from fastapi.testclient import TestClient

# Create an isolated temporary directory for test databases before importing app modules
_TEST_TMP_DIR = tempfile.TemporaryDirectory(prefix="smart_panchayat_pytest_")
_APP_TEST_DB_PATH = os.path.join(_TEST_TMP_DIR.name, "app_test.db")
_SESSION_TEST_DB_PATH = os.path.join(_TEST_TMP_DIR.name, "session_test.db")

os.environ["ENVIRONMENT"] = "testing"
os.environ["DEBUG"] = "False"
os.environ["DATABASE_URL"] = f"sqlite:///{_APP_TEST_DB_PATH}"
os.environ["SECRET_KEY"] = "isolated-pytest-secret-key-do-not-use-in-prod-32chars"
os.environ["SEED_API_KEY"] = ""
os.environ["DEFAULT_SARPANCH_PASSWORD"] = ""
os.environ["DEFAULT_ADMIN_PASSWORD"] = ""
os.environ["DEFAULT_RESIDENT_PASSWORD"] = ""

# Add backend root to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.core.database import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402
from app.core.security import hash_password  # noqa: E402


TEST_DATABASE_URL = f"sqlite:///{_SESSION_TEST_DB_PATH}"
test_engine = create_engine(
    TEST_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=NullPool,
)
TestingSessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=test_engine,
)


@pytest.fixture(scope="session", autouse=True)
def cleanup_temp_dir():
    """Ensure temporary test database directory is cleaned up after test session."""
    yield
    test_engine.dispose()
    _TEST_TMP_DIR.cleanup()


@pytest.fixture(scope="session")
def db_engine():
    """Create database tables for test session in isolated temp DB."""
    Base.metadata.create_all(bind=test_engine)
    yield test_engine
    Base.metadata.drop_all(bind=test_engine)


@pytest.fixture(scope="function")
def db_session(db_engine) -> Generator[Session, None, None]:
    """Create a new transactional database session for each test."""
    connection = db_engine.connect()
    transaction = connection.begin()
    session = TestingSessionLocal(bind=connection)

    yield session

    session.close()
    transaction.rollback()
    connection.close()


@pytest.fixture(scope="function")
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """Create a test client with database override."""
    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def test_user(db_session: Session) -> User:
    """Create a test citizen user."""
    user = User(
        username="testuser",
        email="test@example.com",
        hashed_password=hash_password("testpass123"),
        full_name="Test User",
        role=UserRole.FAMILY_HEAD,
        phone_number=None,
        preferred_language="en",
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture
def test_sarpanch(db_session: Session) -> User:
    """Create a test sarpanch user."""
    user = User(
        username="testsarpanch",
        email="sarpanch@test.gov.in",
        hashed_password=hash_password("test-sarpanch-pass"),
        full_name="Test Sarpanch",
        role=UserRole.SARPANCH,
        phone_number=None,
        preferred_language="mr",
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture
def auth_headers(client: TestClient, test_user: User) -> dict:
    """Get authentication headers for test user."""
    response = client.post(
        "/api/v1/auth/login",
        json={"username_or_email": test_user.username, "password": "testpass123"},
    )
    assert response.status_code == 200
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def sarpanch_headers(client: TestClient, test_sarpanch: User) -> dict:
    """Get authentication headers for sarpanch user."""
    response = client.post(
        "/api/v1/auth/login",
        json={"username_or_email": test_sarpanch.username, "password": "test-sarpanch-pass"},
    )
    assert response.status_code == 200
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
