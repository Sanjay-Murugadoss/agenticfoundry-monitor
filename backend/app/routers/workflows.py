import json
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import RunPreset, User, Workflow
from app.schemas import CreatePresetRequest, RunWorkflowRequest
from app.security import (
    assert_workflow_access,
    get_allowed_workflow_ids,
    get_client_ip,
    get_current_user,
    log_activity,
)
from app.services.event_bus import event_bus
from app.services.n8n_client import N8NClient
from app.services.sync_service import get_app_setting, sync_from_n8n

router = APIRouter(tags=["workflows"])


@router.get("/api/workflows")
def list_workflows(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.query(Workflow)
    allowed = get_allowed_workflow_ids(current_user, db)
    if allowed is not None:
        if not allowed:
            return []
        q = q.filter(Workflow.id.in_(allowed))
    workflows = q.order_by(Workflow.is_default.desc(), Workflow.name.asc()).all()
    return [
        {
            "id": w.id,
            "name": w.name,
            "active": w.active,
            "is_default": w.is_default,
            "synced_at": w.synced_at.isoformat() if w.synced_at else None,
        }
        for w in workflows
    ]


@router.post("/api/sync")
async def trigger_sync(_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return await sync_from_n8n(db)


@router.post("/api/workflows/run")
async def run_workflow(
    body: RunWorkflowRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if body.workflow_id:
        assert_workflow_access(current_user, body.workflow_id, db)

    setting = get_app_setting(db)
    client = N8NClient(
        setting.n8n_base_url,
        setting.n8n_api_key,
        setting.n8n_webhook_url,
        setting.n8n_webhook_secret,
    )
    await event_bus.publish("execution_started", {"workflow_id": body.workflow_id, "mode": body.mode})
    try:
        result = await client.trigger_webhook(body.payload)
        log_activity(
            db,
            "run_started",
            f"Triggered workflow ({body.mode})",
            user=current_user,
            ip_address=get_client_ip(request),
        )
        await event_bus.publish("execution_finished", {"workflow_id": body.workflow_id, "ok": True})
        return {"ok": True, "output": result}
    except Exception as exc:
        await event_bus.publish("execution_finished", {"workflow_id": body.workflow_id, "ok": False})
        raise HTTPException(status_code=502, detail=f"Webhook trigger failed: {str(exc)}")


@router.get("/api/presets")
def list_presets(
    workflowId: str | None = None,
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(RunPreset)
    if workflowId:
        q = q.filter((RunPreset.workflow_id == workflowId) | (RunPreset.workflow_id.is_(None)))
    rows = q.order_by(RunPreset.created_at.desc()).all()
    return [
        {
            "id": p.id,
            "workflow_id": p.workflow_id,
            "name": p.name,
            "mode": p.mode,
            "payload": json.loads(p.payload_json or "{}"),
            "created_at": p.created_at.isoformat() if p.created_at else None,
        }
        for p in rows
    ]


@router.post("/api/presets", status_code=201)
def create_preset(
    body: CreatePresetRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    p = RunPreset(
        workflow_id=body.workflow_id,
        name=body.name.strip(),
        mode=body.mode,
        payload_json=json.dumps(body.payload),
        created_by_user_id=current_user.id,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    return {
        "id": p.id,
        "workflow_id": p.workflow_id,
        "name": p.name,
        "mode": p.mode,
        "payload": body.payload,
    }


@router.delete("/api/presets/{preset_id}")
def delete_preset(
    preset_id: int,
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    p = db.query(RunPreset).filter(RunPreset.id == preset_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Preset not found")
    db.delete(p)
    db.commit()
    return {"ok": True}
