from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import func, or_
from typing import List, Dict, Any, Optional
from datetime import datetime

from ...core.database import get_db
from ...core.config import settings
from ...core.auth_deps import require_roles
from ...core.security import log_audit_event
from ...models.user import User, UserRole
from ...api.schemas import (
    PopulationAnalytics, WardAnalytics, DomainAnalytics,
    IssueResponse, RecommendationResponse, WardResponse,
    IssueUpdateRequest, GramSabhaMeetingCreate, GramSabhaMeetingUpdate,
    RecommendationStatusUpdate, UserActiveUpdate,
)
from ...api.serializers import household_to_dict, issue_to_dict
from ...services.analytics_service import AnalyticsService
from ...services.issue_service import IssueService
from ...services.decision_service import DecisionSupportService
from ...agents.orchestrator import MultiAgentOrchestrator
from ...models.ward import Ward
from ...models.household import Household, HouseholdType
from ...models.issue import Issue, IssueStatus, IssueCategory, IssuePriority
from ...models.issue_update import IssueUpdate
from ...models.recommendation import AIRecommendation, RecommendationStatus
from ...models.scheme import Scheme
from ...models.audit_log import AuditLog
from ...models.family_member import FamilyMember
from ...models.meeting import GramSabhaMeeting

router = APIRouter(
    dependencies=[Depends(require_roles([UserRole.SARPANCH, UserRole.PANCHAYAT_ADMIN, UserRole.SYSTEM_ADMIN]))]
)

ADMIN_ROLES = [UserRole.SARPANCH, UserRole.PANCHAYAT_ADMIN, UserRole.SYSTEM_ADMIN]

# Higher rank may manage lower ranks. Only a System Admin may touch a System Admin.
ROLE_RANK = {
    UserRole.FAMILY_HEAD: 1,
    UserRole.SARPANCH: 2,
    UserRole.PANCHAYAT_ADMIN: 3,
    UserRole.SYSTEM_ADMIN: 4,
}


def _like_pattern(value: str) -> str:
    """Build a contains-pattern with LIKE wildcards escaped (use escape='\\\\')."""
    escaped = value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def _to_household_type(value: str) -> HouseholdType:
    for member in HouseholdType:
        if member.value.lower() == value.strip().lower() or member.name.lower() == value.strip().lower():
            return member
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Invalid household type: {value}",
    )


def _to_issue_status(value: str) -> IssueStatus:
    for member in IssueStatus:
        if member.value.lower() == value.strip().lower() or member.name.lower() == value.strip().lower():
            return member
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Invalid issue status: {value}",
    )


def _to_issue_category(value: str) -> IssueCategory:
    for member in IssueCategory:
        if member.value.lower() == value.strip().lower() or member.name.lower() == value.strip().lower():
            return member
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Invalid issue category: {value}",
    )


def _to_issue_priority(value: str) -> IssuePriority:
    for member in IssuePriority:
        if member.value.lower() == value.strip().lower():
            return member
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Invalid issue priority: {value}",
    )


def _meeting_to_dict(meeting: GramSabhaMeeting) -> Dict[str, Any]:
    return {
        "id": meeting.id,
        "title": meeting.title,
        "meeting_date": meeting.meeting_date.isoformat() if meeting.meeting_date else None,
        "status": meeting.status,
        "agenda": meeting.agenda or [],
        "decisions": meeting.decisions,
        "action_items": meeting.action_items or [],
        "created_by": meeting.created_by,
        "created_at": meeting.created_at.isoformat() if meeting.created_at else None,
        "updated_at": meeting.updated_at.isoformat() if meeting.updated_at else None,
    }


@router.get("/dashboard/overview")
def get_dashboard_overview(db: Session = Depends(get_db)) -> Dict[str, Any]:
    """
    Sarpanch Dashboard Overview
    Returns population summary, issue summary, and key indicators
    """
    population_stats = AnalyticsService.get_population_summary(db)
    issue_stats = AnalyticsService.get_issue_statistics(db)
    ward_stats = AnalyticsService.get_ward_wise_analytics(db)

    return {
        "village_name": settings.VILLAGE_NAME,
        "district": settings.DISTRICT,
        "state": settings.STATE,
        "population_summary": population_stats,
        "issue_statistics": issue_stats,
        "ward_summary": ward_stats,
        "last_updated": datetime.utcnow().strftime("%Y-%m-%d")
    }


@router.get("/analytics/population", response_model=PopulationAnalytics)
def get_population_analytics(db: Session = Depends(get_db)):
    """Detailed population and demographic analytics"""
    return AnalyticsService.get_population_summary(db)


@router.get("/analytics/wards", response_model=List[WardAnalytics])
def get_ward_analytics(db: Session = Depends(get_db)):
    """Ward-wise breakdown of population and issues"""
    return AnalyticsService.get_ward_wise_analytics(db)


@router.get("/analytics/trends")
def get_issue_trends(days: int = Query(30, ge=7, le=180), db: Session = Depends(get_db)):
    """Daily grievance reporting trend for the last N days (real submission dates)."""
    return MultiAgentOrchestrator().get_trend_analysis(db, days=days)


@router.get("/wards", response_model=List[WardResponse])
def list_wards(db: Session = Depends(get_db)):
    """List all wards"""
    return db.query(Ward).all()


@router.get("/households")
def list_households(
    search: Optional[str] = None,
    ward_id: Optional[int] = None,
    household_type: Optional[str] = None,
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    """Search and filter household records for officials (personal contact data stays masked)."""
    query = db.query(Household).join(Ward, Household.ward_id == Ward.id)
    if search:
        term = _like_pattern(search.strip())
        query = query.filter(or_(
            Household.head_name.ilike(term, escape="\\"),
            Household.household_id.ilike(term, escape="\\"),
            Household.address.ilike(term, escape="\\"),
        ))
    if ward_id is not None:
        query = query.filter(Household.ward_id == ward_id)
    if household_type:
        query = query.filter(Household.household_type == _to_household_type(household_type))

    total = query.count()
    households = query.order_by(Household.created_at.desc()).offset(offset).limit(limit).all()

    open_counts = dict(
        db.query(Issue.household_id, func.count(Issue.id))
        .filter(Issue.status != IssueStatus.RESOLVED)
        .group_by(Issue.household_id)
        .all()
    )

    results = []
    for household in households:
        data = household_to_dict(household, include_private=True)
        data["open_issues"] = int(open_counts.get(household.id, 0))
        results.append(data)
    return results


@router.get("/households/{household_id}")
def get_household_detail(household_id: int, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Full household record with members and grievance history for officials."""
    household = db.query(Household).filter(Household.id == household_id).first()
    if not household:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Household not found")

    members = (
        db.query(FamilyMember)
        .filter(FamilyMember.household_id == household_id)
        .order_by(FamilyMember.id.asc())
        .all()
    )
    issues = (
        db.query(Issue)
        .filter(Issue.household_id == household_id)
        .order_by(Issue.created_at.desc())
        .all()
    )

    data = household_to_dict(household, include_private=True)
    data["members"] = [
        {
            "id": member.id,
            "full_name": member.full_name,
            "age": member.age,
            "gender": member.gender.value if member.gender else None,
            "relation_to_head": member.relation_to_head,
            "education_level": member.education_level.value if member.education_level else None,
            "occupation": member.occupation,
            "is_employed": member.is_employed,
            "is_student": member.is_student,
            "has_health_issues": member.has_health_issues,
            "created_at": member.created_at.isoformat() if member.created_at else None,
        }
        for member in members
    ]
    data["issues"] = [issue_to_dict(issue, household) for issue in issues]
    return data


@router.get("/issues/all", response_model=List[IssueResponse])
def get_all_issues(skip: int = 0, limit: int = 100, db: Session = Depends(get_db)):
    """List all reported issues across the village"""
    return IssueService.get_all_issues(db, skip, limit)


@router.get("/issues")
def search_issues(
    status_filter: Optional[str] = Query(None, alias="status"),
    category: Optional[str] = None,
    ward_id: Optional[int] = None,
    priority: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = Query(300, ge=1, le=1000),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    """Filterable grievance register with ward and household context."""
    query = db.query(Issue).join(Household, Issue.household_id == Household.id)
    if status_filter:
        query = query.filter(Issue.status == _to_issue_status(status_filter))
    if category:
        query = query.filter(Issue.category == _to_issue_category(category))
    if ward_id is not None:
        query = query.filter(Household.ward_id == ward_id)
    if priority:
        query = query.filter(Issue.priority == _to_issue_priority(priority))
    if search:
        term = _like_pattern(search.strip())
        query = query.filter(or_(
            Issue.title.ilike(term, escape="\\"),
            Issue.description.ilike(term, escape="\\"),
            Issue.issue_id.ilike(term, escape="\\"),
        ))

    issues = query.order_by(Issue.created_at.desc()).limit(limit).all()
    return [issue_to_dict(issue) for issue in issues]


@router.get("/issues/ward/{ward_id}", response_model=List[IssueResponse])
def get_issues_by_ward(ward_id: int, db: Session = Depends(get_db)):
    """Get all issues in a specific ward"""
    return IssueService.get_issues_by_ward(db, ward_id)


@router.get("/issues/category/{category}")
def get_issues_by_category(category: str, db: Session = Depends(get_db)):
    """Get issues by category (Water, Health, Education, etc.)"""
    return IssueService.get_issues_by_category(db, category)


@router.get("/issues/{issue_id}")
def get_issue_detail(issue_id: int, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Grievance detail with full status timeline and linked AI recommendation."""
    issue = db.query(Issue).filter(Issue.id == issue_id).first()
    if not issue:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Issue not found")

    data = issue_to_dict(issue)
    updates = (
        db.query(IssueUpdate)
        .filter(IssueUpdate.issue_id == issue_id)
        .order_by(IssueUpdate.created_at.asc(), IssueUpdate.id.asc())
        .all()
    )
    data["timeline"] = [
        {
            "id": update.id,
            "from_status": update.from_status,
            "to_status": update.to_status,
            "note": update.note,
            "actor_role": update.actor_role,
            "created_at": update.created_at.isoformat() if update.created_at else None,
        }
        for update in updates
    ]
    recommendation = (
        db.query(AIRecommendation)
        .filter(AIRecommendation.issue_id == issue_id)
        .order_by(AIRecommendation.created_at.desc())
        .first()
    )
    data["recommendation"] = None
    if recommendation:
        data["recommendation"] = {
            "id": recommendation.id,
            "recommendation_id": recommendation.recommendation_id,
            "priority_score": recommendation.priority_score,
            "recommendation_text": recommendation.recommendation_text,
            "evidence": recommendation.evidence,
            "suggested_schemes": recommendation.suggested_schemes,
            "status": recommendation.status.value,
            "estimated_cost": recommendation.estimated_cost,
            "estimated_timeline": recommendation.estimated_timeline,
            "created_at": recommendation.created_at.isoformat() if recommendation.created_at else None,
        }
    return data


@router.patch("/issues/{issue_id}")
def update_issue(
    issue_id: int,
    payload: IssueUpdateRequest,
    current_user: User = Depends(require_roles(ADMIN_ROLES)),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Advance a grievance through its lifecycle and record the action in the audit trail."""
    issue = db.query(Issue).filter(Issue.id == issue_id).first()
    if not issue:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Issue not found")

    old_status = issue.status.value if issue.status else None
    old_assignee = issue.assigned_to
    new_status_value = old_status
    note = payload.note.strip() if payload.note else None
    assignment_changed = False

    if payload.assigned_to is not None:
        new_assignee = payload.assigned_to.strip() or None
        assignment_changed = new_assignee != old_assignee
        issue.assigned_to = new_assignee

    if payload.status is not None:
        target = _to_issue_status(payload.status.value)
        new_status_value = target.value
        if target == IssueStatus.RESOLVED and not note:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A resolution note is required when an issue is marked Resolved.",
            )
        issue.status = target
        if target == IssueStatus.RESOLVED:
            issue.resolved_at = datetime.utcnow()
            issue.resolution_notes = note
        elif old_status == IssueStatus.RESOLVED.value:
            # Reopened: clear the stale resolution so residents do not see an old note.
            issue.resolved_at = None
            issue.resolution_notes = None

    if payload.status is None and not note and not assignment_changed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide a status, a note, or a new assignee.",
        )

    timeline_note = note
    if timeline_note is None and assignment_changed:
        timeline_note = (
            f"Assigned to {issue.assigned_to}" if issue.assigned_to else "Assignment removed"
        )

    if payload.status is not None or note or assignment_changed:
        db.add(IssueUpdate(
            issue_id=issue.id,
            actor_id=current_user.id,
            actor_role=current_user.role.value,
            from_status=old_status,
            to_status=new_status_value,
            note=timeline_note,
        ))

    db.commit()
    db.refresh(issue)

    log_audit_event(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        action="ISSUE_UPDATED",
        resource_type="Issue",
        resource_id=str(issue.id),
        details={
            "issue_id": issue.issue_id,
            "from_status": old_status,
            "to_status": new_status_value,
            "assigned_to": issue.assigned_to,
            "note_provided": bool(note),
        },
    )
    return issue_to_dict(issue)


@router.post("/ai/analyze")
def run_multi_agent_analysis(db: Session = Depends(get_db)) -> Dict[str, Any]:
    """
    Run Multi-Agent AI Analysis on Village Data
    Executes all specialized domain agents and returns prioritized findings
    """
    orchestrator = MultiAgentOrchestrator()
    context = {"expected_population": 8000}  # Can be configured
    analysis_result = orchestrator.run_analysis(db, context)
    return analysis_result


@router.post("/ai/recommendations/generate")
def generate_ai_recommendations(db: Session = Depends(get_db)):
    """
    Generate AI recommendations for all pending issues
    Uses Multi-Agent analysis + RAG scheme matching
    """
    recommendations = DecisionSupportService.generate_recommendations_for_all_issues(db)
    return {
        "message": f"Generated {len(recommendations)} new recommendations",
        "recommendations_created": len(recommendations)
    }


@router.get("/ai/recommendations")
def get_recommendations_summary(db: Session = Depends(get_db)):
    """Get all AI recommendations with priority scores and evidence"""
    return DecisionSupportService.get_recommendations_summary(db)


@router.patch("/ai/recommendations/{recommendation_id}")
def update_recommendation_status(
    recommendation_id: int,
    payload: RecommendationStatusUpdate,
    current_user: User = Depends(require_roles(ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    """Track the decision state of a recommendation (review, approve, implement, reject)."""
    recommendation = (
        db.query(AIRecommendation).filter(AIRecommendation.id == recommendation_id).first()
    )
    if not recommendation:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recommendation not found")

    target = None
    for member in RecommendationStatus:
        if member.value.lower() == payload.status.strip().lower():
            target = member
            break
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid recommendation status: {payload.status}",
        )

    recommendation.status = target
    if target in (RecommendationStatus.APPROVED, RecommendationStatus.REJECTED, RecommendationStatus.IMPLEMENTED):
        recommendation.reviewed_at = datetime.utcnow()
    db.commit()

    log_audit_event(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        action="RECOMMENDATION_STATUS_UPDATED",
        resource_type="AIRecommendation",
        resource_id=str(recommendation.id),
        details={"status": target.value},
    )
    return {
        "id": recommendation.id,
        "recommendation_id": recommendation.recommendation_id,
        "status": recommendation.status.value,
    }


@router.get("/activity")
def get_recent_activity(
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Recent administrative activity from the audit log plus new grievances."""
    logs = db.query(AuditLog).order_by(AuditLog.timestamp.desc()).limit(limit).all()
    recent_issues = db.query(Issue).order_by(Issue.created_at.desc()).limit(limit).all()

    return {
        "audit_events": [
            {
                "id": log.id,
                "action": log.action,
                "actor_id": log.actor_id,
                "actor_role": log.actor_role,
                "resource_type": log.resource_type,
                "resource_id": log.resource_id,
                "details": log.details,
                "timestamp": log.timestamp.isoformat() if log.timestamp else None,
            }
            for log in logs
        ],
        "recent_issues": [issue_to_dict(issue) for issue in recent_issues],
    }


@router.get("/search")
def global_search(
    q: str = Query(..., min_length=2),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Search households, grievances and schemes by keyword."""
    term = _like_pattern(q.strip())
    households = (
        db.query(Household)
        .filter(or_(
            Household.head_name.ilike(term, escape="\\"),
            Household.household_id.ilike(term, escape="\\"),
            Household.address.ilike(term, escape="\\"),
        ))
        .limit(5)
        .all()
    )
    issues = (
        db.query(Issue)
        .filter(or_(
            Issue.title.ilike(term, escape="\\"),
            Issue.issue_id.ilike(term, escape="\\"),
            Issue.description.ilike(term, escape="\\"),
        ))
        .limit(5)
        .all()
    )
    schemes = (
        db.query(Scheme)
        .filter(or_(
            Scheme.name.ilike(term, escape="\\"),
            Scheme.description.ilike(term, escape="\\"),
        ))
        .limit(5)
        .all()
    )
    return {
        "households": [
            {"id": h.id, "household_id": h.household_id, "head_name": h.head_name}
            for h in households
        ],
        "issues": [
            {"id": i.id, "issue_id": i.issue_id, "title": i.title, "status": i.status.value}
            for i in issues
        ],
        "schemes": [
            {"id": s.id, "scheme_id": s.scheme_id, "name": s.name}
            for s in schemes
        ],
    }


@router.get("/users")
def list_users(db: Session = Depends(get_db)) -> List[Dict[str, Any]]:
    """List platform accounts for role administration (no password or PII beyond account identity)."""
    users = db.query(User).order_by(User.created_at.asc()).all()
    return [
        {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role.value,
            "is_active": user.is_active,
            "preferred_language": user.preferred_language,
            "created_at": user.created_at.isoformat() if user.created_at else None,
            "last_login": user.last_login.isoformat() if user.last_login else None,
        }
        for user in users
    ]


@router.patch("/users/{user_id}/active")
def set_user_active(
    user_id: int,
    payload: UserActiveUpdate,
    current_user: User = Depends(require_roles(ADMIN_ROLES)),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Enable or disable a platform account. Administrators cannot disable themselves."""
    if user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot change the active state of your own account.",
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if user.role == UserRole.SYSTEM_ADMIN and current_user.role != UserRole.SYSTEM_ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a System Admin can change a System Admin account.",
        )
    if ROLE_RANK.get(current_user.role, 0) < ROLE_RANK.get(user.role, 0):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot change an account with a higher role.",
        )

    if not payload.is_active and user.role == UserRole.SYSTEM_ADMIN:
        # Lock every System Admin row in a fixed order, then recount. This keeps
        # two concurrent deactivations from removing the last active admin.
        admins = (
            db.query(User)
            .filter(User.role == UserRole.SYSTEM_ADMIN)
            .order_by(User.id.asc())
            .with_for_update()
            .all()
        )
        target = next((admin for admin in admins if admin.id == user.id), None)
        if target is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        if not any(admin.is_active and admin.id != target.id for admin in admins):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="At least one active System Admin must remain.",
            )
        target.is_active = False
        user = target
    else:
        user = db.query(User).filter(User.id == user_id).with_for_update().first()
        user.is_active = payload.is_active

    db.commit()

    log_audit_event(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        action="USER_ACTIVE_STATE_CHANGED",
        resource_type="User",
        resource_id=str(user.id),
        details={"is_active": payload.is_active, "username": user.username},
    )
    return {"id": user.id, "username": user.username, "is_active": user.is_active}


@router.get("/gram-sabha")
def list_meetings(db: Session = Depends(get_db)) -> List[Dict[str, Any]]:
    """List Gram Sabha meetings, newest first."""
    meetings = db.query(GramSabhaMeeting).order_by(GramSabhaMeeting.meeting_date.desc()).all()
    return [_meeting_to_dict(meeting) for meeting in meetings]


@router.post("/gram-sabha", status_code=status.HTTP_201_CREATED)
def create_meeting(
    payload: GramSabhaMeetingCreate,
    current_user: User = Depends(require_roles(ADMIN_ROLES)),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Create a Gram Sabha meeting with an agenda."""
    meeting = GramSabhaMeeting(
        title=payload.title.strip(),
        meeting_date=payload.meeting_date,
        agenda=[item for item in payload.agenda if item.strip()],
        decisions=payload.decisions,
        action_items=payload.action_items or [],
        status="Scheduled",
        created_by=current_user.id,
    )
    db.add(meeting)
    db.commit()
    db.refresh(meeting)

    log_audit_event(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        action="GRAM_SABHA_CREATED",
        resource_type="GramSabhaMeeting",
        resource_id=str(meeting.id),
        details={"title": meeting.title, "meeting_date": meeting.meeting_date.isoformat()},
    )
    return _meeting_to_dict(meeting)


@router.patch("/gram-sabha/{meeting_id}")
def update_meeting(
    meeting_id: int,
    payload: GramSabhaMeetingUpdate,
    current_user: User = Depends(require_roles(ADMIN_ROLES)),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Record decisions and action items, or close a Gram Sabha meeting."""
    meeting = db.query(GramSabhaMeeting).filter(GramSabhaMeeting.id == meeting_id).first()
    if not meeting:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Meeting not found")

    if payload.title is not None:
        meeting.title = payload.title.strip()
    if payload.meeting_date is not None:
        meeting.meeting_date = payload.meeting_date
    if payload.status is not None:
        meeting.status = payload.status
    if payload.agenda is not None:
        meeting.agenda = [item for item in payload.agenda if item.strip()]
    if payload.decisions is not None:
        meeting.decisions = payload.decisions
    if payload.action_items is not None:
        meeting.action_items = payload.action_items

    db.commit()
    db.refresh(meeting)

    log_audit_event(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        action="GRAM_SABHA_UPDATED",
        resource_type="GramSabhaMeeting",
        resource_id=str(meeting.id),
        details={"status": meeting.status},
    )
    return _meeting_to_dict(meeting)


@router.get("/reports/summary")
def generate_panchayat_report(db: Session = Depends(get_db)) -> Dict[str, Any]:
    """
    Generate comprehensive Panchayat meeting report
    Includes all analytics, top issues, and AI recommendations
    """
    population = AnalyticsService.get_population_summary(db)
    issues = AnalyticsService.get_issue_statistics(db)
    recommendations = DecisionSupportService.get_recommendations_summary(db)

    return {
        "report_title": "Gram Panchayat Development Report",
        "generated_on": datetime.utcnow().strftime("%Y-%m-%d"),
        "village": settings.VILLAGE_NAME,
        "population_statistics": population,
        "issue_statistics": issues,
        "ai_recommendations": recommendations,
        "executive_summary": (
            f"Total registered population: {population['total_population']}, "
            f"Total households: {population['total_households']}. "
            f"Active issues: {issues['total_issues']}. "
            f"High-priority AI recommendations: {recommendations['high_priority_count']}."
        )
    }
