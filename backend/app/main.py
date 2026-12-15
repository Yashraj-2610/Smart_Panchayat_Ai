from contextlib import asynccontextmanager
from fastapi import FastAPI, Header, HTTPException, status, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError, OperationalError, ProgrammingError
from typing import Optional
import hmac
import os
import logging
from .core.database import (
    Base,
    engine,
    SessionLocal,
    check_database_health,
    get_database_stats,
    validate_current_database_target,
)
from .core.config import settings, validate_allowed_origins
from .core.middleware import RateLimitMiddleware, RequestLoggingMiddleware, add_error_handlers, add_request_id_middleware
from .core.security import hash_password
from .core.auth_deps import require_roles
from .models.user import User, UserRole
from .models.ward import Ward
from .services.rag_service import RAGService
from .api.endpoints import household, sarpanch, schemes, multilingual, auth

# Fail fast if production starts with an insecure default SECRET_KEY
_INSECURE_SECRET_KEYS = {
    "super-secret-key-for-smart-panchayat-2026",
    "your-secret-key-change-in-production-2026",
    "change-this-in-production-use-env-variable",
    "smart-panchayat-secret-key-2026",
    "replace-with-random-64-char-hex-secret",
}


def validate_production_secret_key(environment: str, secret_key: str) -> None:
    """Reject missing, weak, or placeholder SECRET_KEY values in production."""
    if environment.strip().lower() == "production":
        if not secret_key or secret_key in _INSECURE_SECRET_KEYS or len(secret_key) < 32:
            raise RuntimeError(
                "Insecure or missing SECRET_KEY in production. Set a strong 32+ character SECRET_KEY environment variable."
            )


validate_production_secret_key(settings.ENVIRONMENT, settings.SECRET_KEY)

# Enhanced logging configuration
logging.basicConfig(level=settings.LOG_LEVEL)
logger = logging.getLogger(__name__)


def _ensure_household_owner_column():
    """Ensure legacy databases include households.owner_user_id concurrently and idempotently."""
    try:
        inspector = inspect(engine)
        if "households" not in inspector.get_table_names():
            return

        cols = {c["name"] for c in inspector.get_columns("households")}
        if "owner_user_id" not in cols:
            logger.info("Migrating households table: adding owner_user_id column...")
            dialect_name = engine.dialect.name
            try:
                with engine.begin() as conn:
                    if dialect_name == "postgresql":
                        conn.execute(
                            text("ALTER TABLE households ADD COLUMN IF NOT EXISTS owner_user_id INTEGER")
                        )
                    else:
                        conn.execute(text("ALTER TABLE households ADD COLUMN owner_user_id INTEGER"))
            except (OperationalError, ProgrammingError) as race_exc:
                # Re-inspect in case another worker added the column concurrently
                refreshed_cols = {c["name"] for c in inspect(engine).get_columns("households")}
                if "owner_user_id" not in refreshed_cols:
                    raise race_exc
                logger.info("households.owner_user_id already added by concurrent worker")

        with engine.begin() as conn:
            conn.execute(
                text("CREATE INDEX IF NOT EXISTS ix_households_owner_user_id ON households (owner_user_id)")
            )

        updated_cols = {c["name"] for c in inspect(engine).get_columns("households")}
        if "owner_user_id" not in updated_cols:
            raise RuntimeError("Migration did not add households.owner_user_id column.")
    except Exception as exc:
        logger.critical(
            f"FATAL: Database migration failed for households.owner_user_id: {exc}",
            exc_info=True
        )
        raise RuntimeError(
            "Startup aborted: required database migration for households.owner_user_id failed."
        ) from exc


def _ensure_issue_tracking_columns():
    """Add optional grievance-tracking columns to legacy databases (idempotent, additive only)."""
    try:
        inspector = inspect(engine)
        if "issues" not in inspector.get_table_names():
            return

        existing = {c["name"] for c in inspector.get_columns("issues")}
        additions = {"assigned_to": "VARCHAR(200)", "resolution_notes": "TEXT"}
        for column, sql_type in additions.items():
            if column in existing:
                continue
            with engine.begin() as conn:
                if engine.dialect.name == "postgresql":
                    conn.execute(
                        text(f"ALTER TABLE issues ADD COLUMN IF NOT EXISTS {column} {sql_type}")
                    )
                else:
                    conn.execute(text(f"ALTER TABLE issues ADD COLUMN {column} {sql_type}"))
            logger.info(f"[OK] Added issues.{column} column")
    except Exception as exc:
        logger.critical(f"FATAL: Database migration failed for issue tracking columns: {exc}", exc_info=True)
        raise RuntimeError(
            "Startup aborted: required database migration for grievance tracking failed."
        ) from exc


def ensure_reference_data(db=None):
    """Idempotently seed baseline wards and government schemes without modifying existing data."""
    owns_session = db is None
    if owns_session:
        db = SessionLocal()
    try:
        if db.query(Ward).count() == 0:
            default_wards = [
                Ward(ward_number=1, ward_name="Ward 1 - Central"),
                Ward(ward_number=2, ward_name="Ward 2 - North"),
                Ward(ward_number=3, ward_name="Ward 3 - South"),
                Ward(ward_number=4, ward_name="Ward 4 - East"),
                Ward(ward_number=5, ward_name="Ward 5 - West"),
                Ward(ward_number=6, ward_name="Ward 6 - Outskirts"),
            ]
            db.add_all(default_wards)
            db.commit()
            logger.info("[OK] Seeded 6 baseline wards")

        RAGService.seed_schemes(db)
    except IntegrityError:
        db.rollback()
        logger.info("Reference data already initialized by another worker")
    except Exception as exc:
        logger.error(f"Error ensuring reference data: {exc}")
        db.rollback()
        raise
    finally:
        if owns_session:
            db.close()


def init_default_users(db=None):
    """Initialize configured accounts ONLY when passwords are supplied via environment variables."""
    owns_session = db is None
    if owns_session:
        db = SessionLocal()
    try:
        configured_accounts = [
            (
                os.getenv("DEFAULT_SARPANCH_PASSWORD", "").strip(),
                {
                    "username": "sarpanch",
                    "email": "sarpanch@alandi-panchayat.gov.in",
                    "full_name": "Dattatray Patil (Sarpanch)",
                    "role": UserRole.SARPANCH,
                    "phone_number": None,
                    "preferred_language": "mr",
                },
            ),
            (
                os.getenv("DEFAULT_ADMIN_PASSWORD", "").strip(),
                {
                    "username": "admin",
                    "email": "admin@alandi-panchayat.gov.in",
                    "full_name": "Panchayat Secretary / Admin",
                    "role": UserRole.PANCHAYAT_ADMIN,
                    "phone_number": None,
                    "preferred_language": "en",
                },
            ),
            (
                os.getenv("DEFAULT_RESIDENT_PASSWORD", "").strip(),
                {
                    "username": "resident",
                    "email": "resident@alandi.in",
                    "full_name": "Ramesh Patil (Family Head)",
                    "role": UserRole.FAMILY_HEAD,
                    "phone_number": None,
                    "preferred_language": "mr",
                },
            ),
        ]

        created_count = 0
        for raw_pwd, account in configured_accounts:
            if not raw_pwd:
                continue
            exists = db.query(User).filter(User.username == account["username"]).first()
            if not exists:
                db.add(User(
                    hashed_password=hash_password(raw_pwd),
                    is_active=True,
                    **account,
                ))
                created_count += 1

        if created_count > 0:
            db.commit()
            logger.info(f"[OK] Initialized {created_count} configured default user(s)")
        else:
            user_count = db.query(User).count()
            if user_count == 0:
                logger.warning(
                    "No DEFAULT_*_PASSWORD env vars set; skipping automatic demo user creation."
                )
            else:
                logger.info(f"User tables already populated ({user_count} users)")
    except IntegrityError:
        db.rollback()
        logger.info("Default users already initialized by another worker")
    except Exception as e:
        logger.error(f"Error initializing default users: {e}")
        db.rollback()
        raise
    finally:
        if owns_session:
            db.close()


def initialize_application_database():
    """Run full idempotent schema creation, migrations, reference data seeding, and health check."""
    validate_production_secret_key(settings.ENVIRONMENT, settings.SECRET_KEY)
    validate_allowed_origins(settings.ALLOWED_ORIGINS, settings.ENVIRONMENT)
    logger.info(f"Initializing Smart Panchayat AI v{settings.PROJECT_VERSION} ({settings.ENVIRONMENT})")
    logger.info(f"Database dialect: {'sqlite' if 'sqlite' in settings.DATABASE_URL else 'postgresql'}")

    # Re-check the target immediately before schema creation and migration.
    # The import-time check can be stale if the environment changed at runtime.
    target = validate_current_database_target()
    logger.info(f"Database target: {target.describe()}")

    Base.metadata.create_all(bind=engine)
    _ensure_household_owner_column()
    _ensure_issue_tracking_columns()

    health = check_database_health()
    if not health["connected"]:
        raise RuntimeError(f"Database connectivity check failed during initialization: {health.get('error')}")

    ensure_reference_data()
    init_default_users()
    logger.info(f"[OK] Database ready ({len(health.get('tables', []))} tables)")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize database cleanly at server startup rather than module import time."""
    initialize_application_database()
    yield


# Initialize FastAPI app
app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.PROJECT_VERSION,
    description="AI-Powered Panchayat Decision Support System with E2E Encryption & RBAC",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# Add request ID middleware
add_request_id_middleware(app)

# Add rate limiting middleware
app.add_middleware(
    RateLimitMiddleware,
)

# Add logging middleware
app.add_middleware(RequestLoggingMiddleware)

# Add global error handlers
add_error_handlers(app)

# Configure CORS middleware from settings.ALLOWED_ORIGINS.
# Production rejects wildcards, paths and local hosts before the app starts.
origins = validate_allowed_origins(settings.ALLOWED_ORIGINS, settings.ENVIRONMENT)

if settings.ENVIRONMENT.lower() == "development":
    for dev_origin in [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://localhost:8000",
        "http://localhost:8501",
        "http://localhost:8502",
    ]:
        if dev_origin not in origins:
            origins.append(dev_origin)

allow_credentials = "*" not in origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=allow_credentials,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(auth.router, prefix=f"{settings.API_V1_STR}/auth", tags=["Authentication & Privacy"])
app.include_router(household.router, prefix=f"{settings.API_V1_STR}/household", tags=["Family Head Portal"])
app.include_router(sarpanch.router, prefix=f"{settings.API_V1_STR}/sarpanch", tags=["Sarpanch Portal"])
app.include_router(schemes.router, prefix=f"{settings.API_V1_STR}/schemes", tags=["Government Schemes"])
app.include_router(multilingual.router, prefix=f"{settings.API_V1_STR}/i18n", tags=["Multilingual"])


# Health check endpoint
@app.get("/health")
def health_check():
    """Enhanced health check with database status"""
    try:
        db_health = check_database_health()
        if db_health["connected"]:
            table_count = len(db_health.get("tables", []))
            return {
                "status": "healthy",
                "version": settings.PROJECT_VERSION,
                "database": f"healthy ({table_count} tables)",
            }
        db_status = "unhealthy"
    except Exception:
        db_status = "unreachable"

    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={
            "status": "unhealthy",
            "version": settings.PROJECT_VERSION,
            "database": db_status,
        },
    )


# Root endpoint
@app.get("/")
def root():
    """Public root endpoint with minimal non-sensitive service metadata"""
    return {
        "message": "Welcome to Smart Panchayat AI System",
        "project": settings.PROJECT_NAME,
        "version": settings.PROJECT_VERSION,
        "status": "ok",
    }


# Endpoint to check database health (Admin/Sarpanch only)
@app.get("/health/database")
def database_health(
    current_user: User = Depends(require_roles([UserRole.SARPANCH, UserRole.PANCHAYAT_ADMIN, UserRole.SYSTEM_ADMIN]))
):
    """Database health endpoint (Admin/Sarpanch only)"""
    return check_database_health()


# Endpoint for database statistics (Admin/Sarpanch only)
@app.get("/admin/database/stats")
def database_stats_endpoint(
    current_user: User = Depends(require_roles([UserRole.SARPANCH, UserRole.PANCHAYAT_ADMIN, UserRole.SYSTEM_ADMIN]))
):
    """Database statistics for admin dashboard (Admin/Sarpanch only)"""
    return get_database_stats()


def _verify_seed_access(x_seed_key: Optional[str]):
    """Always require SEED_API_KEY and matching X-Seed-Key header for seed endpoints"""
    if not settings.SEED_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Seed endpoints are disabled unless SEED_API_KEY is configured."
        )
    if not x_seed_key or not hmac.compare_digest(x_seed_key, settings.SEED_API_KEY):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or missing X-Seed-Key header."
        )


# Seed endpoint with enhanced error handling
@app.post("/seed-database")
def seed_database(x_seed_key: Optional[str] = Header(None, alias="X-Seed-Key")):
    """Safe endpoint to initialize wards and schemes in the database"""
    _verify_seed_access(x_seed_key)
    try:
        ensure_reference_data()
        return {"status": "success", "message": "Database seeded successfully with wards and schemes"}
    except Exception:
        logger.exception("Database seeding failed")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database seeding failed. Check server logs for details."
        )


# Demo data endpoint with production guard and non-destructive seeding
@app.post("/seed-demo-data")
def seed_demo_data(x_seed_key: Optional[str] = Header(None, alias="X-Seed-Key")):
    """Protected endpoint to populate demo households, families, and issues (disabled in production)"""
    _verify_seed_access(x_seed_key)
    if settings.ENVIRONMENT.strip().lower() == "production":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo data seeding is disabled in production."
        )

    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

    try:
        from seed_demo_data import generate_demo_data
        result = generate_demo_data(allow_reset=False)
        return {
            "status": "success",
            "message": result.get(
                "message",
                "Demo data ready: synthetic households, family members, issues, and AI recommendations."
            ),
        }
    except Exception:
        logger.exception("Demo data seeding failed")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Demo data seeding failed. Check server logs for details."
        )
