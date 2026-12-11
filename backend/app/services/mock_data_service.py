from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.models import (
    DocumentRecord,
    Equipment,
    Execution,
    KnowledgeChunk,
    MaintenanceJob,
    OCRJob,
    SparePart,
    UsageCostRecord,
    User,
    Vessel,
    Workflow,
)
from app.security import hash_password

DEMO_VESSELS = [
    ("MV Pacific Horizon", "IMO 9842107", "Bulk Carrier", "Marshall Islands", "Pacific Fleet", "wf-cargo-pump", 94.2),
    ("MT Ocean Vanguard", "IMO 9765432", "Product Tanker", "Singapore", "Tanker Fleet", "wf-main-engine", 91.8),
    ("MV Coral Star", "IMO 9910456", "Container Feeder", "Panama", "Pacific Fleet", "wf-inert-gas", 96.5),
    ("MV Atlantic Pioneer", "IMO 9811220", "LNG Carrier", "Liberia", "Atlantic Fleet", "demo-wf-atlantic", 89.4),
    ("MV Eastern Voyager", "IMO 9904318", "General Cargo", "Hong Kong", "Eastern Fleet", "demo-wf-eastern", 93.1),
]

DEMO_EQUIPMENT_TYPES = [
    ("Main Engine", "MAN Energy Solutions", "6S50ME-C9", "EQUIPMENT/MAIN ENGINE"),
    ("Auxiliary Engine", "Yanmar", "6EY22ALW", "EQUIPMENT/AUX ENGINE"),
    ("Fuel Oil Purifier", "Alfa Laval", "S836", "EQUIPMENT/FUEL PURIFIER"),
    ("Freshwater Generator", "Alfa Laval", "AQUA-Blue", "EQUIPMENT/FRESHWATER GEN"),
    ("Air Compressor", "Sperre", "HV2-210", "EQUIPMENT/AIR COMPRESSOR"),
    ("Cooling Water Pump", "Shinko Ind.", "RVP-250M", "EQUIPMENT/COOLING PUMP"),
    ("Generator", "ABB Marine", "AMG-0500", "EQUIPMENT/GENERATOR"),
    ("Hydraulic System", "Bosch Rexroth", "HPU-420", "EQUIPMENT/HYDRAULICS"),
    ("Ballast System", "Optimarin", "OBS-2000", "EQUIPMENT/HULL PIPING/BALLAST WATER TREATMENT"),
    ("Steering Gear", "Kongsberg", "SR662-FCP", "EQUIPMENT/STEERING GEAR"),
]

DEMO_ENGINEERS = ["Priya", "Rahul", "Anita", "Karthik", "Meera"]
DEMO_FREQUENCIES = ["Daily", "Weekly", "Monthly", "Quarterly", "Annual", "500 Hrs", "4000 Hrs"]
DEMO_CRITICALITIES = ["CRITICAL", "HIGH", "STANDARD"]
DEMO_DOC_TYPES = [
    "Equipment Manual",
    "Spare Parts Catalog",
    "Maintenance Schedule",
    "Technical Bulletin",
    "Inspection Report",
    "Safety Procedure",
]

MOCK_N8N_WORKFLOWS = [
    {"id": "demo-wf-atlantic", "name": "[DEMO] MV Atlantic Pioneer - LNG & Steering Telemetry", "active": True, "simulated": True},
    {"id": "demo-wf-eastern", "name": "[DEMO] MV Eastern Voyager - Purifier & Generator Sync", "active": True, "simulated": True},
    {"id": "demo-wf-n8n-mock", "name": "[DEMO] n8n Cloud Mock Support & Ticket Router", "active": True, "simulated": True},
]


def get_demo_counts(db: Session) -> dict[str, int]:
    return {
        "vessels": db.query(Vessel).count(),
        "equipment": db.query(Equipment).filter(Equipment.serial_number.like("DEMO-%")).count(),
        "parts": db.query(SparePart).filter(SparePart.part_number.like("DEMO-%")).count(),
        "jobs": db.query(MaintenanceJob).filter(MaintenanceJob.job_code.like("DEMO-%")).count(),
        "documents": db.query(DocumentRecord).filter(DocumentRecord.id.like("demo-%")).count(),
        "executions": db.query(Execution).filter(Execution.id.like("demo-%")).count(),
        "knowledgeChunks": db.query(KnowledgeChunk).filter(KnowledgeChunk.manual_name.like("[DEMO]%")).count(),
    }


def clear_demo_data(db: Session) -> dict[str, int]:
    """Safely delete ONLY demo-owned records, preserving all real operational data."""
    deleted = {
        "parts": db.query(SparePart).filter(SparePart.part_number.like("DEMO-%")).delete(synchronize_session=False),
        "jobs": db.query(MaintenanceJob).filter(MaintenanceJob.job_code.like("DEMO-%")).delete(synchronize_session=False),
        "knowledgeChunks": db.query(KnowledgeChunk).filter(KnowledgeChunk.manual_name.like("[DEMO]%")).delete(synchronize_session=False),
        "documents": db.query(DocumentRecord).filter(DocumentRecord.id.like("demo-%")).delete(synchronize_session=False),
        "ocrJobs": db.query(OCRJob).filter(OCRJob.id.like("demo-%")).delete(synchronize_session=False),
        "costs": db.query(UsageCostRecord).filter(UsageCostRecord.execution_id.like("demo-%")).delete(synchronize_session=False),
        "executions": db.query(Execution).filter(Execution.id.like("demo-%")).delete(synchronize_session=False),
        "equipment": db.query(Equipment).filter(Equipment.serial_number.like("DEMO-%")).delete(synchronize_session=False),
    }
    db.commit()
    return deleted


def generate_demo_data(db: Session) -> dict[str, Any]:
    """Deterministically seed synthetic demo marine records without duplicating existing demo rows."""
    existing = get_demo_counts(db)
    if existing["parts"] >= 100 and existing["jobs"] >= 80 and existing["executions"] >= 50:
        return {"ok": True, "alreadySeeded": True, "counts": existing}

    clear_demo_data(db)
    now = datetime.now(timezone.utc)

    # Ensure 5 engineers exist
    for eng in DEMO_ENGINEERS:
        email = f"{eng.lower()}@agenticfoundry.org"
        if not db.query(User).filter(User.email == email).first():
            db.add(User(name=eng, email=email, password_hash=hash_password("demo123"), role="user", is_active=True))

    # Ensure 5 vessels & mock workflows exist
    for v_name, imo, v_type, flag, fleet, wf_id, score in DEMO_VESSELS:
        if not db.query(Vessel).filter(Vessel.name == v_name).first():
            db.add(
                Vessel(
                    name=v_name,
                    imo_number=imo,
                    vessel_type=v_type,
                    flag_state=flag,
                    fleet_group=fleet,
                    workflow_id=wf_id,
                    readiness_score=score,
                    status="active",
                )
            )
    for wf in MOCK_N8N_WORKFLOWS:
        if not db.query(Workflow).filter(Workflow.id == wf["id"]).first():
            db.add(Workflow(id=wf["id"], name=wf["name"], active=True, webhook_path=wf["id"], is_default=False))
    db.flush()

    # 10 Equipment items (2 per vessel)
    for idx, (eq_name, mfg, mdl, eq_sys) in enumerate(DEMO_EQUIPMENT_TYPES):
        vessel = DEMO_VESSELS[idx % len(DEMO_VESSELS)][0]
        db.add(
            Equipment(
                vessel_name=vessel,
                name=f"[DEMO] {eq_name}",
                manufacturer=mfg,
                model_number=mdl,
                serial_number=f"DEMO-SN-{idx + 1:03d}",
                equipment_system=eq_sys,
                status="operational",
            )
        )

    # 50 Historical Executions (varied outcomes)
    outcomes = ["success", "success", "success", "error", "pending"]
    for i in range(50):
        ex_id = f"demo-exec-{i + 1:03d}"
        vessel = DEMO_VESSELS[i % len(DEMO_VESSELS)][0]
        wf_id = DEMO_VESSELS[i % len(DEMO_VESSELS)][5]
        status = outcomes[i % len(outcomes)]
        started = now - timedelta(hours=(50 - i) * 3)
        dur_ms = 850 + (i * 47) % 1800
        eng = DEMO_ENGINEERS[i % len(DEMO_ENGINEERS)]
        timeline = [
            {"nodeName": "1. Ingestion Agent", "startOffsetMs": 0, "executionTimeMs": 45, "status": "success"},
            {"nodeName": "2. PP-OCR Agent", "startOffsetMs": 45, "executionTimeMs": 320, "status": "success"},
            {"nodeName": "3. Extraction Agent [DEMO]", "startOffsetMs": 365, "executionTimeMs": 280, "status": "error" if status == "error" else "success"},
            {"nodeName": "4. Quality Gate", "startOffsetMs": 645, "executionTimeMs": 20, "status": status},
            {"nodeName": "5. Ticketing Agent [DEMO]", "startOffsetMs": 665, "executionTimeMs": 30, "status": "success"},
            {"nodeName": "6. Knowledge RAG", "startOffsetMs": 695, "executionTimeMs": 55, "status": "success"},
        ]
        db.add(
            Execution(
                id=ex_id,
                workflow_id=wf_id,
                workflow_name=f"[DEMO] {vessel} Pipeline",
                status="error" if status == "error" else "success",
                mode="demo_mock",
                started_at=started,
                stopped_at=started + timedelta(milliseconds=dur_ms),
                duration_ms=dur_ms,
                prompt_tokens=0,
                completion_tokens=0,
                total_tokens=0,
                estimated_cost_usd=0.0,
                model_name="DEMO DATA (Simulated)",
                triggered_by_user_id=1,
                triggered_by_name=eng,
                final_output_json=json.dumps({"demo": True, "vesselName": vessel, "simulated": True}),
                node_timeline_json=json.dumps(timeline),
                review_status="pending" if status == "pending" else "approved",
                error_message="Simulated OCR timeout on page 14 [DEMO]" if status == "error" else None,
                has_full_data=True,
                synced_at=started,
            )
        )
    db.flush()

    # 20 Synthetic Ship Manuals & Knowledge Chunks
    for d_idx in range(20):
        doc_id = f"demo-doc-{d_idx + 1:03d}"
        vessel = DEMO_VESSELS[d_idx % len(DEMO_VESSELS)][0]
        eq_name, mfg, mdl, eq_sys = DEMO_EQUIPMENT_TYPES[d_idx % len(DEMO_EQUIPMENT_TYPES)]
        doc_type = DEMO_DOC_TYPES[d_idx % len(DEMO_DOC_TYPES)]
        ex_id = f"demo-exec-{(d_idx % 50) + 1:03d}"
        fname = f"[DEMO] {vessel.replace(' ', '_')}_{eq_name.replace(' ', '_')}_{doc_type.replace(' ', '_')}.pdf"
        conf = round(0.78 + ((d_idx * 3) % 20) / 100.0, 2)
        ver = "NEEDS_REVIEW" if conf < 0.82 else "VERIFIED"
        db.add(
            DocumentRecord(
                id=doc_id,
                execution_id=ex_id,
                vessel_name=vessel,
                filename=fname,
                doc_format="pdf",
                source_connector="DEMO Generator",
                size_bytes=245000 + d_idx * 18400,
                page_count=12 + (d_idx % 24),
                ocr_provider="demo-synthetic-ocr",
                ocr_model_version="DEMO-PP-OCRv4",
                avg_confidence=conf,
                verification_status=ver,
            )
        )
        db.add(
            KnowledgeChunk(
                execution_id=ex_id,
                vessel_name=vessel,
                manual_name=fname,
                page_number=(d_idx % 12) + 1,
                equipment_system=eq_sys,
                content=(
                    f"[DEMO DATA] {vessel} — {eq_name} ({mfg} {mdl}). "
                    f"Recommended maintenance interval: {DEMO_FREQUENCIES[d_idx % len(DEMO_FREQUENCIES)]}. "
                    f"Compatible spare part P/N DEMO-PN-{d_idx + 1:03d} ({eq_name} Service Kit). "
                    f"Inspection procedure: isolate power, verify pressure gauge zero, inspect seals and bearings."
                ),
                keywords=f"DEMO {vessel} {eq_name} {mfg} {mdl} DEMO-PN-{d_idx + 1:03d}",
            )
        )

    # 100 Spare Parts
    for p_idx in range(100):
        vessel = DEMO_VESSELS[p_idx % len(DEMO_VESSELS)][0]
        eq_name, mfg, _mdl, eq_sys = DEMO_EQUIPMENT_TYPES[p_idx % len(DEMO_EQUIPMENT_TYPES)]
        ex_id = f"demo-exec-{(p_idx % 50) + 1:03d}"
        crit = DEMO_CRITICALITIES[p_idx % len(DEMO_CRITICALITIES)]
        conf = 0.76 if p_idx % 11 == 0 else 0.94
        db.add(
            SparePart(
                execution_id=ex_id,
                vessel_name=vessel,
                part_number=f"DEMO-PN-{p_idx + 1:03d}",
                part_name=f"[DEMO] {eq_name} Seal & Gasket Kit ({mfg})",
                equipment_system=eq_sys,
                quantity_required=(p_idx % 4) + 1,
                criticality=crit,
                manual_page=(p_idx % 15) + 1,
                confidence=conf,
                review_status="pending" if conf < 0.82 else "approved",
            )
        )

    # 80 Maintenance Jobs
    job_statuses = ["Scheduled", "Ticket Dispatched", "In Progress", "Completed"]
    for j_idx in range(80):
        vessel = DEMO_VESSELS[j_idx % len(DEMO_VESSELS)][0]
        eq_name, _mfg, _mdl, eq_sys = DEMO_EQUIPMENT_TYPES[j_idx % len(DEMO_EQUIPMENT_TYPES)]
        ex_id = f"demo-exec-{(j_idx % 50) + 1:03d}"
        eng = DEMO_ENGINEERS[j_idx % len(DEMO_ENGINEERS)]
        freq = DEMO_FREQUENCIES[j_idx % len(DEMO_FREQUENCIES)]
        st = job_statuses[j_idx % len(job_statuses)]
        db.add(
            MaintenanceJob(
                execution_id=ex_id,
                vessel_name=vessel,
                job_code=f"DEMO-PM-{j_idx + 1:03d}",
                job_title=f"[DEMO] {eq_name} {freq} Inspection & Overhaul",
                equipment_system=eq_sys,
                frequency=freq,
                estimated_hours=round(1.5 + (j_idx % 5) * 0.5, 1),
                assigned_engineer=eng,
                ticketing_target="Built-in Marine Desk [DEMO]",
                ticket_id=f"DEMO-TKT-{j_idx + 1:03d}",
                status=st,
                manual_page=(j_idx % 15) + 1,
                confidence=0.92,
                review_status="approved",
            )
        )

    db.commit()
    return {"ok": True, "alreadySeeded": False, "counts": get_demo_counts(db)}
