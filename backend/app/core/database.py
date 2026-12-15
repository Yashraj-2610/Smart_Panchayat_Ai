"""
Database configuration with enhanced connection pooling
Supports SQLite (development) and PostgreSQL (production)
"""
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import NullPool, QueuePool
from typing import Optional
import logging

from .config import settings
from .db_guard import DatabaseTarget, validate_database_target

logger = logging.getLogger(__name__)


import os
from pathlib import Path


def _normalize_database_url(url: str) -> str:
    """Normalize database URL for SQLAlchemy + Psycopg 3, Supabase SSL, and local SQLite paths."""
    url = url.strip().strip('"').strip("'")
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql+psycopg://", 1)
    elif url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg://", 1)
    elif url.startswith("postgresql+psycopg2://"):
        url = url.replace("postgresql+psycopg2://", "postgresql+psycopg://", 1)

    if url.startswith("postgresql+psycopg://"):
        if ("supabase.co" in url or "supabase.com" in url) and "sslmode=" not in url:
            separator = "&" if "?" in url else "?"
            url = f"{url}{separator}sslmode=require"
    elif url.startswith("sqlite:///") and not url.startswith("sqlite:///:memory:"):
        db_path_str = url.replace("sqlite:///", "")
        if not os.path.isabs(db_path_str):
            root_dir = Path(__file__).resolve().parent.parent.parent.parent
            abs_db = (root_dir / db_path_str.lstrip("./")).resolve()
            url = f"sqlite:///{abs_db.as_posix()}"
    return url


def _build_engine(database_url: str):
    """Build SQLAlchemy engine with appropriate configuration"""
    database_url = _normalize_database_url(database_url)
    is_sqlite = "sqlite" in database_url

    engine_config = {
        "echo": False,  # Set to True for SQL query logging
    }

    if is_sqlite:
        # SQLite: single connection, check_same_thread=False for Streamlit
        engine_config["connect_args"] = {"check_same_thread": False}
        engine_config["poolclass"] = NullPool
    else:
        # PostgreSQL (Supabase / cloud free-tier friendly pool sizing; disable prepared statements for poolers)
        engine_config.update({
            "connect_args": {"prepare_threshold": None},
            "pool_pre_ping": True,  # Verify connections before using
            "pool_recycle": 1800,   # Recycle connections after 30 minutes
            "pool_size": 3,         # Conservative pool size for free-tier Postgres
            "max_overflow": 5,      # Max connections beyond pool_size
            "pool_timeout": 30,     # Timeout for getting connection
            "poolclass": QueuePool,
        })

    engine = create_engine(database_url, **engine_config)
    return engine


def validate_current_database_target() -> DatabaseTarget:
    """Validate the configured database target before any engine is built.

    Raises DatabaseTargetError when staging or production has no explicit
    DATABASE_URL, when the host is not the pinned host, or when the Supabase
    project reference is forbidden. No connection is opened here.
    """
    return validate_database_target(
        settings.DATABASE_URL,
        settings.ENVIRONMENT,
        expected_host=settings.EXPECTED_DATABASE_HOST,
        expected_project_ref=settings.EXPECTED_SUPABASE_PROJECT_REF,
        forbidden_hosts=settings.FORBIDDEN_DATABASE_HOSTS,
        forbidden_refs=settings.FORBIDDEN_SUPABASE_PROJECT_REFS,
        database_url_set=settings.DATABASE_URL_SET,
    )


# Fail at import time, before an engine exists, when the target is not allowed.
DATABASE_TARGET = validate_current_database_target()
logger.info("Database target: %s", DATABASE_TARGET.describe())

# Create engine with settings
DATABASE_URL = _normalize_database_url(settings.DATABASE_URL)
engine = _build_engine(DATABASE_URL)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

Base = declarative_base()


def get_db():
    """Database session dependency for FastAPI"""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_health() -> dict:
    """
    Check database connectivity and basic health status
    Returns dict with health information
    """
    health_info = {
        "database_type": "sqlite" if "sqlite" in DATABASE_URL else "postgresql",
        "database_url_set": bool(DATABASE_URL),
        "connected": False,
        "error": None,
    }

    try:
        with engine.connect() as conn:
            # Simple connectivity check
            if "sqlite" in DATABASE_URL:
                conn.execute(text("SELECT 1"))
            else:
                conn.execute(text("SELECT 1"))

            # Get table count
            inspector = inspect(engine)
            tables = inspector.get_table_names()
            health_info["tables_count"] = len(tables)
            health_info["tables"] = tables[:10]  # Limit for response size
            health_info["connected"] = True
    except Exception as e:
        health_info["error"] = str(e)
        logger.error(f"Database health check failed: {e}")

    return health_info


def get_database_stats() -> dict:
    """Get database statistics for monitoring"""
    stats = {
        "database_type": "sqlite" if "sqlite" in DATABASE_URL else "postgresql",
        "pool_size": getattr(engine.pool, "size", lambda: 0)() if hasattr(engine.pool, "size") else 0,
    }

    try:
        with engine.connect() as conn:
            if "sqlite" in DATABASE_URL:
                result = conn.execute(text("SELECT COUNT(*) FROM sqlite_master WHERE type='table'"))
                stats["table_count"] = result.scalar()
            else:
                result = conn.execute(
                    text(
                        "SELECT COUNT(*) FROM information_schema.tables "
                        "WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'"
                    )
                )
                stats["table_count"] = result.scalar()
    except Exception as e:
        stats["error"] = str(e)

    return stats