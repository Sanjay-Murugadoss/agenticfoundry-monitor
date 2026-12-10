from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import IntegrationConfig, OCRJob, User, Vessel
from app.security import get_current_user, log_activity, require_admin
from app.services.ocr.provider_registry import list_ocr_providers

router = APIRouter(prefix="/api", tags=["integrations"])


class IntegrationUpdateRequest(BaseModel):
    enabled: Optional[bool] = None
    endpointUrl: Optional[str] = None
    configSummary: Optional[str] = None


@router.get("/integrations")
def list_integrations(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    rows = db.query(IntegrationConfig).order_by(IntegrationConfig.category.asc(), IntegrationConfig.id.asc()).all()
    items = [
        {
            "key": r.key,
            "name": r.name,
            "category": r.category,
            "enabled": r.enabled,
            "status": r.status,
            "endpointUrl": r.endpoint_url,
            "configSummary": r.config_summary,
            "lastCheckedAt": r.last_checked_at.isoformat() if r.last_checked_at else None,
        }
        for r in rows
    ]
    return {
        "items": items,
        "ocrProviders": list_ocr_providers(),
        "authRequired": os.getenv("REQUIRE_AUTH", "false").lower() in ("1", "true", "yes"),
    }


@router.patch("/integrations/{key}")
def update_integration(
    key: str,
    body: IntegrationUpdateRequest,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    row = db.query(IntegrationConfig).filter(IntegrationConfig.key == key).first()
    if not row:
        raise HTTPException(status_code=404, detail=f"Integration '{key}' not found")
    if body.enabled is not None:
        row.enabled = body.enabled
        row.status = "active" if body.enabled else "standby"
    if body.endpointUrl is not None:
        row.endpoint_url = body.endpointUrl.strip() or None
    if body.configSummary is not None:
        row.config_summary = body.configSummary.strip() or None
    row.last_checked_at = datetime.now(timezone.utc)
    db.commit()
    log_activity(db, "integration_updated", f"Updated integration {key} (enabled={row.enabled})", user=admin)
    return {
        "key": row.key,
        "name": row.name,
        "category": row.category,
        "enabled": row.enabled,
        "status": row.status,
        "endpointUrl": row.endpoint_url,
        "configSummary": row.config_summary,
    }


@router.get("/ocr/providers")
def get_ocr_providers(_user: User = Depends(get_current_user)):
    return {"providers": list_ocr_providers()}


@router.get("/jobs")
def list_ocr_jobs(
    limit: int = 30,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    rows = db.query(OCRJob).order_by(OCRJob.created_at.desc()).limit(max(1, min(limit, 100))).all()
    return {
        "items": [
            {
                "id": j.id,
                "executionId": j.execution_id,
                "documentId": j.document_id,
                "filename": j.filename,
                "vesselName": j.vessel_name,
                "providerName": j.provider_name,
                "status": j.status,
                "progressPct": j.progress_pct,
                "pagesProcessed": j.pages_processed,
                "totalPages": j.total_pages,
                "errorMessage": j.error_message,
                "createdAt": j.created_at.isoformat() if j.created_at else None,
            }
            for j in rows
        ]
    }


@router.get("/jobs/{job_id}")
def get_ocr_job(
    job_id: str,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    j = db.query(OCRJob).filter(OCRJob.id == job_id).first()
    if not j:
        raise HTTPException(status_code=404, detail="Job not found")
    return {
        "id": j.id,
        "executionId": j.execution_id,
        "documentId": j.document_id,
        "filename": j.filename,
        "vesselName": j.vessel_name,
        "providerName": j.provider_name,
        "status": j.status,
        "progressPct": j.progress_pct,
        "pagesProcessed": j.pages_processed,
        "totalPages": j.total_pages,
        "errorMessage": j.error_message,
        "createdAt": j.created_at.isoformat() if j.created_at else None,
    }


@router.post("/jobs/{job_id}/cancel")
def cancel_ocr_job(
    job_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    j = db.query(OCRJob).filter(OCRJob.id == job_id).first()
    if not j:
        raise HTTPException(status_code=404, detail="Job not found")
    if j.status in ("completed", "failed", "cancelled"):
        return {"id": j.id, "status": j.status, "message": f"Job already {j.status}"}
    j.status = "cancelled"
    db.commit()
    log_activity(db, "job_cancelled", f"Cancelled OCR job {job_id}", user=user)
    return {"id": j.id, "status": "cancelled", "message": "Job cancelled"}


@router.get("/vessels")
def list_vessels(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    rows = db.query(Vessel).order_by(Vessel.id.asc()).all()
    return {
        "items": [
            {
                "id": v.id,
                "name": v.name,
                "imoNumber": v.imo_number,
                "vesselType": v.vessel_type,
                "flagState": v.flag_state,
                "fleetGroup": v.fleet_group,
                "workflowId": v.workflow_id,
                "readinessScore": v.readiness_score,
                "status": v.status,
            }
            for v in rows
        ]
    }
