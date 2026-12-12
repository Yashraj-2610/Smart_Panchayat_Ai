from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List
from ...core.database import get_db
from ...core.auth_deps import get_current_active_user
from ...models.user import User, UserRole
from ...models.household import Household
from ...api.schemas import (
    HouseholdCreate, HouseholdResponse, HouseholdUpdate,
    FamilyMemberCreate, FamilyMemberResponse,
    IssueCreate, IssueResponse
)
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
    return IssueService.create_issue(db, household_id, issue_in)
