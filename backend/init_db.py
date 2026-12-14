"""
Database Initialization Script
Initializes schema, migrations, baseline wards, government schemes, and configured admin/sarpanch users.
Exits nonzero on failure so deployment startup aborts cleanly.
"""
import os
import sys

# Support execution from either repository root (`python backend/init_db.py`) or `backend/` (`python init_db.py`)
_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
_REPO_ROOT = os.path.dirname(_BACKEND_DIR)
if _REPO_ROOT not in sys.path:
    sys.path.insert(0, _REPO_ROOT)

if "backend.app.main" in sys.modules:
    from backend.app.main import initialize_application_database
elif os.path.basename(os.getcwd()) == "backend" and "app.main" in sys.modules:
    from app.main import initialize_application_database
else:
    from backend.app.main import initialize_application_database


def init_db():
    """Run idempotent database initialization and fail nonzero on any error."""
    initialize_application_database()


if __name__ == "__main__":
    print("Initializing Smart Panchayat Database...")
    try:
        init_db()
        print("[OK] Smart Panchayat database initialization complete!")
    except Exception as exc:
        print(f"[FATAL] Database initialization failed: {exc}", file=sys.stderr)
        sys.exit(1)
