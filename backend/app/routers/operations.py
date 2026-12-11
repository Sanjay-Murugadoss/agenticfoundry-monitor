from __future__ import annotations

import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import (
    DocumentRecord,
    Equipment,
    Execution,
    MaintenanceJob,
    OCRJob,
    SparePart,
    UsageCostRecord,
    User,
    Vessel,
)
from app.security import get_current_user

router = APIRouter(prefix="/api", tags=["operations"])


@router.get("/search")
def global_search(
    q: str = Query(default="", min_length=0, max_length=120),
    limit: int = 8,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    term = q.strip()
    if not term:
        return {"query": "", "vessels": [], "documents": [], "parts": [], "jobs": [], "executions": []}

    like = f"%{term}%"
    lim = max(1, min(limit, 25))

    vessels = (
        db.query(Vessel)
        .filter((Vessel.name.ilike(like)) | (Vessel.imo_number.ilike(like)) | (Vessel.vessel_type.ilike(like)))
        .limit(lim)
        .all()
    )
    docs = (
        db.query(DocumentRecord)
        .filter((DocumentRecord.filename.ilike(like)) | (DocumentRecord.vessel_name.ilike(like)))
        .order_by(DocumentRecord.created_at.desc())
        .limit(lim)
        .all()
    )
    parts = (
        db.query(SparePart)
        .filter(
            (SparePart.part_number.ilike(like))
            | (SparePart.part_name.ilike(like))
            | (SparePart.equipment_system.ilike(like))
        )
        .order_by(SparePart.created_at.desc())
        .limit(lim)
        .all()
    )
    jobs = (
        db.query(MaintenanceJob)
        .filter(
            (MaintenanceJob.job_code.ilike(like))
            | (MaintenanceJob.job_title.ilike(like))
            | (MaintenanceJob.assigned_engineer.ilike(like))
        )
        .order_by(MaintenanceJob.created_at.desc())
        .limit(lim)
        .all()
    )
    execs = (
        db.query(Execution)
        .filter((Execution.id.ilike(like)) | (Execution.workflow_name.ilike(like)))
        .order_by(Execution.started_at.desc())
        .limit(lim)
        .all()
    )

    return {
        "query": term,
        "vessels": [
            {"id": v.id, "name": v.name, "imoNumber": v.imo_number, "vesselType": v.vessel_type}
            for v in vessels
        ],
        "documents": [
            {"id": d.id, "filename": d.filename, "vesselName": d.vessel_name, "status": d.verification_status, "executionId": d.execution_id}
            for d in docs
        ],
        "parts": [
            {"id": p.id, "partNumber": p.part_number, "partName": p.part_name, "vesselName": p.vessel_name, "criticality": p.criticality}
            for p in parts
        ],
        "jobs": [
            {"id": j.id, "jobCode": j.job_code, "jobTitle": j.job_title, "engineer": j.assigned_engineer, "status": j.status}
            for j in jobs
        ],
        "executions": [
            {"id": e.id, "workflowName": e.workflow_name, "status": e.status}
            for e in execs
        ],
    }


@router.get("/documents")
def list_documents(
    vessel: Optional[str] = None,
    status: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    q = db.query(DocumentRecord)
    if vessel and vessel != "all":
        q = q.filter(DocumentRecord.vessel_name == vessel)
    if status and status != "all":
        q = q.filter(DocumentRecord.verification_status == status)
    if search and search.strip():
        like = f"%{search.strip()}%"
        q = q.filter((DocumentRecord.filename.ilike(like)) | (DocumentRecord.vessel_name.ilike(like)))
    rows = q.order_by(DocumentRecord.created_at.desc()).limit(200).all()
    return {
        "items": [
            {
                "id": d.id,
                "executionId": d.execution_id,
                "vesselName": d.vessel_name,
                "filename": d.filename,
                "docFormat": d.doc_format,
                "sourceConnector": d.source_connector,
                "sizeBytes": d.size_bytes,
                "pageCount": d.page_count,
                "ocrProvider": d.ocr_provider,
                "ocrModelVersion": d.ocr_model_version,
                "avgConfidence": d.avg_confidence,
                "verificationStatus": d.verification_status,
                "createdAt": d.created_at.isoformat() if d.created_at else None,
            }
            for d in rows
        ]
    }


@router.get("/reports/summary")
def get_reports_summary(
    range: str = "30d",
    vessel: Optional[str] = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    days_map = {"24h": 1, "7d": 7, "30d": 30, "90d": 90}
    days = days_map.get(range, 30)
    since = datetime.now(timezone.utc) - timedelta(days=days)

    vessels = db.query(Vessel).all()
    parts_q = db.query(SparePart)
    jobs_q = db.query(MaintenanceJob)
    docs_q = db.query(DocumentRecord).filter(DocumentRecord.created_at >= since)
    execs_q = db.query(Execution).filter(Execution.started_at >= since)
    costs_q = db.query(UsageCostRecord).filter(UsageCostRecord.created_at >= since)

    if vessel and vessel != "all":
        parts_q = parts_q.filter(SparePart.vessel_name == vessel)
        jobs_q = jobs_q.filter(MaintenanceJob.vessel_name == vessel)
        docs_q = docs_q.filter(DocumentRecord.vessel_name == vessel)
        costs_q = costs_q.filter(UsageCostRecord.vessel_name == vessel)

    parts = parts_q.all()
    jobs = jobs_q.all()
    docs = docs_q.all()
    execs = execs_q.all()
    costs = costs_q.all()

    completed_jobs = sum(1 for j in jobs if j.status == "Completed")
    open_jobs = len(jobs) - completed_jobs
    critical_parts = sum(1 for p in parts if p.criticality == "CRITICAL")
    verified_docs = sum(1 for d in docs if d.verification_status == "VERIFIED")
    avg_ocr_conf = round(sum(d.avg_confidence for d in docs) / len(docs), 3) if docs else 0.0
    total_pages = sum(d.page_count for d in docs)
    total_llm_cost = round(sum(c.llm_cost_usd for c in costs), 4)
    total_savings = round(sum(c.savings_usd for c in costs), 4)

    engineer_workload: dict[str, dict[str, int]] = {}
    for j in jobs:
        eng = j.assigned_engineer or "Unassigned"
        if eng not in engineer_workload:
            engineer_workload[eng] = {"open": 0, "completed": 0}
        if j.status == "Completed":
            engineer_workload[eng]["completed"] += 1
        else:
            engineer_workload[eng]["open"] += 1

    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "range": range,
        "vessel": vessel or "all",
        "fleet": {
            "vesselCount": len(vessels),
            "avgReadinessPct": round(sum(v.readiness_score for v in vessels) / len(vessels), 1) if vessels else 0.0,
        },
        "maintenance": {
            "totalJobs": len(jobs),
            "completedJobs": completed_jobs,
            "openJobs": open_jobs,
            "completionRatePct": round((completed_jobs / len(jobs)) * 100, 1) if jobs else 0.0,
            "engineerWorkload": [
                {"engineer": eng, **counts} for eng, counts in sorted(engineer_workload.items())
            ],
        },
        "spareParts": {
            "totalParts": len(parts),
            "criticalParts": critical_parts,
            "pendingReviewParts": sum(1 for p in parts if p.review_status == "pending"),
        },
        "ocrAndDocuments": {
            "documentsProcessed": len(docs),
            "totalPages": total_pages,
            "verifiedDocuments": verified_docs,
            "avgConfidence": avg_ocr_conf,
        },
        "executionsAndCost": {
            "totalExecutions": len(execs),
            "successfulExecutions": sum(1 for e in execs if e.status == "success"),
            "failedExecutions": sum(1 for e in execs if e.status != "success"),
            "llmCostUsd": total_llm_cost,
            "estimatedSavingsUsd": total_savings,
        },
    }


@router.get("/reports/export.csv")
def export_reports_csv(
    range: str = "30d",
    vessel: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    summary = get_reports_summary(range=range, vessel=vessel, db=db, _user=user)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Category", "Metric", "Value"])
    writer.writerow(["Meta", "Generated At", summary["generatedAt"]])
    writer.writerow(["Meta", "Range", summary["range"]])
    writer.writerow(["Meta", "Vessel", summary["vessel"]])
    writer.writerow(["Fleet", "Vessel Count", summary["fleet"]["vesselCount"]])
    writer.writerow(["Fleet", "Avg Readiness (%)", summary["fleet"]["avgReadinessPct"]])
    writer.writerow(["Maintenance", "Total Jobs", summary["maintenance"]["totalJobs"]])
    writer.writerow(["Maintenance", "Completed Jobs", summary["maintenance"]["completedJobs"]])
    writer.writerow(["Maintenance", "Open Jobs", summary["maintenance"]["openJobs"]])
    writer.writerow(["Maintenance", "Completion Rate (%)", summary["maintenance"]["completionRatePct"]])
    writer.writerow(["Spare Parts", "Total Parts", summary["spareParts"]["totalParts"]])
    writer.writerow(["Spare Parts", "Critical Parts", summary["spareParts"]["criticalParts"]])
    writer.writerow(["OCR & Documents", "Documents Processed", summary["ocrAndDocuments"]["documentsProcessed"]])
    writer.writerow(["OCR & Documents", "Total Pages", summary["ocrAndDocuments"]["totalPages"]])
    writer.writerow(["OCR & Documents", "Avg Confidence", summary["ocrAndDocuments"]["avgConfidence"]])
    writer.writerow(["Cost & Executions", "Total Executions", summary["executionsAndCost"]["totalExecutions"]])
    writer.writerow(["Cost & Executions", "LLM Cost (USD)", summary["executionsAndCost"]["llmCostUsd"]])
    writer.writerow(["Cost & Executions", "Estimated Savings (USD)", summary["executionsAndCost"]["estimatedSavingsUsd"]])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="agenticfoundry-operational-report.csv"'},
    )


class EquipmentCreateBody(BaseModel):
    vessel_name: str = "MV Pacific Horizon"
    name: str
    manufacturer: Optional[str] = None
    model_number: Optional[str] = None
    serial_number: Optional[str] = None
    equipment_system: str = "EQUIPMENT/GENERAL"


@router.get("/equipment")
def list_equipment(
    vessel: Optional[str] = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    q = db.query(Equipment)
    if vessel and vessel != "all":
        q = q.filter(Equipment.vessel_name == vessel)
    rows = q.order_by(Equipment.id.asc()).all()
    return {
        "items": [
            {
                "id": e.id,
                "vesselName": e.vessel_name,
                "name": e.name,
                "manufacturer": e.manufacturer,
                "modelNumber": e.model_number,
                "serialNumber": e.serial_number,
                "equipmentSystem": e.equipment_system,
                "status": e.status,
            }
            for e in rows
        ]
    }


@router.post("/equipment")
def create_equipment(
    body: EquipmentCreateBody,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    row = Equipment(
        vessel_name=body.vessel_name,
        name=body.name.strip(),
        manufacturer=body.manufacturer,
        model_number=body.model_number,
        serial_number=body.serial_number,
        equipment_system=body.equipment_system,
        status="operational",
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "vesselName": row.vessel_name,
        "name": row.name,
        "manufacturer": row.manufacturer,
        "modelNumber": row.model_number,
        "serialNumber": row.serial_number,
        "equipmentSystem": row.equipment_system,
        "status": row.status,
    }


@router.get("/ocr/quality")
def get_ocr_quality_dashboard(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    docs = db.query(DocumentRecord).all()
    jobs = db.query(OCRJob).all()
    costs = db.query(UsageCostRecord).all()

    pages_processed = sum(d.page_count or 1 for d in docs)
    verified_docs = sum(1 for d in docs if d.verification_status == "VERIFIED")
    needs_review_docs = sum(1 for d in docs if d.verification_status == "NEEDS_REVIEW")
    rejected_docs = sum(1 for d in docs if d.verification_status == "REJECTED")
    failed_jobs = sum(1 for j in jobs if j.status == "failed")
    avg_conf = round(sum(d.avg_confidence or 0.0 for d in docs) / len(docs), 3) if docs else 0.0

    by_provider: dict[str, dict[str, float | int]] = {}
    for c in costs:
        prov = c.ocr_provider or "native-pdf"
        if prov not in by_provider:
            by_provider[prov] = {"provider": prov, "runs": 0, "pages": 0, "costUsd": 0.0}
        by_provider[prov]["runs"] = int(by_provider[prov]["runs"]) + 1
        by_provider[prov]["pages"] = int(by_provider[prov]["pages"]) + int(c.pages_processed or 1)
        by_provider[prov]["costUsd"] = round(float(by_provider[prov]["costUsd"]) + float(c.llm_cost_usd or 0.0), 5)

    return {
        "pagesProcessed": pages_processed,
        "totalDocuments": len(docs),
        "verifiedDocuments": verified_docs,
        "needsReviewDocuments": needs_review_docs,
        "rejectedDocuments": rejected_docs,
        "failedJobs": failed_jobs,
        "avgConfidence": avg_conf,
        "costByProvider": list(by_provider.values()),
    }
