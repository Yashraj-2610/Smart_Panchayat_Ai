from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, selectinload
from sqlalchemy import or_, func
from typing import List
from ...core.database import get_db
from ...core.auth_deps import get_current_active_user
from ...models.user import User, UserRole
from ...models.household import Household
from ...models.issue import Issue
from ...models.issue_update import IssueUpdate
from ...models.ward import Ward
from ...api.schemas import (
    HouseholdCreate, HouseholdResponse, HouseholdUpdate,
    FamilyMemberCreate, FamilyMemberResponse,
    IssueCreate, IssueResponse
)
from ...api.serializers import issue_to_dict
from ...services.household_service import HouseholdService
from ...services.issue_service import IssueService

router = APIRouter()

PRIVILEGED_ROLES = {UserRole.SARPANCH, UserRole.PANCHAYAT_ADMIN, UserRole.SYSTEM_ADMIN}


def _verify_household_access(household: Household, current_user: User):
    """Ensure citizens can only access/modify their own household; officials can access any."""
    if current_user.role in PRIVILEGED_ROLES:
        return
    if household.owner_user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. You can only access or modify your own household."
        )


def _owned_household_ids(db: Session, user_id: int) -> List[int]:
    rows = db.query(Household.id).filter(Household.owner_user_id == user_id).all()
    return [row[0] for row in rows]


@router.post("/register", response_model=HouseholdResponse, status_code=status.HTTP_201_CREATED)
def register_household(
    household_in: HouseholdCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Register a new household owned by the authenticated user"""
    return HouseholdService.create_household(db, household_in, owner_user_id=current_user.id)


@router.get("/my", response_model=List[HouseholdResponse])
def get_my_households(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """List households owned by the authenticated user"""
    return HouseholdService.get_households_by_owner(db, current_user.id)


@router.get("/wards")
def list_wards_for_residents(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    """Ward list needed to register a household (safe public reference data)."""
    wards = db.query(Ward).order_by(Ward.ward_number.asc()).all()
    return [
        {"id": ward.id, "ward_number": ward.ward_number, "ward_name": ward.ward_name}
        for ward in wards
    ]


@router.get("/my/issues")
def get_my_issues(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """List every grievance submitted from the authenticated user's households."""
    household_ids = _owned_household_ids(db, current_user.id)
    if not household_ids:
        return []
    issues = (
        db.query(Issue)
        .options(selectinload(Issue.updates))
        .filter(Issue.household_id.in_(household_ids))
        .order_by(Issue.created_at.desc())
        .limit(200)
        .all()
    )
    return [issue_to_dict(issue, include_timeline=True) for issue in issues]


@router.get("/my/notifications")
def get_my_notifications(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """In-app notifications derived from real grievance events on the user's households."""
    household_ids = _owned_household_ids(db, current_user.id)
    if not household_ids:
        return []

    issues = (
        db.query(Issue)
        .filter(Issue.household_id.in_(household_ids))
        .order_by(Issue.created_at.desc())
        .limit(50)
        .all()
    )
    issue_map = {issue.id: issue for issue in issues}
    if not issue_map:
        return []

    notifications = []
    for issue in issues:
        notifications.append({
            "id": f"issue-{issue.id}-created",
            "kind": "submitted",
            "title": f"Grievance {issue.issue_id} received",
            "body": issue.title,
            "issue_db_id": issue.id,
            "issue_id": issue.issue_id,
            "created_at": issue.created_at.isoformat() if issue.created_at else None,
        })

    updates = (
        db.query(IssueUpdate)
        .filter(IssueUpdate.issue_id.in_(list(issue_map.keys())))
        .order_by(IssueUpdate.created_at.desc())
        .limit(50)
        .all()
    )
    for update in updates:
        issue = issue_map.get(update.issue_id)
        if not issue:
            continue
        if update.to_status and update.to_status != update.from_status:
            title = f"Grievance {issue.issue_id} is now {update.to_status}"
        else:
            title = f"Update on grievance {issue.issue_id}"
        notifications.append({
            "id": f"issue-{issue.id}-update-{update.id}",
            "kind": "status",
            "title": title,
            "body": update.note or issue.title,
            "issue_db_id": issue.id,
            "issue_id": issue.issue_id,
            "created_at": update.created_at.isoformat() if update.created_at else None,
        })

    notifications.sort(key=lambda item: item["created_at"] or "", reverse=True)
    return notifications[:30]


@router.get("/code/{hh_code}", response_model=HouseholdResponse)
def get_household_by_code(
    hh_code: str,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get household details by unique Household ID (owner or Panchayat official only)"""
    household = HouseholdService.get_household_by_hh_id(db, hh_code)
    _verify_household_access(household, current_user)
    return household


@router.get("/{household_id}", response_model=HouseholdResponse)
def get_household(
    household_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get household details by database ID (owner or Panchayat official only)"""
    household = HouseholdService.get_household_by_id(db, household_id)
    _verify_household_access(household, current_user)
    return household


@router.patch("/{household_id}", response_model=HouseholdResponse)
def update_household(
    household_id: int,
    household_in: HouseholdUpdate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Update contact, address or income details for an owned household."""
    household = HouseholdService.get_household_by_id(db, household_id)
    _verify_household_access(household, current_user)
    return HouseholdService.update_household(db, household_id, household_in)


@router.post("/{household_id}/members", response_model=FamilyMemberResponse, status_code=status.HTTP_201_CREATED)
def add_family_member(
    household_id: int,
    member_in: FamilyMemberCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Add a family member to the household (owner or Panchayat official only)"""
    household = HouseholdService.get_household_by_id(db, household_id)
    _verify_household_access(household, current_user)
    return HouseholdService.add_family_member(db, household_id, member_in)


@router.get("/{household_id}/members", response_model=List[FamilyMemberResponse])
def get_family_members(
    household_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """List all family members of a household (owner or Panchayat official only)"""
    household = HouseholdService.get_household_by_id(db, household_id)
    _verify_household_access(household, current_user)
    return HouseholdService.list_household_members(db, household_id)


@router.get("/{household_id}/issues")
def get_household_issues(
    household_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """List grievances raised from a household (owner or Panchayat official only)."""
    household = HouseholdService.get_household_by_id(db, household_id)
    _verify_household_access(household, current_user)
    issues = (
        db.query(Issue)
        .options(selectinload(Issue.updates))
        .filter(Issue.household_id == household_id)
        .order_by(Issue.created_at.desc())
        .all()
    )
    return [issue_to_dict(issue, household, include_timeline=True) for issue in issues]


@router.post("/{household_id}/issues", response_model=IssueResponse, status_code=status.HTTP_201_CREATED)
def report_issue(
    household_id: int,
    issue_in: IssueCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Report a village / service problem from household (owner or Panchayat official only)"""
    household = HouseholdService.get_household_by_id(db, household_id)
    _verify_household_access(household, current_user)
    issue = IssueService.create_issue(db, household_id, issue_in)
    db.add(IssueUpdate(
        issue_id=issue.id,
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        from_status=None,
        to_status=issue.status.value,
        note="Grievance submitted by resident.",
    ))
    db.commit()
    return issue
