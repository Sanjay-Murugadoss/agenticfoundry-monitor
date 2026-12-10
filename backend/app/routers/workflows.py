import hmac
import json
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Execution, RunPreset, User, Workflow
from app.schemas import CreatePresetRequest, RunWorkflowRequest
from app.security import (
    assert_workflow_access,
    get_allowed_workflow_ids,
    get_client_ip,
    get_current_user,
    log_activity,
)
from app.services.anomaly_service import dispatch_alert_webhook, evaluate_anomalies
from app.services.cost_service import calculate_cost_usd, get_model_pricing
from app.services.event_bus import event_bus
from app.services.n8n_client import N8NClient
from app.services.parser import _extract_tokens_from_obj, parse_iso_datetime
from app.services.sync_service import get_app_setting, sync_from_n8n

router = APIRouter(tags=["workflows"])


def _resolve_workflow(db: Session, workflow_id: Optional[str], setting_webhook_url: str) -> Workflow:
    if workflow_id:
        wf = db.query(Workflow).filter(Workflow.id == workflow_id).first()
        if wf:
            return wf
    wf = db.query(Workflow).filter(Workflow.is_default.is_(True)).first() or db.query(Workflow).first()
    if wf:
        return wf
    slug = (setting_webhook_url or "").rstrip("/").split("/")[-1] or "smart-support-ticket"
    wf = Workflow(
        id=workflow_id or "ijcMebTqkAFHkzd9",
        name="AgenticFoundry - Smart Support & Automation",
        active=True,
        webhook_path=slug,
        is_default=True,
    )
    db.add(wf)
    db.commit()
    db.refresh(wf)
    return wf


def _build_synthetic_timeline(duration_ms: int, status: str, prompt_t: int, comp_t: int, total_t: int, output: Any) -> list[dict[str, Any]]:
    d1 = max(1, int(duration_ms * 0.1))
    d2 = max(1, int(duration_ms * 0.65))
    d3 = max(1, int(duration_ms * 0.15))
    d4 = max(1, duration_ms - d1 - d2 - d3)
    preview = json.dumps(output)[:4096] if output is not None else ""
    return [
        {
            "nodeName": "Receive Webhook Request",
            "startOffsetMs": 0,
            "executionTimeMs": d1,
            "status": "success",
            "promptTokens": 0,
            "completionTokens": 0,
            "totalTokens": 0,
            "outputPreview": "",
            "error": None,
        },
        {
            "nodeName": "Authenticate, Validate & Classify",
            "startOffsetMs": d1,
            "executionTimeMs": d2,
            "status": status,
            "promptTokens": prompt_t,
            "completionTokens": comp_t,
            "totalTokens": total_t,
            "outputPreview": preview,
            "error": None if status == "success" else "Execution returned error",
        },
        {
            "nodeName": "Decision Gate",
            "startOffsetMs": d1 + d2,
            "executionTimeMs": d3,
            "status": status,
            "promptTokens": 0,
            "completionTokens": 0,
            "totalTokens": 0,
            "outputPreview": "",
            "error": None,
        },
        {
            "nodeName": "Respond to Webhook",
            "startOffsetMs": d1 + d2 + d3,
            "executionTimeMs": d4,
            "status": status,
            "promptTokens": 0,
            "completionTokens": 0,
            "totalTokens": 0,
            "outputPreview": preview,
            "error": None,
        },
    ]


async def _record_webhook_execution(
    db: Session,
    wf: Workflow,
    status_str: str,
    duration_ms: int,
    input_payload: Any,
    output_payload: Any,
    triggered_by: Optional[User] = None,
    execution_id: Optional[str] = None,
    error_message: Optional[str] = None,
    explicit_timeline: Optional[list[dict[str, Any]]] = None,
) -> Execution:
    setting = get_app_setting(db)
    model_name, p_price, c_price = get_model_pricing(db)

    p_tok, c_tok, t_tok = _extract_tokens_from_obj(output_payload or {})
    if t_tok == 0 and (p_tok or c_tok):
        t_tok = p_tok + c_tok
    cost_usd = calculate_cost_usd(p_tok, c_tok, p_price, c_price)

    exec_meta = output_payload.get("execution") if isinstance(output_payload, dict) and isinstance(output_payload.get("execution"), dict) else {}
    ex_id = str(
        execution_id
        or exec_meta.get("executionId")
        or (output_payload.get("executionId") if isinstance(output_payload, dict) else None)
        or f"wh-{uuid.uuid4().hex[:10]}"
    )

    if isinstance(output_payload, dict) and output_payload.get("success") is False:
        status_str = "error"
        if not error_message:
            error_message = str(output_payload.get("message") or output_payload.get("error") or "Workflow returned success=false")

    effective_duration_ms = int(exec_meta.get("durationMs") or duration_ms)
    wf_name = str(exec_meta.get("workflowName") or wf.name)
    now = datetime.now(timezone.utc)
    started_dt = parse_iso_datetime(exec_meta.get("startedAt")) or now
    stopped_dt = parse_iso_datetime(exec_meta.get("completedAt")) or now

    timeline = explicit_timeline
    if not timeline and isinstance(output_payload, dict) and isinstance(output_payload.get("nodeTimeline"), list):
        timeline = output_payload.get("nodeTimeline")
    if not timeline:
        timeline = _build_synthetic_timeline(effective_duration_ms, status_str, p_tok, c_tok, t_tok, output_payload)

    existing = db.query(Execution).filter(Execution.id == ex_id).first()
    if existing:
        existing.workflow_name = wf_name
        existing.status = status_str
        existing.started_at = started_dt
        existing.stopped_at = stopped_dt
        existing.duration_ms = effective_duration_ms
        existing.prompt_tokens = p_tok
        existing.completion_tokens = c_tok
        existing.total_tokens = t_tok
        existing.estimated_cost_usd = cost_usd
        existing.model_name = model_name
        existing.final_output_json = json.dumps(output_payload) if output_payload is not None else None
        existing.node_timeline_json = json.dumps(timeline)
        existing.error_message = error_message
        existing.has_full_data = True
        existing.synced_at = now
        ex = existing
    else:
        ex = Execution(
            id=ex_id,
            workflow_id=wf.id,
            workflow_name=wf_name,
            status=status_str,
            mode="webhook",
            started_at=started_dt,
            stopped_at=stopped_dt,
            duration_ms=effective_duration_ms,
            prompt_tokens=p_tok,
            completion_tokens=c_tok,
            total_tokens=t_tok,
            estimated_cost_usd=cost_usd,
            model_name=model_name,
            triggered_by_user_id=triggered_by.id if triggered_by else None,
            triggered_by_name=triggered_by.name if triggered_by else "webhook",
            input_payload_json=json.dumps(input_payload) if input_payload is not None else None,
            final_output_json=json.dumps(output_payload) if output_payload is not None else None,
            node_timeline_json=json.dumps(timeline),
            error_message=error_message,
            has_full_data=True,
            synced_at=now,
        )
        db.add(ex)

    setting.last_sync_at = now
    setting.last_sync_status = "ok"
    setting.last_sync_error = None
    db.commit()
    db.refresh(ex)

    new_alerts = evaluate_anomalies(db, setting)
    for alert in new_alerts:
        await dispatch_alert_webhook(setting.alert_webhook_url, alert)
        await event_bus.publish("alert_created", {"id": alert.id, "title": alert.title, "severity": alert.severity})

    await event_bus.publish("execution_finished", {"workflow_id": wf.id, "execution_id": ex.id, "ok": status_str == "success"})
    return ex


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
    wf = _resolve_workflow(db, body.workflow_id, setting.n8n_webhook_url)
    client = N8NClient(
        setting.n8n_base_url,
        setting.n8n_api_key,
        setting.n8n_webhook_url,
        setting.n8n_webhook_secret,
    )
    await event_bus.publish("execution_started", {"workflow_id": wf.id, "mode": body.mode})
    t0 = time.perf_counter()
    try:
        result = await client.trigger_webhook(body.payload)
        duration_ms = max(1, int((time.perf_counter() - t0) * 1000))
        ex = await _record_webhook_execution(
            db,
            wf=wf,
            status_str="success",
            duration_ms=duration_ms,
            input_payload=body.payload,
            output_payload=result,
            triggered_by=current_user,
        )
        log_activity(
            db,
            "run_started",
            f"Triggered workflow {wf.name} ({body.mode}) -> #{ex.id}",
            user=current_user,
            ip_address=get_client_ip(request),
        )
        return {"ok": True, "executionId": ex.id, "durationMs": duration_ms, "output": result}
    except Exception as exc:
        duration_ms = max(1, int((time.perf_counter() - t0) * 1000))
        await _record_webhook_execution(
            db,
            wf=wf,
            status_str="error",
            duration_ms=duration_ms,
            input_payload=body.payload,
            output_payload={"error": str(exc)},
            triggered_by=current_user,
            error_message=str(exc),
        )
        raise HTTPException(status_code=502, detail=f"Webhook trigger failed: {str(exc)}")


@router.post("/api/webhooks/ingest")
async def ingest_webhook_execution(
    payload: dict[str, Any],
    x_webhook_secret: Optional[str] = Header(default=None, alias="X-Webhook-Secret"),
    db: Session = Depends(get_db),
):
    setting = get_app_setting(db)
    if setting.n8n_webhook_secret:
        if not x_webhook_secret or not hmac.compare_digest(x_webhook_secret, setting.n8n_webhook_secret):
            raise HTTPException(status_code=401, detail="Invalid X-Webhook-Secret")

    wf = _resolve_workflow(db, payload.get("workflowId"), setting.n8n_webhook_url)
    status_str = str(payload.get("status") or "success").lower()
    if status_str not in ("success", "error", "running"):
        status_str = "success"
    duration_ms = int(payload.get("durationMs") or payload.get("duration_ms") or 0)
    output_obj = payload.get("output") if "output" in payload else payload

    ex = await _record_webhook_execution(
        db,
        wf=wf,
        status_str=status_str,
        duration_ms=duration_ms,
        input_payload=payload.get("input"),
        output_payload=output_obj,
        execution_id=payload.get("executionId"),
        error_message=payload.get("error"),
        explicit_timeline=payload.get("nodeTimeline") if isinstance(payload.get("nodeTimeline"), list) else None,
    )
    return {"ok": True, "executionId": ex.id}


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
