from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import User, Workflow, WorkflowAccess
from app.schemas import UpdateAccessRequest
from app.security import get_client_ip, log_activity, require_admin

router = APIRouter(prefix="/api/access", tags=["access"])


@router.get("/{workflow_id}")
def get_workflow_access(workflow_id: str, _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    wf = db.query(Workflow).filter(Workflow.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found")
    rows = db.query(WorkflowAccess.user_id).filter(WorkflowAccess.workflow_id == workflow_id).all()
    return {"workflow_id": workflow_id, "is_default": wf.is_default, "user_ids": [r[0] for r in rows]}


@router.put("/{workflow_id}")
def update_workflow_access(
    workflow_id: str,
    body: UpdateAccessRequest,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    wf = db.query(Workflow).filter(Workflow.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found")

    if body.is_default is not None:
        if body.is_default:
            db.query(Workflow).update({Workflow.is_default: False})
        wf.is_default = body.is_default

    db.query(WorkflowAccess).filter(WorkflowAccess.workflow_id == workflow_id).delete()
    for uid in set(body.user_ids):
        db.add(WorkflowAccess(user_id=uid, workflow_id=workflow_id))
    db.commit()
    log_activity(
        db,
        "admin_change",
        f"Updated access for workflow {wf.name}",
        user=admin,
        ip_address=get_client_ip(request),
    )
    return {"ok": True}
