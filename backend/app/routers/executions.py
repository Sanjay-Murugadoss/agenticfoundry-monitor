import csv
import io
import json
import math
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.config import is_api_key_configured
from app.db import get_db
from app.models import Execution, User
from app.routers.workflows import _record_webhook_execution, _resolve_workflow
from app.schemas import ReviewExecutionRequest
from app.security import (
    assert_workflow_access,
    get_allowed_workflow_ids,
    get_client_ip,
    get_current_user,
    log_activity,
)
from app.services.diff_service import compare_executions
from app.services.n8n_client import N8NClient
from app.services.sync_service import get_app_setting

router = APIRouter(prefix="/api/executions", tags=["executions"])


def _ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _filter_executions_query(
    db: Session,
    user: User,
    workflow_id: Optional[str],
    status_filter: Optional[str],
    mode_filter: Optional[str],
    search: Optional[str],
    date_filter: Optional[str],
    only_anomalies: bool,
):
    q = db.query(Execution)
    allowed = get_allowed_workflow_ids(user, db)
    if allowed is not None:
        if not allowed:
            return q.filter(Execution.id == "__none__")
        q = q.filter(Execution.workflow_id.in_(allowed))
    if workflow_id:
        q = q.filter(Execution.workflow_id == workflow_id)
    if status_filter and status_filter != "all":
        if status_filter == "needs_review":
            q = q.filter(
                (Execution.review_status == "pending")
                | ((Execution.review_status.is_(None)) & ((Execution.status == "error") | (Execution.is_anomaly.is_(True))))
            )
        else:
            q = q.filter(Execution.status == status_filter)
    if mode_filter and mode_filter != "all":
        q = q.filter(Execution.mode == mode_filter)
    if only_anomalies:
        q = q.filter(Execution.is_anomaly.is_(True))
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            (Execution.id.ilike(like))
            | (Execution.workflow_name.ilike(like))
            | (Execution.error_message.ilike(like))
            | (Execution.triggered_by_name.ilike(like))
        )
    if date_filter and date_filter != "any":
        now = datetime.now(timezone.utc)
        if date_filter == "today":
            q = q.filter(Execution.started_at >= now.replace(hour=0, minute=0, second=0, microsecond=0))
        elif date_filter == "7d":
            q = q.filter(Execution.started_at >= now - timedelta(days=7))
        elif date_filter == "30d":
            q = q.filter(Execution.started_at >= now - timedelta(days=30))
    return q


@router.get("")
def list_executions(
    workflowId: Optional[str] = None,
    status: Optional[str] = None,
    mode: Optional[str] = None,
    search: Optional[str] = None,
    dateRange: Optional[str] = None,
    onlyAnomalies: bool = False,
    page: int = Query(default=1, ge=1),
    pageSize: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = _filter_executions_query(db, current_user, workflowId, status, mode, search, dateRange, onlyAnomalies)
    total = q.count()
    items = q.order_by(Execution.started_at.desc()).offset((page - 1) * pageSize).limit(pageSize).all()
    return {
        "items": [
            {
                "id": e.id,
                "workflow_id": e.workflow_id,
                "workflow_name": e.workflow_name or e.workflow_id,
                "status": e.status,
                "mode": e.mode,
                "is_anomaly": e.is_anomaly,
                "anomaly_reason": e.anomaly_reason,
                "review_status": e.review_status,
                "reviewer_notes": e.reviewer_notes,
                "started_at": _ensure_utc(e.started_at).isoformat() if e.started_at else None,
                "duration_ms": e.duration_ms,
                "total_tokens": e.total_tokens,
                "estimated_cost_usd": e.estimated_cost_usd,
                "triggered_by_name": e.triggered_by_name,
            }
            for e in items
        ],
        "total": total,
        "page": page,
        "pageSize": pageSize,
        "totalPages": max(1, math.ceil(total / pageSize)),
    }


@router.get("/export.csv")
def export_executions_csv(
    workflowId: Optional[str] = None,
    status: Optional[str] = None,
    mode: Optional[str] = None,
    search: Optional[str] = None,
    dateRange: Optional[str] = None,
    onlyAnomalies: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = _filter_executions_query(db, current_user, workflowId, status, mode, search, dateRange, onlyAnomalies)
    items = q.order_by(Execution.started_at.desc()).limit(1000).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["ID", "Workflow ID", "Workflow Name", "Status", "Mode", "Started At", "Duration (ms)", "Total Tokens", "Est. Cost (USD)", "Anomaly", "Run By"])
    for e in items:
        writer.writerow([
            e.id,
            e.workflow_id,
            e.workflow_name or "",
            e.status,
            e.mode or "",
            _ensure_utc(e.started_at).isoformat() if e.started_at else "",
            e.duration_ms,
            e.total_tokens,
            e.estimated_cost_usd,
            "yes" if e.is_anomaly else "no",
            e.triggered_by_name or "",
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=executions.csv"},
    )


@router.get("/compare")
def compare_two_executions(
    a: str = Query(...),
    b: str = Query(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    exec_a = db.query(Execution).filter(Execution.id == a).first()
    exec_b = db.query(Execution).filter(Execution.id == b).first()
    if not exec_a or not exec_b:
        raise HTTPException(status_code=404, detail="One or both executions not found")
    assert_workflow_access(current_user, exec_a.workflow_id, db)
    assert_workflow_access(current_user, exec_b.workflow_id, db)
    return compare_executions(exec_a, exec_b)


@router.get("/{execution_id}")
def get_execution_detail(
    execution_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    e = db.query(Execution).filter(Execution.id == execution_id).first()
    if not e:
        raise HTTPException(status_code=404, detail="Execution not found")
    assert_workflow_access(current_user, e.workflow_id, db)

    setting = get_app_setting(db)
    n8n_url = f"{setting.n8n_base_url.rstrip('/')}/workflow/{e.workflow_id}/executions/{e.id}"
    return {
        "id": e.id,
        "workflow_id": e.workflow_id,
        "workflow_name": e.workflow_name or e.workflow_id,
        "status": e.status,
        "mode": e.mode,
        "is_anomaly": e.is_anomaly,
        "anomaly_reason": e.anomaly_reason,
        "review_status": e.review_status,
        "reviewer_notes": e.reviewer_notes,
        "started_at": _ensure_utc(e.started_at).isoformat() if e.started_at else None,
        "stopped_at": _ensure_utc(e.stopped_at).isoformat() if e.stopped_at else None,
        "duration_ms": e.duration_ms,
        "prompt_tokens": e.prompt_tokens,
        "completion_tokens": e.completion_tokens,
        "total_tokens": e.total_tokens,
        "estimated_cost_usd": e.estimated_cost_usd,
        "model_name": e.model_name,
        "triggered_by_name": e.triggered_by_name,
        "input_payload": json.loads(e.input_payload_json) if e.input_payload_json else None,
        "output": json.loads(e.final_output_json) if e.final_output_json else None,
        "error_message": e.error_message,
        "node_timeline": json.loads(e.node_timeline_json) if e.node_timeline_json else [],
        "n8n_url": n8n_url,
        "openInN8nUrl": n8n_url,
    }


@router.patch("/{execution_id}/review")
def review_execution(
    execution_id: str,
    body: ReviewExecutionRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    e = db.query(Execution).filter(Execution.id == execution_id).first()
    if not e:
        raise HTTPException(status_code=404, detail="Execution not found")
    if body.status not in ("approved", "rejected", "pending"):
        raise HTTPException(status_code=400, detail="Invalid review status")
    e.review_status = body.status
    if body.reviewerNotes is not None:
        e.reviewer_notes = body.reviewerNotes
    db.commit()
    event = "review_approved" if body.status == "approved" else "review_rejected"
    log_activity(db, event, f"Marked execution #{execution_id} as {body.status}", user=current_user, ip_address=get_client_ip(request))
    return {"ok": True, "id": e.id, "review_status": e.review_status, "reviewer_notes": e.reviewer_notes}


@router.post("/{execution_id}/retry")
async def retry_execution(
    execution_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    e = db.query(Execution).filter(Execution.id == execution_id).first()
    if not e:
        raise HTTPException(status_code=404, detail="Execution not found")
    assert_workflow_access(current_user, e.workflow_id, db)

    setting = get_app_setting(db)
    if not is_api_key_configured(setting.n8n_api_key):
        client = N8NClient(
            setting.n8n_base_url,
            setting.n8n_api_key,
            setting.n8n_webhook_url,
            setting.n8n_webhook_secret,
        )
        payload = json.loads(e.input_payload_json) if e.input_payload_json else {"test": True}
        if isinstance(payload, dict):
            payload = {**payload, "requestId": f"retry-{uuid.uuid4().hex[:8]}"}
        wf = _resolve_workflow(db, e.workflow_id, setting.n8n_webhook_url)
        t0 = time.perf_counter()
        try:
            result = await client.trigger_webhook(payload)
            duration_ms = max(1, int((time.perf_counter() - t0) * 1000))
            new_ex = await _record_webhook_execution(
                db,
                wf=wf,
                status_str="success",
                duration_ms=duration_ms,
                input_payload=payload,
                output_payload=result,
                triggered_by=current_user,
            )
            log_activity(db, "retry", f"Replayed execution #{execution_id} -> #{new_ex.id}", user=current_user, ip_address=get_client_ip(request))
            return {"ok": True, "executionId": new_ex.id, "result": result}
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Webhook replay failed: {str(exc)}")

    client = N8NClient(setting.n8n_base_url, setting.n8n_api_key)
    try:
        res = await client.retry_execution(execution_id)
        log_activity(db, "retry", f"Retried execution #{execution_id}", user=current_user, ip_address=get_client_ip(request))
        return {"ok": True, "result": res}
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Retry unavailable on this n8n plan/version or execution state: {str(exc)}",
        )
