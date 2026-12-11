import asyncio
import csv
import io
import json
import os
import re
import tempfile
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db import SessionLocal, get_db
from app.models import ActivityLog, Execution, KnowledgeChunk, MaintenanceJob, SparePart, User, Workflow
from app.security import get_current_user
from app.services.gemini_service import gemini_service
from app.services.pipeline_engine import MARINE_PRESETS, run_marine_pipeline
from app.services.ppocr_service import generate_sample_manual_png
from app.services.scheduler_service import trigger_scheduled_cycle
from app.services.sync_service import get_app_setting

router = APIRouter(tags=["marine"])


class PipelineRunBody(BaseModel):
    preset: Optional[str] = None
    workflow_id: Optional[str] = None
    vessel_name: str = "MV Pacific Horizon"
    manual_name: str = "Marine Manual"
    text: Optional[str] = None
    ticketing_target: Optional[str] = None


class MaintenanceUpdateBody(BaseModel):
    status: Optional[str] = None
    assigned_engineer: Optional[str] = None


class PartUpdateBody(BaseModel):
    part_number: Optional[str] = None
    part_name: Optional[str] = None
    criticality: Optional[str] = None
    review_status: Optional[str] = None


class KnowledgeChatBody(BaseModel):
    question: str
    vessel_name: Optional[str] = None


class SchedulerConfigBody(BaseModel):
    enabled: Optional[bool] = None
    interval_min: Optional[int] = None


UPLOAD_TMP_DIR = os.path.join(tempfile.gettempdir(), "af_uploads")
os.makedirs(UPLOAD_TMP_DIR, exist_ok=True)


class UploadInitBody(BaseModel):
    filename: str
    vessel_name: str = "MV Pacific Horizon"
    workflow_id: str = "wf-cargo-pump"
    ticketing_target: str = "Built-in Marine Desk"


class UploadCompleteBody(BaseModel):
    upload_id: str
    filename: str
    vessel_name: str = "MV Pacific Horizon"
    workflow_id: str = "wf-cargo-pump"
    ticketing_target: str = "Built-in Marine Desk"


async def _run_file_in_background(
    ex_id: str,
    file_path: str,
    filename: str,
    vessel_name: str,
    workflow_id: str,
    ticketing_target: str,
) -> None:
    db = SessionLocal()
    try:
        await run_marine_pipeline(
            db,
            filename=filename,
            file_path=file_path,
            execution_id=ex_id,
            vessel_name=vessel_name,
            workflow_id=workflow_id or None,
            source_mode="upload",
            ticketing_target=ticketing_target,
        )
    except Exception as exc:
        ex = db.query(Execution).filter(Execution.id == ex_id).first()
        if ex:
            ex.status = "error"
            ex.error_message = str(exc)
            db.commit()
    finally:
        db.close()
        try:
            if os.path.exists(file_path):
                os.remove(file_path)
        except Exception:
            pass


def _create_running_execution(db: Session, filename: str, vessel_name: str, workflow_id: str, user: User) -> str:
    ex_id = f"mar-{uuid.uuid4().hex[:8]}"
    wf = db.query(Workflow).filter(Workflow.id == workflow_id).first() or db.query(Workflow).first()
    now = datetime.now(timezone.utc)
    db.add(
        Execution(
            id=ex_id,
            workflow_id=wf.id if wf else "wf-cargo-pump",
            workflow_name=wf.name if wf else "MV Pacific Horizon - Cargo Pumping & Ballast",
            status="running",
            mode="upload",
            started_at=now,
            triggered_by_user_id=user.id,
            triggered_by_name=user.name,
            input_payload_json=json.dumps({"filename": filename, "vesselName": vessel_name, "source": "upload"}),
            synced_at=now,
        )
    )
    db.commit()
    return ex_id


@router.post("/api/pipeline/upload/init")
def init_chunked_upload(body: UploadInitBody):
    upload_id = uuid.uuid4().hex
    path = os.path.join(UPLOAD_TMP_DIR, f"{upload_id}.bin")
    with open(path, "wb"):
        pass
    return {"uploadId": upload_id}


@router.post("/api/pipeline/upload/chunk")
async def upload_chunk(
    upload_id: str = Form(...),
    chunk: UploadFile = File(...),
):
    safe_id = re.sub(r"[^a-f0-9]", "", upload_id)
    path = os.path.join(UPLOAD_TMP_DIR, f"{safe_id}.bin")
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="Upload session not found")
    with open(path, "ab") as f:
        while True:
            buf = await chunk.read(1024 * 1024)
            if not buf:
                break
            f.write(buf)
    return {"ok": True, "size": os.path.getsize(path)}


@router.post("/api/pipeline/upload/complete")
async def complete_chunked_upload(
    body: UploadCompleteBody,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    safe_id = re.sub(r"[^a-f0-9]", "", body.upload_id)
    path = os.path.join(UPLOAD_TMP_DIR, f"{safe_id}.bin")
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="Upload file not found")
    size = os.path.getsize(path)
    if size == 0:
        os.remove(path)
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    if size <= 5 * 1024 * 1024:
        try:
            return await run_marine_pipeline(
                db,
                filename=body.filename or "uploaded_manual.pdf",
                file_path=path,
                vessel_name=body.vessel_name,
                workflow_id=body.workflow_id or None,
                source_mode="upload",
                ticketing_target=body.ticketing_target,
                triggered_by=current_user,
            )
        finally:
            if os.path.exists(path):
                os.remove(path)

    ex_id = _create_running_execution(db, body.filename, body.vessel_name, body.workflow_id, current_user)
    asyncio.create_task(
        _run_file_in_background(
            ex_id,
            path,
            body.filename,
            body.vessel_name,
            body.workflow_id,
            body.ticketing_target,
        )
    )
    return {"ok": True, "executionId": ex_id, "status": "running", "fileSizeBytes": size}


@router.post("/api/pipeline/upload")
async def upload_manual(
    file: UploadFile = File(...),
    vessel_name: str = Form(default="MV Pacific Horizon"),
    workflow_id: str = Form(default="wf-cargo-pump"),
    ticketing_target: str = Form(default="Built-in Marine Desk"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tmp_path = os.path.join(UPLOAD_TMP_DIR, f"{uuid.uuid4().hex}.bin")
    total_size = 0
    with open(tmp_path, "wb") as f:
        while True:
            buf = await file.read(1024 * 1024)
            if not buf:
                break
            f.write(buf)
            total_size += len(buf)

    if total_size == 0:
        os.remove(tmp_path)
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    if total_size <= 5 * 1024 * 1024:
        try:
            return await run_marine_pipeline(
                db,
                filename=file.filename or "uploaded_manual.pdf",
                file_path=tmp_path,
                vessel_name=vessel_name,
                workflow_id=workflow_id or None,
                source_mode="upload",
                ticketing_target=ticketing_target,
                triggered_by=current_user,
            )
        finally:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)

    ex_id = _create_running_execution(db, file.filename or "uploaded_manual.pdf", vessel_name, workflow_id, current_user)
    asyncio.create_task(
        _run_file_in_background(
            ex_id,
            tmp_path,
            file.filename or "uploaded_manual.pdf",
            vessel_name,
            workflow_id,
            ticketing_target,
        )
    )
    return {"ok": True, "executionId": ex_id, "status": "running", "fileSizeBytes": total_size}


@router.post("/api/pipeline/run")
async def run_pipeline_preset(
    body: PipelineRunBody,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    preset = MARINE_PRESETS.get(body.preset or "")
    if preset:
        return await run_marine_pipeline(
            db,
            filename=preset["manual_name"],
            raw_text=preset["text"],
            vessel_name=preset["vessel_name"],
            workflow_id=body.workflow_id or preset["workflow_id"],
            source_mode="preset",
            ticketing_target=body.ticketing_target,
            triggered_by=current_user,
        )
    if not body.text:
        raise HTTPException(status_code=400, detail="Provide either a valid preset or manual text")
    return await run_marine_pipeline(
        db,
        filename=body.manual_name,
        raw_text=body.text,
        vessel_name=body.vessel_name,
        workflow_id=body.workflow_id,
        source_mode="manual",
        ticketing_target=body.ticketing_target,
        triggered_by=current_user,
    )


class DemoOcrBody(BaseModel):
    vessel_name: str = "MV Pacific Horizon"
    ticketing_target: str = "Built-in Marine Desk"


@router.post("/api/pipeline/demo-ocr")
async def run_demo_ocr(
    body: DemoOcrBody = DemoOcrBody(),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    png_bytes = generate_sample_manual_png(body.vessel_name)
    res = await run_marine_pipeline(
        db,
        filename=f"{body.vessel_name.replace(' ', '_')}_Scanned_Manual.png",
        raw_bytes=png_bytes,
        vessel_name=body.vessel_name,
        source_mode="demo_ocr",
        ticketing_target=body.ticketing_target,
        triggered_by=current_user,
    )
    # If RapidOCR is disabled on 512 MB free tier, enrich with the rendered sheet's structured text
    if res["partsCount"] <= 1 and os.getenv("ENABLE_RAPIDOCR", "false").lower() != "true":
        sample_text = (
            f"AGENTICFOUNDRY MARINE MANUAL | VESSEL: {body.vessel_name.upper()}\n"
            "1. Mechanical Seal Kit P/N CP-4481-A Qty 2 CRITICAL 4000 Hrs\n"
            "2. Cargo Pump Impeller Ring P/N CP-4490-B Qty 1 HIGH Monthly\n"
            "3. Ballast UV Quartz Sleeve P/N BWTS-102-Q Qty 4 HIGH Quarterly\n"
            "4. Suction Strainer Gasket P/N CP-1104-G Qty 2 STANDARD Weekly"
        )
        return await run_marine_pipeline(
            db,
            filename=f"{body.vessel_name.replace(' ', '_')}_Scanned_Manual.png",
            raw_text=sample_text,
            execution_id=res["executionId"],
            vessel_name=body.vessel_name,
            source_mode="demo_ocr",
            ticketing_target=body.ticketing_target,
            triggered_by=current_user,
        )
    return res


@router.post("/api/pipeline/call")
async def external_pipeline_call(
    payload: dict[str, Any],
    db: Session = Depends(get_db),
):
    text = str(payload.get("text") or payload.get("documentText") or payload.get("message") or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Payload must include 'text', 'documentText', or 'message'")
    return await run_marine_pipeline(
        db,
        filename=str(payload.get("manualName") or "api-call-manual.txt"),
        raw_text=text,
        vessel_name=str(payload.get("vesselName") or "MV Pacific Horizon"),
        workflow_id=payload.get("workflowId"),
        source_mode="api_call",
        ticketing_target=payload.get("ticketingTarget"),
    )


@router.get("/api/parts")
def list_parts(
    system: Optional[str] = None,
    criticality: Optional[str] = None,
    vessel: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
):
    q = db.query(SparePart)
    if system and system != "all":
        q = q.filter(SparePart.equipment_system == system)
    if criticality and criticality != "all":
        q = q.filter(SparePart.criticality == criticality)
    if vessel and vessel != "all":
        q = q.filter(SparePart.vessel_name == vessel)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter((SparePart.part_number.ilike(like)) | (SparePart.part_name.ilike(like)))
    rows = q.order_by(SparePart.created_at.desc()).limit(200).all()
    return [
        {
            "id": p.id,
            "execution_id": p.execution_id,
            "vessel_name": p.vessel_name,
            "part_number": p.part_number,
            "part_name": p.part_name,
            "equipment_system": p.equipment_system,
            "quantity_required": p.quantity_required,
            "criticality": p.criticality,
            "manual_page": p.manual_page,
            "confidence": p.confidence,
            "review_status": p.review_status,
        }
        for p in rows
    ]


@router.patch("/api/parts/{part_id}")
def update_part(part_id: int, body: PartUpdateBody, db: Session = Depends(get_db)):
    p = db.query(SparePart).filter(SparePart.id == part_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Spare part not found")
    if body.part_number is not None:
        p.part_number = body.part_number.strip()
    if body.part_name is not None:
        p.part_name = body.part_name.strip()
    if body.criticality in ("CRITICAL", "HIGH", "STANDARD"):
        p.criticality = body.criticality
    if body.review_status in ("approved", "pending", "needs_review", "rejected"):
        p.review_status = body.review_status
    db.commit()
    return {"ok": True, "id": p.id, "part_number": p.part_number, "review_status": p.review_status}


@router.get("/api/parts/export.csv")
def export_parts_csv(db: Session = Depends(get_db)):
    rows = db.query(SparePart).order_by(SparePart.created_at.desc()).limit(1000).all()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Part Number", "Part Name", "Vessel", "Equipment System", "Qty", "Criticality", "Page", "Confidence", "Review"])
    for p in rows:
        w.writerow([p.part_number, p.part_name, p.vessel_name, p.equipment_system, p.quantity_required, p.criticality, p.manual_page, p.confidence, p.review_status])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=marine_spare_parts.csv"},
    )


@router.get("/api/maintenance")
def list_maintenance(
    frequency: Optional[str] = None,
    engineer: Optional[str] = None,
    status: Optional[str] = None,
    db: Session = Depends(get_db),
):
    q = db.query(MaintenanceJob)
    if frequency and frequency != "all":
        q = q.filter(MaintenanceJob.frequency == frequency)
    if engineer and engineer != "all":
        q = q.filter(MaintenanceJob.assigned_engineer == engineer)
    if status and status != "all":
        q = q.filter(MaintenanceJob.status == status)
    rows = q.order_by(MaintenanceJob.created_at.desc()).limit(200).all()
    return [
        {
            "id": j.id,
            "execution_id": j.execution_id,
            "vessel_name": j.vessel_name,
            "job_code": j.job_code,
            "job_title": j.job_title,
            "equipment_system": j.equipment_system,
            "frequency": j.frequency,
            "estimated_hours": j.estimated_hours,
            "assigned_engineer": j.assigned_engineer,
            "ticketing_target": j.ticketing_target,
            "ticket_id": j.ticket_id,
            "status": j.status,
            "manual_page": j.manual_page,
            "confidence": j.confidence,
        }
        for j in rows
    ]


@router.post("/api/maintenance/auto-balance")
def auto_balance_maintenance(db: Session = Depends(get_db)):
    engineers = ["Priya", "Rahul", "Anita"]
    open_jobs = (
        db.query(MaintenanceJob)
        .filter(MaintenanceJob.status != "Completed")
        .order_by(MaintenanceJob.id.asc())
        .all()
    )
    for idx, job in enumerate(open_jobs):
        job.assigned_engineer = engineers[idx % len(engineers)]
    db.add(
        ActivityLog(
            user_id=1,
            user_name="Fleet Operator",
            user_email="operator@agenticfoundry.org",
            event_type="workload_rebalance",
            details=f"Auto-balanced {len(open_jobs)} open maintenance jobs across Priya, Rahul, Anita",
            ip_address="127.0.0.1",
        )
    )
    db.commit()
    counts = {e: sum(1 for j in open_jobs if j.assigned_engineer == e) for e in engineers}
    return {"ok": True, "rebalanced": len(open_jobs), "workloads": counts}


@router.patch("/api/maintenance/{job_id}")
def update_maintenance(job_id: int, body: MaintenanceUpdateBody, db: Session = Depends(get_db)):
    j = db.query(MaintenanceJob).filter(MaintenanceJob.id == job_id).first()
    if not j:
        raise HTTPException(status_code=404, detail="Maintenance job not found")
    if body.status:
        j.status = body.status
    if body.assigned_engineer:
        j.assigned_engineer = body.assigned_engineer
    db.commit()
    return {"ok": True, "id": j.id, "status": j.status, "assigned_engineer": j.assigned_engineer}


@router.get("/api/knowledge/pages")
def list_knowledge_pages(db: Session = Depends(get_db)):
    rows = db.query(KnowledgeChunk).order_by(KnowledgeChunk.created_at.desc()).limit(200).all()
    return [
        {
            "id": k.id,
            "vessel_name": k.vessel_name,
            "manual_name": k.manual_name,
            "page_number": k.page_number,
            "equipment_system": k.equipment_system,
            "content": k.content,
        }
        for k in rows
    ]


@router.post("/api/knowledge/chat")
async def knowledge_chat(body: KnowledgeChatBody, db: Session = Depends(get_db)):
    import math
    from collections import Counter

    terms = [t.lower() for t in re.findall(r"[a-zA-Z0-9\-]{2,}", body.question)]
    q = db.query(KnowledgeChunk)
    if body.vessel_name and body.vessel_name != "all":
        q = q.filter(KnowledgeChunk.vessel_name == body.vessel_name)
    chunks = q.all()

    if not chunks:
        return {
            "answer": "No indexed ship manual pages match yet. Upload a manual in Run & Upload Studio first.",
            "citations": [],
        }

    # Build BM25 corpus stats
    doc_tokens: list[list[str]] = []
    df: Counter[str] = Counter()
    for c in chunks:
        hay = f"{c.vessel_name} {c.manual_name} {c.equipment_system} {c.content} {c.keywords or ''}".lower()
        toks = re.findall(r"[a-zA-Z0-9\-]{2,}", hay)
        doc_tokens.append(toks)
        for u in set(toks):
            df[u] += 1

    n_docs = len(chunks)
    avgdl = max(1.0, sum(len(t) for t in doc_tokens) / n_docs)
    k1, b = 1.5, 0.75

    scored: list[tuple[float, KnowledgeChunk]] = []
    for c, toks in zip(chunks, doc_tokens):
        if not terms:
            scored.append((1.0, c))
            continue
        tf = Counter(toks)
        dl = len(toks) or 1
        score = 0.0
        for t in terms:
            freq = tf.get(t, 0)
            if freq == 0:
                continue
            idf = math.log(1.0 + (n_docs - df[t] + 0.5) / (df[t] + 0.5))
            denom = freq + k1 * (1.0 - b + b * (dl / avgdl))
            score += idf * ((freq * (k1 + 1.0)) / denom)
        if score > 0.0:
            scored.append((score, c))

    scored.sort(key=lambda x: x[0], reverse=True)
    top_scored = scored[:3]
    if not top_scored and chunks:
        top_scored = [(0.1, c) for c in chunks[:2]]

    citations = [
        {
            "manual_name": c.manual_name,
            "vessel_name": c.vessel_name,
            "page_number": c.page_number,
            "equipment_system": c.equipment_system,
            "excerpt": c.content[:240],
            "score": round(sc, 3),
        }
        for sc, c in top_scored
    ]
    summary_lines = [
        f"• [{c.manual_name} · Page {c.page_number}] ({c.vessel_name}): {c.content[:200]}"
        for _, c in top_scored
    ]
    answer_text = "Based on the indexed ship manuals:\n" + "\n".join(summary_lines)
    ai_meta: dict[str, Any] = {"mode": gemini_service.get_testing_mode(), "usageAvailable": False}

    if gemini_service.get_testing_mode() == "live_gemini" and gemini_service.get_status()["configured"]:
        g_res = await gemini_service.answer_rag_question(body.question, citations)
        if g_res.get("ok") and g_res.get("text"):
            answer_text = g_res["text"]
            ai_meta = {
                "mode": "live_gemini",
                "model": g_res.get("model"),
                "usageAvailable": g_res.get("usageAvailable", False),
                "inputTokens": g_res.get("inputTokens"),
                "outputTokens": g_res.get("outputTokens"),
                "estimatedCostUsd": g_res.get("estimatedCostUsd"),
            }

    return {
        "answer": answer_text,
        "citations": citations,
        "aiMeta": ai_meta,
    }


@router.get("/api/scheduler")
def get_scheduler(db: Session = Depends(get_db)):
    s = get_app_setting(db)
    return {
        "enabled": s.scheduler_enabled,
        "interval_min": s.scheduler_interval_min,
        "last_run_at": s.last_scheduler_run_at.isoformat() if s.last_scheduler_run_at else None,
        "next_run_at": s.next_scheduler_run_at.isoformat() if s.next_scheduler_run_at else None,
    }


@router.post("/api/scheduler")
def update_scheduler(body: SchedulerConfigBody, db: Session = Depends(get_db)):
    s = get_app_setting(db)
    if body.enabled is not None:
        s.scheduler_enabled = body.enabled
    if body.interval_min is not None:
        s.scheduler_interval_min = max(1, body.interval_min)
    db.commit()
    return {"ok": True, "enabled": s.scheduler_enabled, "interval_min": s.scheduler_interval_min}


@router.post("/api/scheduler/trigger-now")
async def trigger_scheduler_now(db: Session = Depends(get_db)):
    res = await trigger_scheduled_cycle(db, reason="manual-trigger")
    return res
