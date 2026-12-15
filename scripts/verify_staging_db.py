#!/usr/bin/env python3
"""Non-destructive PostgreSQL staging verification for Smart Panchayat AI.

What it does
------------
1. Prints the target database host and name (password masked) and stops unless
   ``--confirm-staging`` is passed.
2. Records row counts of the operational tables.
3. Runs the real startup path (``initialize_application_database``), which
   creates missing tables, adds the additive columns, and seeds reference data.
4. Checks the new tables (``issue_updates``, ``gram_sabha_meetings``), the
   additive columns, and the ``ON DELETE CASCADE`` foreign key.
5. Creates one synthetic issue with two timeline rows, deletes the issue, and
   proves the database removed the timeline rows (cascade).
6. Runs enum-filter queries (household type, issue status).
7. Deletes every synthetic row it created and compares the counts with step 2.

It never deletes or updates existing rows. The only writes are the additive
schema/seed work that the application already does at startup, plus rows whose
identifiers start with ``STGVERIFY-``.

Demo reset (destructive) is a separate opt-in flag and refuses to run when
``ENVIRONMENT=production`` or when non-demo households exist.

The target is validated before any application module is imported, so a
wrong or production host stops the script before an engine exists.

Usage
-----
    DATABASE_URL=postgresql://... ENVIRONMENT=staging \
    EXPECTED_DATABASE_HOST=<staging host> \
        python scripts/verify_staging_db.py --check-target

    DATABASE_URL=postgresql://... ENVIRONMENT=staging \
    EXPECTED_DATABASE_HOST=<staging host> \
        python scripts/verify_staging_db.py --confirm-staging

    # Optional: prove the demo reset path on a database that holds only
    # synthetic demo rows (never on production).
    ... python scripts/verify_staging_db.py --confirm-staging --demo-reset
"""
from __future__ import annotations

import argparse
import os
import sys
import uuid
from pathlib import Path
REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT))

# Standard-library only. Importing this module does not create a database engine.
from backend.app.core.db_guard import (  # noqa: E402
    KIND_POSTGRESQL,
    DatabaseTargetError,
    parse_database_target,
    validate_database_target,
)

CORE_TABLES = ("households", "family_members", "issues", "ai_recommendations")
REFERENCE_TABLES = ("users", "wards", "schemes", "audit_logs")

results: list[tuple[bool, str]] = []


def check(ok: bool, label: str, detail: str = "") -> bool:
    results.append((ok, f"{label}{(' — ' + detail) if detail else ''}"))
    print(f"[{'PASS' if ok else 'FAIL'}] {label}{(' — ' + detail) if detail else ''}")
    return ok


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--confirm-staging", action="store_true", help="Required. Confirms the target is a disposable staging database.")
    parser.add_argument("--demo-reset", action="store_true", help="Also verify the destructive demo reset path (staging only).")
    parser.add_argument(
        "--check-target",
        action="store_true",
        help="Print the host and project reference, validate them, and exit without connecting.",
    )
    args = parser.parse_args()

    database_url = os.getenv("DATABASE_URL", "").strip()
    # Default to staging: this tool must never assume a relaxed environment.
    environment = (os.getenv("ENVIRONMENT", "staging").strip() or "staging")
    target = parse_database_target(database_url)

    print(f"Target: {target.describe()}")
    print(f"ENVIRONMENT: {environment}")

    # Validate before importing anything that builds the engine.
    try:
        validate_database_target(
            database_url,
            environment,
            expected_host=os.getenv("EXPECTED_DATABASE_HOST", ""),
            expected_project_ref=os.getenv("EXPECTED_SUPABASE_PROJECT_REF", ""),
            forbidden_hosts=os.getenv("FORBIDDEN_DATABASE_HOSTS", ""),
            forbidden_refs=os.getenv("FORBIDDEN_SUPABASE_PROJECT_REFS", ""),
            database_url_set=bool(database_url),
        )
    except DatabaseTargetError as exc:
        print(f"[FAIL] Target rejected: {exc}")
        return 1

    print("[OK] Target accepted")

    if args.check_target:
        print("Inspection only: no database connection was opened.")
        return 0

    if target.kind != KIND_POSTGRESQL:
        print("This script verifies PostgreSQL only. Set DATABASE_URL to a postgresql:// URL.")
        return 2
    if not args.confirm_staging:
        print("Refusing to run without --confirm-staging. Confirm this is the disposable staging database.")
        return 2

    # The target was validated above, so this import cannot reach a wrong host.
    from sqlalchemy import inspect, text

    from backend.app.core.database import engine
    from backend.app.main import initialize_application_database
    from backend.app.models.household import Household, HouseholdType
    from backend.app.models.issue import Issue, IssueStatus
    from backend.app.models.issue_update import IssueUpdate

    tag = f"STGVERIFY-{uuid.uuid4().hex[:8]}"

    def counts() -> dict[str, int]:
        with engine.connect() as conn:
            existing = set(inspect(engine).get_table_names())
            return {
                table: conn.execute(text(f"select count(*) from {table}")).scalar()
                for table in CORE_TABLES + REFERENCE_TABLES
                if table in existing
            }

    before = counts()
    print("Counts before:", before)

    # 1. Real startup path: create_all + additive ALTER TABLE + reference seed.
    try:
        initialize_application_database()
        check(True, "Startup initialization completed")
    except Exception as exc:  # noqa: BLE001 - report the real error
        check(False, "Startup initialization completed", str(exc))
        return 1

    tables = set(inspect(engine).get_table_names())
    check("issue_updates" in tables, "Table issue_updates exists")
    check("gram_sabha_meetings" in tables, "Table gram_sabha_meetings exists")

    household_columns = {c["name"] for c in inspect(engine).get_columns("households")}
    issue_columns = {c["name"] for c in inspect(engine).get_columns("issues")}
    check("owner_user_id" in household_columns, "Column households.owner_user_id exists")
    check({"assigned_to", "resolution_notes"} <= issue_columns, "Columns issues.assigned_to and issues.resolution_notes exist")

    with engine.connect() as conn:
        fk = conn.execute(text(
            "select confdeltype from pg_constraint "
            "where conrelid = 'issue_updates'::regclass and contype = 'f'"
        )).fetchall()
    check(bool(fk) and all(row[0] == "c" for row in fk), "issue_updates.issue_id uses ON DELETE CASCADE", f"{fk}")

    # 2. Cascade behaviour with synthetic rows only.
    from backend.app.core.database import SessionLocal

    db = SessionLocal()
    synthetic_household_id = None
    try:
        household = db.query(Household).order_by(Household.id.asc()).first()
        if household is None:
            from backend.app.models.ward import Ward

            ward = db.query(Ward).order_by(Ward.ward_number.asc()).first()
            household = Household(
                household_id=f"{tag}-HH",
                head_name="Staging Verification Household",
                ward_id=ward.id,
                household_type=HouseholdType.APL,
            )
            db.add(household)
            db.commit()
            db.refresh(household)
            synthetic_household_id = household.id

        from backend.app.models.issue import IssueCategory

        issue = Issue(
            issue_id=f"{tag}-ISS",
            household_id=household.id,
            category=IssueCategory.OTHER,
            title="Staging verification issue",
            description="Synthetic row created by scripts/verify_staging_db.py",
        )
        db.add(issue)
        db.commit()
        db.refresh(issue)

        db.add_all([
            IssueUpdate(issue_id=issue.id, from_status=None, to_status="Submitted", note="synthetic 1"),
            IssueUpdate(issue_id=issue.id, from_status="Submitted", to_status="In Progress", note="synthetic 2"),
        ])
        db.commit()
        created = db.query(IssueUpdate).filter(IssueUpdate.issue_id == issue.id).count()
        check(created == 2, "Synthetic timeline rows inserted", f"{created} rows")

        issue_db_id = issue.id
        db.delete(issue)
        db.commit()
        remaining = db.query(IssueUpdate).filter(IssueUpdate.issue_id == issue_db_id).count()
        check(remaining == 0, "Deleting an issue cascades to its timeline rows", f"{remaining} rows left")
    finally:
        db.close()

    # 3. Enum filters (PostgreSQL native enum columns).
    db = SessionLocal()
    try:
        for value in (HouseholdType.APL, HouseholdType.BPL, HouseholdType.ANTODAYA):
            db.query(Household).filter(Household.household_type == value).count()
        check(True, "Household-type enum filter runs on PostgreSQL")

        for value in IssueStatus:
            db.query(Issue).filter(Issue.status == value).count()
        check(True, "Issue-status enum filter runs on PostgreSQL")
    except Exception as exc:  # noqa: BLE001
        check(False, "Enum filters run on PostgreSQL", str(exc))
    finally:
        db.close()

    # 4. Cleanup synthetic household if one was created.
    if synthetic_household_id is not None:
        db = SessionLocal()
        try:
            leftover = db.query(Household).filter(Household.id == synthetic_household_id).first()
            if leftover:
                db.delete(leftover)
                db.commit()
        finally:
            db.close()

    after = counts()
    print("Counts after:", after)
    changed = {k: (before.get(k, 0), after.get(k, 0)) for k in CORE_TABLES if before.get(k, 0) != after.get(k, 0)}
    check(not changed, "Operational row counts unchanged", str(changed) if changed else "no change")

    if args.demo_reset:
        environment = os.getenv("ENVIRONMENT", "development").strip().lower()
        if environment == "production":
            check(True, "Demo reset refused in production", "ENVIRONMENT=production")
        else:
            db = SessionLocal()
            try:
                non_demo = db.query(Household).filter(~Household.household_id.like("HH-W%")).count()
            finally:
                db.close()
            if non_demo:
                check(False, "Demo reset refused: database holds non-demo households", f"{non_demo} rows")
            else:
                sys.path.insert(0, str(REPO_ROOT / "backend"))
                from seed_demo_data import generate_demo_data

                outcome = generate_demo_data(allow_reset=True)
                check(not outcome.get("skipped"), "Demo reset reseeded synthetic data", str(outcome.get("message")))

    failed = [label for ok, label in results if not ok]
    print()
    print(f"{len(results) - len(failed)} passed, {len(failed)} failed")
    if failed:
        print("Failed checks:")
        for label in failed:
            print(f"  - {label}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
