import os
import secrets
import logging
from pathlib import Path
from urllib.parse import urlparse
from dotenv import load_dotenv
from pydantic_settings import BaseSettings
from typing import List, Optional

# Load .env from repo root and backend/ without overriding cloud/process environment variables
_ROOT_DIR = Path(__file__).resolve().parent.parent.parent.parent
load_dotenv(_ROOT_DIR / ".env", override=False)
load_dotenv(_ROOT_DIR / "backend" / ".env", override=False)

_logger = logging.getLogger(__name__)


def _resolve_secret_key() -> str:
    """Resolve SECRET_KEY from environment, generating an ephemeral dev key only outside production."""
    env_secret = os.getenv("SECRET_KEY", "").strip()
    if env_secret:
        return env_secret

    environment = os.getenv("ENVIRONMENT", "development").strip().lower()
    if environment == "production":
        return ""

    _logger.warning(
        "SECRET_KEY is not set; using an ephemeral key for non-production runtime."
    )
    return secrets.token_hex(32)


def parse_allowed_origins(raw: str) -> List[str]:
    """Split a comma-separated origin list and remove trailing slashes."""
    return [origin.strip().rstrip("/") for origin in (raw or "").split(",") if origin.strip()]


def validate_allowed_origins(raw: str, environment: str) -> List[str]:
    """Return CORS origins. In production, reject wildcards, paths and local hosts."""
    origins = parse_allowed_origins(raw)
    if environment.strip().lower() != "production":
        return origins

    if not origins:
        raise RuntimeError(
            "ALLOWED_ORIGINS must list the exact frontend origin(s) in production."
        )
    if "*" in origins:
        raise RuntimeError(
            "ALLOWED_ORIGINS must not contain '*' in production. "
            "List the exact frontend origin(s), for example https://smart-panchayat-web.onrender.com"
        )

    for origin in origins:
        parsed = urlparse(origin)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc or parsed.path not in {"", "/"}:
            raise RuntimeError(
                f"Invalid CORS origin '{origin}'. Use scheme://host[:port] with no path."
            )
        if parsed.scheme != "https":
            raise RuntimeError(f"CORS origin '{origin}' must use https in production.")
        if (parsed.hostname or "").lower() in {"localhost", "127.0.0.1", "0.0.0.0"}:
            raise RuntimeError(
                f"CORS origin '{origin}' is a local address and is not allowed in production."
            )

    return origins


class Settings(BaseSettings):
    PROJECT_NAME: str = "Smart Panchayat Decision Support System"
    PROJECT_VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"

    # Database
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./smart_panchayat.db")
    # True only when the environment actually supplied DATABASE_URL. Staging and
    # production must not use the SQLite default above.
    DATABASE_URL_SET: bool = bool(os.getenv("DATABASE_URL", "").strip())

    # Database target guard (backend/app/core/db_guard.py)
    # Staging and production must pin the database host. Supabase pooler hosts
    # are shared by many projects, so the project reference is pinned too.
    EXPECTED_DATABASE_HOST: str = os.getenv("EXPECTED_DATABASE_HOST", "")
    EXPECTED_SUPABASE_PROJECT_REF: str = os.getenv("EXPECTED_SUPABASE_PROJECT_REF", "")
    # Comma-separated. Exact host names, or suffixes that start with a dot.
    FORBIDDEN_DATABASE_HOSTS: str = os.getenv("FORBIDDEN_DATABASE_HOSTS", "")
    # Comma-separated Supabase project references that must never be used.
    FORBIDDEN_SUPABASE_PROJECT_REFS: str = os.getenv("FORBIDDEN_SUPABASE_PROJECT_REFS", "")

    # Security
    SECRET_KEY: str = _resolve_secret_key()
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "10080"))

    # AI & Multi-Agent
    ANTHROPIC_API_KEY: Optional[str] = os.getenv("ANTHROPIC_API_KEY", "")
    OPENAI_API_KEY: Optional[str] = os.getenv("OPENAI_API_KEY", "")
    USE_LOCAL_LLM: bool = os.getenv("USE_LOCAL_LLM", "False").lower() == "true"

    # Multilingual
    SUPPORTED_LANGUAGES: List[str] = ["en", "hi", "mr"]
    DEFAULT_LANGUAGE: str = "mr"  # Marathi default for Maharashtra Panchayats

    # Village Settings
    VILLAGE_NAME: str = "Alandi Gram Panchayat"
    DISTRICT: str = "Pune"
    STATE: str = "Maharashtra"
    TOTAL_WARDS: int = 6

    # Rate Limiting
    RATE_LIMIT_ENABLED: bool = os.getenv("RATE_LIMIT_ENABLED", "True").lower() == "true"
    RATE_LIMIT_REQUESTS: int = int(os.getenv("RATE_LIMIT_REQUESTS", "100"))
    RATE_LIMIT_PERIOD: int = int(os.getenv("RATE_LIMIT_PERIOD", "60"))  # seconds

    # Logging
    LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO")
    LOG_FILE: str = os.getenv("LOG_FILE", "app.log")

    # CORS (production must list exact origins; wildcards are rejected at startup)
    ALLOWED_ORIGINS: str = os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:3000,http://localhost:5173,http://localhost:8501,http://localhost:8502,http://localhost:8000"
    )

    # Deployment
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")
    DEBUG: bool = os.getenv("DEBUG", "True").lower() == "true"
    SEED_API_KEY: str = os.getenv("SEED_API_KEY", "")

    class Config:
        case_sensitive = True
        env_file = ".env"


settings = Settings()