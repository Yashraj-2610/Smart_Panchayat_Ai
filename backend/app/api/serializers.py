"""Shared response serializers for composed read models."""

from datetime import datetime
from typing import Any, Dict, Optional

from ..models.household import Household
from ..models.issue import Issue


def _iso(value) -> Optional[str]:
    return value.isoformat() if value else None


def household_to_dict(household: Household, include_private: bool = False) -> Dict[str, Any]:
    ward = getattr(household, "ward", None)
    data: Dict[str, Any] = {
        "id": household.id,
        "household_id": household.household_id,
        "head_name": household.head_name,
        "head_age": household.head_age,
        "head_gender": household.head_gender,
        "head_occupation": household.head_occupation,
        "address": household.address,
        "ward_id": household.ward_id,
        "ward_number": ward.ward_number if ward else None,
        "ward_name": ward.ward_name if ward else None,
        "household_type": household.household_type.value if household.household_type else None,
        "total_members": household.total_members,
        "owner_user_id": household.owner_user_id,
        "created_at": _iso(household.created_at),
    }
    if include_private:
        # Contact details are shown masked to officials; never expose full PII.
        contact = household.contact_number or ""
        data["contact_masked"] = (
            f"{contact[:3]}****{contact[-3:]}" if len(contact) >= 7 else "Not provided"
        )
        data["has_contact"] = bool(contact)
    return data


def issue_to_dict(
    issue: Issue,
    household: Optional[Household] = None,
    include_timeline: bool = False,
) -> Dict[str, Any]:
    hh = household or getattr(issue, "household", None)
    ward = getattr(hh, "ward", None) if hh else None
    data = {
        "id": issue.id,
        "issue_id": issue.issue_id,
        "household_id": issue.household_id,
        "household_code": hh.household_id if hh else None,
        "household_head": hh.head_name if hh else None,
        "ward_id": hh.ward_id if hh else None,
        "ward_number": ward.ward_number if ward else None,
        "ward_name": ward.ward_name if ward else None,
        "category": issue.category.value if issue.category else None,
        "title": issue.title,
        "description": issue.description,
        "status": issue.status.value if issue.status else None,
        "priority": issue.priority.value if issue.priority else None,
        "affected_count": issue.affected_count,
        "language": issue.language,
        "assigned_to": getattr(issue, "assigned_to", None),
        "resolution_notes": getattr(issue, "resolution_notes", None),
        "created_at": _iso(issue.created_at),
        "updated_at": _iso(issue.updated_at),
        "resolved_at": _iso(issue.resolved_at),
    }
    if include_timeline:
        updates = sorted(
            getattr(issue, "updates", []) or [],
            key=lambda update: (update.created_at or datetime.min, update.id or 0),
        )
        data["timeline"] = [
            {
                "id": update.id,
                "from_status": update.from_status,
                "to_status": update.to_status,
                "note": update.note,
                "actor_role": update.actor_role,
                "created_at": _iso(update.created_at),
            }
            for update in updates
        ]
    return data
