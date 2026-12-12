from fastapi import FastAPI, Header, HTTPException, status, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from sqlalchemy import event, inspect, text
from sqlalchemy.exc import IntegrityError
from typing import Optional
import hmac
import os
import logging
from .core.database import Base, engine, SessionLocal, check_database_health, get_database_stats
from .core.config import settings
from .core.middleware import RateLimitMiddleware, RequestLoggingMiddleware, add_error_handlers, add_request_id_middleware
from .core.security import hash_password
from .core.auth_deps import require_roles
from .models.user import User, UserRole
from .api.endpoints import household, sarpanch, schemes, multilingual, auth

# Fail fast if production starts with an insecure default SECRET_KEY
_INSECURE_SECRET_KEYS = {
    "super-secret-key-for-smart-panchayat-2026",
    "your-secret-key-change-in-production-2026",
    "change-this-in-production-use-env-variable",
    "smart-panchayat-secret-key-2026",
}
if settings.ENVIRONMENT.lower() == "production":
    if not settings.SECRET_KEY or settings.SECRET_KEY in _INSECURE_SECRET_KEYS or len(settings.SECRET_KEY) < 32:
        raise RuntimeError(
            "Insecure or missing SECRET_KEY in production. Set a strong 32+ character SECRET_KEY environment variable."
        )

# Enhanced logging configuration
logging.basicConfig(level=settings.LOG_LEVEL)
logger = logging.getLogger(__name__)

# Create database tables
Base.metadata.create_all(bind=engine)


def _ensure_household_owner_column():
    """Ensure legacy databases include households.owner_user_id; fail fast if migration fails."""
    try:
        inspector = inspect(engine)
        if "households" in inspector.get_table_names():
            cols = {c["name"] for c in inspector.get_columns("households")}
            if "owner_user_id" not in cols:
                logger.info("Migrating households table: adding owner_user_id column...")
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE households ADD COLUMN owner_user_id INTEGER"))
                updated_cols = {c["name"] for c in inspect(engine).get_columns("households")}
                if "owner_user_id" not in updated_cols:
                    raise RuntimeError("Migration did not add households.owner_user_id column.")
                logger.info("[OK] Added households.owner_user_id column")
    except Exception as exc:
        logger.critical(
            f"FATAL: Database migration failed for households.owner_user_id: {exc}",
            exc_info=True
        )
        raise RuntimeError(
            f"Startup aborted: required database migration for households.owner_user_id failed ({exc})."
        ) from exc


_ensure_household_owner_column()

logger.info(f"Starting Smart Panchayat AI v{settings.PROJECT_VERSION}")
logger.info(f"Environment: {settings.ENVIRONMENT}")
logger.info(f"Database dialect: {'sqlite' if 'sqlite' in settings.DATABASE_URL else 'postgresql'}")

# Run database health check
try:
    health = check_database_health()
    if health["connected"]:
        logger.info(f"[OK] Database healthy ({len(health.get('tables', []))} tables)")
    else:
        logger.warning(f"Database connection issue: {health.get('error')}")
except Exception as e:
    logger.error(f"Database health check failed at startup: {e}")

# Initialize default accounts ONLY when credentials are supplied via environment variables
def init_default_users():
    db = SessionLocal()
    try:
        user_count = db.query(User).count()
        logger.info(f"Current user count: {user_count}")

        if user_count == 0:
            default_sarpanch_pwd = os.getenv("DEFAULT_SARPANCH_PASSWORD", "").strip()
            default_admin_pwd = os.getenv("DEFAULT_ADMIN_PASSWORD", "").strip()
            default_resident_pwd = os.getenv("DEFAULT_RESIDENT_PASSWORD", "").strip()

            users_to_create = []
            if default_sarpanch_pwd:
                users_to_create.append(User(
                    username="sarpanch",
                    email="sarpanch@alandi-panchayat.gov.in",
                    hashed_password=hash_password(default_sarpanch_pwd),
                    full_name="Dattatray Patil (Sarpanch)",
                    role=UserRole.SARPANCH,
                    phone_number="+919876543210",
                    preferred_language="mr",
                    is_active=True
                ))
            if default_admin_pwd:
                users_to_create.append(User(
                    username="admin",
                    email="admin@alandi-panchayat.gov.in",
                    hashed_password=hash_password(default_admin_pwd),
                    full_name="Panchayat Secretary / Admin",
                    role=UserRole.PANCHAYAT_ADMIN,
                    phone_number="+919876543211",
                    preferred_language="en",
                    is_active=True
                ))
            if default_resident_pwd:
                users_to_create.append(User(
                    username="resident",
                    email="resident@alandi.in",
                    hashed_password=hash_password(default_resident_pwd),
                    full_name="Ramesh Patil (Family Head)",
                    role=UserRole.FAMILY_HEAD,
                    phone_number="+919876543212",
                    preferred_language="mr",
                    is_active=True
                ))

            if users_to_create:
                db.add_all(users_to_create)
                db.commit()
                logger.info(f"[OK] Initialized {len(users_to_create)} configured default user(s)")
            else:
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
    finally:
        db.close()

init_default_users()

# Initialize FastAPI app
app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.PROJECT_VERSION,
    description="AI-Powered Panchayat Decision Support System with E2E Encryption & RBAC",
    docs_url="/docs",
    redoc_url="/redoc"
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

# Configure CORS middleware from settings.ALLOWED_ORIGINS
origins = [o.strip() for o in settings.ALLOWED_ORIGINS.split(",") if o.strip()]

if settings.ENVIRONMENT.lower() == "development":
    for dev_origin in ["http://localhost:8501", "http://localhost:8502", "http://localhost:8000"]:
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
    db_status = "healthy"
    try:
        db_health = check_database_health()
        if db_health["connected"]:
            # Check table count
            inspector = __import__("sqlalchemy").inspect(engine)
            table_count = len(db_health.get("tables", []))
            db_status = f"healthy ({table_count} tables)"
        else:
            db_status = "unhealthy"
    except Exception:
        db_status = "unreachable"

    return {
        "status": "healthy",
        "version": settings.PROJECT_VERSION,
        "environment": settings.ENVIRONMENT,
        "database": db_status,
    }


# Root endpoint
@app.get("/")
def root():
    """Root endpoint with system information"""
    return {
        "message": "Welcome to Smart Panchayat AI System",
        "version": settings.PROJECT_VERSION,
        "project": settings.PROJECT_NAME,
        "environment": settings.ENVIRONMENT,
        "database_url_configured": bool(settings.DATABASE_URL),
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
        from .init_db import init_db
        init_db()
        return {"status": "success", "message": "Database seeded successfully with wards and schemes"}
    except Exception as e:
        return {"status": "error", "message": f"Database seeding failed: {str(e)}"}

# Demo data endpoint with enhanced error handling
@app.post("/seed-demo-data")
def seed_demo_data(x_seed_key: Optional[str] = Header(None, alias="X-Seed-Key")):
    """Protected endpoint to populate demo households, families, and issues"""
    _verify_seed_access(x_seed_key)
    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

    try:
        from seed_demo_data import generate_demo_data
        generate_demo_data()
        return {
            "status": "success",
            "message": "Demo data seeded: 30 households, 100+ family members, 10+ village issues with AI recommendations"
        }
    except Exception as e:
        return {"status": "error", "message": f"Demo data seeding failed: {str(e)}"}