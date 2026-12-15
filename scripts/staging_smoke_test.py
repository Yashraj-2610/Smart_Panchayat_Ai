#!/usr/bin/env python3
"""End-to-end smoke test for a deployed Smart Panchayat staging environment.

It talks to the public HTTP API only, so it works against a Render staging
service or a local uvicorn on PostgreSQL.

It creates synthetic records (a resident account, a household, a grievance,
a Gram Sabha meeting). The API has no delete endpoints, so those rows stay in
the staging database. Never point this at production.

The target is checked before any request is made. The production Render
backend, a forbidden Supabase project reference and a production
``ENVIRONMENT`` are all refused.

Usage
-----
    python scripts/staging_smoke_test.py \
        --base-url https://panchayat-backend-staging.onrender.com/api/v1 \
        --confirm-staging \
        --sarpanch-user sarpanch --sarpanch-password "$STAGING_SARPANCH_PASSWORD"

The password can also come from STAGING_SARPANCH_PASSWORD.
"""
from __future__ import annotations

import argparse
import os
import sys
import time
import uuid
from datetime import date, timedelta
from urllib.parse import urlparse

import requests

# Confirmed production backend. Never send requests or writes here.
PRODUCTION_API_HOSTS = frozenset({"panchayat-backend-adyy.onrender.com"})
LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "0.0.0.0", "::1"})


class SmokeTargetError(RuntimeError):
    """Raised when the smoke-test target is not a safe staging target."""


results: list[tuple[bool, str]] = []


def _split_list(raw: str | None) -> list[str]:
    items = (raw or "").replace(";", ",").split(",")
    return [item.strip().lower() for item in items if item.strip()]


def validate_smoke_target(base_url: str, environment: str | None = None) -> str:
    """Return the normalised base URL, or raise ``SmokeTargetError``.

    This function does not use the network.
    """
    if (environment or "").strip().lower() == "production":
        raise SmokeTargetError(
            "ENVIRONMENT=production. This smoke test creates synthetic records and must not run there."
        )

    parsed = urlparse((base_url or "").strip())
    host = (parsed.hostname or "").lower()
    if parsed.scheme not in {"http", "https"} or not host:
        raise SmokeTargetError("Use an absolute http(s) URL with a host name.")

    if host in LOCAL_HOSTS:
        if not parsed.path.rstrip("/").endswith("/api/v1"):
            raise SmokeTargetError("The base URL must end with /api/v1.")
        return base_url.rstrip("/")

    if parsed.scheme != "https":
        raise SmokeTargetError("A non-local target must use https.")

    if host in PRODUCTION_API_HOSTS:
        raise SmokeTargetError(
            f"'{host}' is the production backend. Point this test at the staging service."
        )

    forbidden_hosts = _split_list(os.getenv("FORBIDDEN_DATABASE_HOSTS"))
    if host in forbidden_hosts:
        raise SmokeTargetError(f"'{host}' is on the forbidden host list.")

    for reference in _split_list(os.getenv("FORBIDDEN_SUPABASE_PROJECT_REFS")):
        if reference in host:
            raise SmokeTargetError(
                f"'{host}' contains a forbidden Supabase project reference."
            )

    if not parsed.path.rstrip("/").endswith("/api/v1"):
        raise SmokeTargetError("The base URL must end with /api/v1.")

    return base_url.rstrip("/")


def check(ok: bool, label: str, detail: str = "") -> bool:
    results.append((ok, f"{label}{(' — ' + detail) if detail else ''}"))
    print(f"[{'PASS' if ok else 'FAIL'}] {label}{(' — ' + detail) if detail else ''}")
    return ok


class Api:
    def __init__(self, base_url: str, timeout: int = 90):
        self.base = base_url.rstrip("/")
        self.timeout = timeout
        self.session = requests.Session()

    def call(self, method: str, path: str, token: str | None = None, **kwargs):
        headers = kwargs.pop("headers", {})
        if token:
            headers["Authorization"] = f"Bearer {token}"
        url = f"{self.base}{path}"
        # A free Render service can sleep; retry GETs on 502/503/504 once.
        for attempt in range(2):
            response = self.session.request(method, url, headers=headers, timeout=self.timeout, **kwargs)
            if response.status_code in (502, 503, 504) and method == "GET" and attempt == 0:
                time.sleep(5)
                continue
            return response
        return response


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--base-url", required=True, help="API base URL including /api/v1")
    parser.add_argument(
        "--confirm-staging",
        action="store_true",
        help="Required. Confirms the target is staging. This test creates records.",
    )
    parser.add_argument("--sarpanch-user", default=os.getenv("STAGING_SARPANCH_USER", "sarpanch"))
    parser.add_argument("--sarpanch-password", default=os.getenv("STAGING_SARPANCH_PASSWORD", ""))
    parser.add_argument("--tag", default=f"STG{uuid.uuid4().hex[:6].upper()}", help="Prefix for synthetic records")
    args = parser.parse_args(argv)

    if not args.confirm_staging:
        print(
            "Refusing to run without --confirm-staging. "
            "This test creates records and is for staging only."
        )
        return 2

    # Refuse an unsafe target before any session or request exists.
    try:
        base_url = validate_smoke_target(args.base_url, os.getenv("ENVIRONMENT"))
    except SmokeTargetError as exc:
        print(f"[FAIL] Target rejected: {exc}")
        return 1

    if not args.sarpanch_password:
        print("Set --sarpanch-password or STAGING_SARPANCH_PASSWORD.")
        return 2

    api = Api(base_url)
    print(f"Target: {api.base}")
    print(f"Tag: {args.tag}")

    # 1. Health (the health route sits outside the /api/v1 prefix)
    health_url = api.base.rsplit("/api/v1", 1)[0] + "/health"
    health = api.session.get(health_url, timeout=api.timeout)
    check(health.status_code == 200 and health.json().get("status") == "healthy",
          "Health endpoint", f"{health.status_code} {health.text[:80]}")

    # 2. Resident registration and login
    username = f"{args.tag.lower()}_resident"
    password = "StagingPass@2026"
    register = api.call("POST", "/auth/register", json={
        "username": username,
        "email": f"{username}@staging.example.com",
        "password": password,
        "full_name": f"{args.tag} Resident",
        "role": "Family Head",
        "preferred_language": "mr",
    })
    check(register.status_code == 201, "Resident registration", f"{register.status_code} {register.text[:120]}")
    resident_token = register.json().get("access_token") if register.status_code == 201 else None

    login = api.call("POST", "/auth/login", json={"username_or_email": username, "password": password})
    check(login.status_code == 200 and bool(login.json().get("access_token")), "Resident login", str(login.status_code))
    resident_token = login.json().get("access_token") if login.status_code == 200 else resident_token
    if not resident_token:
        print("Cannot continue without a resident token.")
        return 1

    me = api.call("GET", "/auth/me", token=resident_token)
    check(me.status_code == 200 and me.json().get("role") == "Family Head", "Resident profile role", str(me.status_code))

    # 3. Household creation and ownership
    wards = api.call("GET", "/household/wards", token=resident_token)
    check(wards.status_code == 200 and len(wards.json()) > 0, "Ward list for household registration", str(wards.status_code))
    ward_id = wards.json()[0]["id"] if wards.status_code == 200 and wards.json() else None

    household = api.call("POST", "/household/register", token=resident_token, json={
        "household_id": f"{args.tag}-HH",
        "head_name": f"{args.tag} Head",
        "head_age": 41,
        "head_gender": "Male",
        "head_occupation": "Farmer",
        "contact_number": "9876500123",
        "address": "Staging synthetic address",
        "ward_id": ward_id,
        "household_type": "APL",
        "annual_income": 60000,
    })
    check(household.status_code == 201, "Household creation", f"{household.status_code} {household.text[:120]}")
    household_id = household.json().get("id") if household.status_code == 201 else None

    mine = api.call("GET", "/household/my", token=resident_token)
    owned = [h["id"] for h in mine.json()] if mine.status_code == 200 else []
    check(household_id in owned, "Household ownership (GET /household/my)", str(owned))

    member = api.call("POST", f"/household/{household_id}/members", token=resident_token, json={
        "full_name": f"{args.tag} Member",
        "age": 38,
        "gender": "Female",
        "relation_to_head": "Spouse",
        "education_level": "Secondary",
    })
    check(member.status_code == 201, "Family member added", str(member.status_code))

    # 4. Grievance submission and timeline
    grievance = api.call("POST", f"/household/{household_id}/issues", token=resident_token, json={
        "category": "Water",
        "title": f"{args.tag} water pipeline leak",
        "description": "Synthetic staging grievance for verification.",
        "affected_count": 12,
        "language": "en",
    })
    check(grievance.status_code == 201, "Grievance submission", f"{grievance.status_code} {grievance.text[:120]}")
    issue_id = grievance.json().get("id") if grievance.status_code == 201 else None

    my_issues = api.call("GET", "/household/my/issues", token=resident_token)
    timeline = []
    if my_issues.status_code == 200:
        for row in my_issues.json():
            if row.get("id") == issue_id:
                timeline = row.get("timeline") or []
    check(len(timeline) >= 1, "Resident timeline shows the submission", f"{len(timeline)} entries")

    # 5. Sarpanch assignment and resolution
    sarpanch = api.call("POST", "/auth/login", json={
        "username_or_email": args.sarpanch_user, "password": args.sarpanch_password,
    })
    check(sarpanch.status_code == 200, "Sarpanch login", str(sarpanch.status_code))
    if sarpanch.status_code != 200:
        return 1
    admin_token = sarpanch.json()["access_token"]

    assign = api.call("PATCH", f"/sarpanch/issues/{issue_id}", token=admin_token,
                      json={"assigned_to": "Junior Engineer (Water)"})
    check(assign.status_code == 200 and assign.json().get("assigned_to") == "Junior Engineer (Water)",
          "Sarpanch assignment", f"{assign.status_code} {assign.text[:120]}")

    resolve = api.call("PATCH", f"/sarpanch/issues/{issue_id}", token=admin_token,
                       json={"status": "Resolved", "note": "Pipeline repaired and tested."})
    check(resolve.status_code == 200 and resolve.json().get("status") == "Resolved",
          "Sarpanch resolution with note", f"{resolve.status_code} {resolve.text[:120]}")

    detail = api.call("GET", f"/sarpanch/issues/{issue_id}", token=admin_token)
    detail_json = detail.json() if detail.status_code == 200 else {}
    detail_timeline = detail_json.get("timeline") or []
    notes = [row.get("note") for row in detail_timeline]
    check(len(detail_timeline) >= 3, "Grievance timeline records every step", f"{len(detail_timeline)} entries")
    check(any(note and note.startswith("Assigned to") for note in notes), "Assignment appears in the timeline", str(notes))
    check(detail_json.get("resolution_notes") == "Pipeline repaired and tested.",
          "Resolution note stored", str(detail_json.get("resolution_notes")))

    # 6. Six-agent analysis and scheme recommendations
    analysis = api.call("POST", "/sarpanch/ai/analyze", token=admin_token)
    meta = analysis.json().get("analysis_metadata", {}) if analysis.status_code == 200 else {}
    check(analysis.status_code == 200 and meta.get("total_agents") == 6,
          "Six-agent analysis", f"{analysis.status_code} agents={meta.get('total_agents')} ok={meta.get('successful_agents')}")

    generate = api.call("POST", "/sarpanch/ai/recommendations/generate", token=admin_token)
    check(generate.status_code == 200, "Recommendation generation", f"{generate.status_code} {generate.text[:120]}")

    recommendations = api.call("GET", "/sarpanch/ai/recommendations", token=admin_token)
    check(recommendations.status_code == 200, "Recommendation list", f"{recommendations.status_code}")

    schemes = api.call("GET", "/schemes/")
    check(schemes.status_code == 200 and len(schemes.json()) > 0, "Scheme knowledge base", f"{len(schemes.json()) if schemes.status_code == 200 else 0} schemes")

    # 7. Gram Sabha records
    meeting = api.call("POST", "/sarpanch/gram-sabha", token=admin_token, json={
        "title": f"{args.tag} Gram Sabha",
        "meeting_date": (date.today() + timedelta(days=7)).isoformat(),
        "agenda": ["Water supply", "Road repair"],
        "action_items": [],
    })
    check(meeting.status_code == 201, "Gram Sabha meeting created", f"{meeting.status_code} {meeting.text[:120]}")
    meeting_id = meeting.json().get("id") if meeting.status_code == 201 else None

    meetings = api.call("GET", "/sarpanch/gram-sabha", token=admin_token)
    check(meetings.status_code == 200 and any(m["id"] == meeting_id for m in meetings.json()),
          "Gram Sabha meeting listed", str(meetings.status_code))

    if meeting_id:
        updated = api.call("PATCH", f"/sarpanch/gram-sabha/{meeting_id}", token=admin_token,
                           json={"status": "Completed", "decisions": "Approved water repair."})
        check(updated.status_code == 200 and updated.json().get("status") == "Completed",
              "Gram Sabha decisions recorded", str(updated.status_code))

    # 8. Exports (server data for CSV/print views)
    report = api.call("GET", "/sarpanch/reports/summary", token=admin_token)
    check(report.status_code == 200 and "executive_summary" in report.json(),
          "Report data for CSV / print-to-PDF", str(report.status_code))

    # 9. Role restrictions
    forbidden_households = api.call("GET", "/sarpanch/households", token=resident_token)
    check(forbidden_households.status_code == 403, "Resident blocked from /sarpanch/households", str(forbidden_households.status_code))

    forbidden_meetings = api.call("GET", "/sarpanch/gram-sabha", token=resident_token)
    check(forbidden_meetings.status_code == 403, "Resident blocked from /sarpanch/gram-sabha", str(forbidden_meetings.status_code))

    anonymous = api.call("GET", "/household/my")
    check(anonymous.status_code == 401, "Anonymous request rejected", str(anonymous.status_code))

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
