from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import User
from app.security import get_allowed_workflow_ids, get_current_user
from app.services.metrics_service import compute_dashboard_metrics

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("/metrics")
def dashboard_metrics(
    workflowId: Optional[str] = Query(default=None),
    range_param: str = Query(default="7d", alias="range"),
    role: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed = get_allowed_workflow_ids(current_user, db)
    return compute_dashboard_metrics(db, allowed, workflow_id=workflowId, range_str=range_param, engineer_filter=role)
