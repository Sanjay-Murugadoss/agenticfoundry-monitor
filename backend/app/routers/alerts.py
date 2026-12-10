from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Alert, User
from app.schemas import AlertActionRequest
from app.security import get_client_ip, get_current_user, log_activity

router = APIRouter(prefix="/api/alerts", tags=["alerts"])


@router.get("")
def list_alerts(_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Alert).order_by(Alert.created_at.desc()).limit(100).all()
    return [
        {
            "id": a.id,
            "alert_type": a.alert_type,
            "severity": a.severity,
            "workflow_id": a.workflow_id,
            "execution_id": a.execution_id,
            "title": a.title,
            "message": a.message,
            "status": a.status,
            "created_at": a.created_at.isoformat() if a.created_at else None,
            "resolved_at": a.resolved_at.isoformat() if a.resolved_at else None,
        }
        for a in rows
    ]


@router.patch("/{alert_id}")
def update_alert(
    alert_id: int,
    body: AlertActionRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    a = db.query(Alert).filter(Alert.id == alert_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Alert not found")
    if body.action == "acknowledge":
        a.status = "acknowledged"
    elif body.action == "resolve":
        a.status = "resolved"
        a.resolved_at = datetime.now(timezone.utc)
    else:
        raise HTTPException(status_code=400, detail="Invalid action")
    db.commit()
    log_activity(db, "alert_action", f"{body.action} alert #{a.id}", user=current_user, ip_address=get_client_ip(request))
    return {"ok": True, "status": a.status}
