from typing import Optional
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import ActivityLog, User
from app.security import require_admin

router = APIRouter(prefix="/api/activity", tags=["activity"])


@router.get("")
def list_activity(
    event: Optional[str] = None,
    userId: Optional[int] = None,
    search: Optional[str] = None,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    q = db.query(ActivityLog)
    if event and event != "all":
        q = q.filter(ActivityLog.event_type == event)
    if userId:
        q = q.filter(ActivityLog.user_id == userId)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter((ActivityLog.details.ilike(like)) | (ActivityLog.user_name.ilike(like)))
    rows = q.order_by(ActivityLog.created_at.desc()).limit(200).all()
    return [
        {
            "id": r.id,
            "user_id": r.user_id,
            "user_name": r.user_name,
            "user_email": r.user_email,
            "event_type": r.event_type,
            "details": r.details,
            "ip_address": r.ip_address,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]
