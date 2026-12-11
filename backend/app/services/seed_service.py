import json
import os
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    AppSetting,
    Equipment,
    Execution,
    IntegrationConfig,
    KnowledgeChunk,
    MaintenanceJob,
    ModelPricing,
    SparePart,
    User,
    Vessel,
    Workflow,
    WorkflowAccess,
)
from app.security import hash_password

DEFAULT_MODELS = [
    ("gpt-6-luna", 0.10, 0.50, True),
    ("gpt-6-sol", 2.50, 10.00, False),
    ("gpt-4o-mini", 0.15, 0.60, False),
    ("gpt-4o", 2.50, 10.00, False),
]

SEED_WORKFLOWS = [
    ("wf-cargo-pump", "MV Pacific Horizon - Cargo Pumping & Ballast", True),
    ("wf-main-engine", "MT Ocean Vanguard - Main Engine & Aux Boiler", False),
    ("wf-inert-gas", "MV Coral Star - Inert Gas & Deck Machinery", False),
]

SEED_USERS = [
    ("Admin", "admin@example.com", "admin123", "admin"),
    ("Priya", "priya@agenticfoundry.org", "priya123", "user"),
    ("Rahul", "rahul@agenticfoundry.org", "rahul123", "user"),
    ("Anita", "anita@agenticfoundry.org", "anita123", "user"),
]


def ensure_seeded(db: Session) -> None:
    cfg = get_settings()

    setting = db.query(AppSetting).filter(AppSetting.id == 1).first()
    if not setting:
        setting = AppSetting(
            id=1,
            n8n_base_url=cfg.N8N_BASE_URL,
            n8n_api_key=cfg.N8N_API_KEY,
            n8n_webhook_url=cfg.N8N_TICKET_WEBHOOK_URL,
            n8n_webhook_secret=cfg.N8N_WEBHOOK_SECRET,
            orchestrator_mode="native_render",
            ticketing_target="Built-in Marine Desk",
            storage_source="Upload / Local",
            scheduler_enabled=True,
            scheduler_interval_min=15,
            last_sync_at=datetime.now(timezone.utc),
            last_sync_status="ok",
        )
        db.add(setting)

    for name, email, pw, role in SEED_USERS:
        u = db.query(User).filter(User.email == email).first()
        if not u:
            db.add(User(name=name, email=email, password_hash=hash_password(pw), role=role, is_active=True))

    for m_name, p_price, c_price, is_def in DEFAULT_MODELS:
        if not db.query(ModelPricing).filter(ModelPricing.model_name == m_name).first():
            db.add(
                ModelPricing(
                    model_name=m_name,
                    prompt_price_per_1m=p_price,
                    completion_price_per_1m=c_price,
                    is_default=is_def,
                )
            )

    for wf_id, wf_name, is_def in SEED_WORKFLOWS:
        if not db.query(Workflow).filter(Workflow.id == wf_id).first():
            db.add(
                Workflow(
                    id=wf_id,
                    name=wf_name,
                    active=True,
                    webhook_path=wf_id,
                    is_default=is_def,
                )
            )
    db.commit()

    # Grant Priya, Rahul, Anita access to marine workflows
    for email in ("priya@agenticfoundry.org", "rahul@agenticfoundry.org", "anita@agenticfoundry.org"):
        u = db.query(User).filter(User.email == email).first()
        if u and db.query(WorkflowAccess).filter(WorkflowAccess.user_id == u.id).count() == 0:
            for wf_id, _, _ in SEED_WORKFLOWS:
                db.add(WorkflowAccess(workflow_id=wf_id, user_id=u.id))
    db.commit()

    # Seed 3 initial marine extraction runs if executions table is empty
    if db.query(Execution).count() == 0:
        now = datetime.now(timezone.utc)
        initial_runs = [
            (
                "mar-seed-01",
                "wf-cargo-pump",
                "MV Pacific Horizon - Cargo Pumping & Ballast",
                "MV Pacific Horizon",
                "Cargo_Pumping_Ballast_Manual.pdf",
                "success",
                "approved",
                "Priya",
                now - timedelta(hours=5),
                2450,
                1820,
                640,
                "CP-4481-A",
                "Mechanical Seal Kit",
                "EQUIPMENT/MACHINERY/CARGO PUMP",
                "CRITICAL",
                "PM-CP4481-1",
                "Overhaul Cargo Pump Mechanical Seal",
                "4000 Hrs",
                "Section 3.1 Cargo Pump Overhaul: Replace Mechanical Seal Kit P/N CP-4481-A (Qty 2, CRITICAL) every 4000 Hrs. Maintain suction pressure above 1.2 bar.",
            ),
            (
                "mar-seed-02",
                "wf-main-engine",
                "MT Ocean Vanguard - Main Engine & Aux Boiler",
                "MT Ocean Vanguard",
                "Main_Engine_Aux_Boiler_Spec.pdf",
                "success",
                "approved",
                "Rahul",
                now - timedelta(hours=3),
                3120,
                2140,
                780,
                "ME-TC-881",
                "Turbocharger Nozzle Ring",
                "EQUIPMENT/MAIN ENGINE",
                "CRITICAL",
                "PM-METC88-2",
                "Inspect Main Engine Turbocharger Nozzle Ring",
                "4000 Hrs",
                "Section 2.2 Main Engine Turbocharger: Replace Nozzle Ring P/N ME-TC-881 (Qty 1, CRITICAL) every 4000 Hrs. Check exhaust gas temp delta.",
            ),
            (
                "mar-seed-03",
                "wf-inert-gas",
                "MV Coral Star - Inert Gas & Deck Machinery",
                "MV Coral Star",
                "Inert_Gas_Deck_Manual_Scan.png",
                "success",
                "pending",
                "Priya",
                now - timedelta(hours=1),
                4180,
                1490,
                510,
                "IGS-NRV-12",
                "Deck Seal Non-Return Valve",
                "EQUIPMENT/INERT GAS SYSTEM",
                "HIGH",
                "PM-IGSNRV-1",
                "Test Deck Seal Non-Return Valve & Scrubber",
                "Monthly",
                "Section 1.8 Inert Gas Scrubber: Inspect Deck Seal Non-Return Valve P/N IGS-NRV-12 (Qty 1, HIGH) Monthly. Verify oxygen analyzer < 5%.",
            ),
        ]

        for (
            ex_id,
            wf_id,
            wf_name,
            vessel,
            fname,
            status,
            rev_status,
            eng,
            started,
            dur_ms,
            p_tok,
            c_tok,
            pn,
            p_name,
            eq_sys,
            crit,
            j_code,
            j_title,
            freq,
            chunk_txt,
        ) in initial_runs:
            t_tok = p_tok + c_tok
            cost = round((p_tok * 0.9 / 1e6) * 0.10 + (c_tok * 0.9 / 1e6) * 0.50 + (p_tok * 0.1 / 1e6) * 2.50 + (c_tok * 0.1 / 1e6) * 10.00, 6)
            timeline = [
                {"nodeName": "1. Ingestion Agent", "startOffsetMs": 0, "executionTimeMs": int(dur_ms * 0.1), "status": "success", "totalTokens": 0},
                {"nodeName": "2. PP-OCR Agent", "startOffsetMs": int(dur_ms * 0.1), "executionTimeMs": int(dur_ms * 0.35), "status": "success", "totalTokens": 0},
                {"nodeName": "3. Extraction Agent (GPT-6 Luna/Sol)", "startOffsetMs": int(dur_ms * 0.45), "executionTimeMs": int(dur_ms * 0.35), "status": "success", "promptTokens": p_tok, "completionTokens": c_tok, "totalTokens": t_tok},
                {"nodeName": "4. Quality Agent", "startOffsetMs": int(dur_ms * 0.8), "executionTimeMs": int(dur_ms * 0.08), "status": "success", "totalTokens": 0},
                {"nodeName": "5. Ticketing Agent", "startOffsetMs": int(dur_ms * 0.88), "executionTimeMs": int(dur_ms * 0.06), "status": "success", "totalTokens": 0},
                {"nodeName": "6. Knowledge RAG Agent", "startOffsetMs": int(dur_ms * 0.94), "executionTimeMs": int(dur_ms * 0.06), "status": "success", "totalTokens": 0},
            ]
            conf = 0.76 if rev_status == "pending" else 0.94
            out_json = {
                "vesselName": vessel,
                "manual": fname,
                "avgConfidence": conf,
                "needsReview": rev_status == "pending",
                "partsExtracted": [{"part_number": pn, "part_name": p_name, "equipment_system": eq_sys, "criticality": crit, "confidence": conf}],
                "maintenanceJobs": [{"job_code": j_code, "job_title": j_title, "frequency": freq, "assigned_engineer": eng}],
            }
            db.add(
                Execution(
                    id=ex_id,
                    workflow_id=wf_id,
                    workflow_name=wf_name,
                    status=status,
                    mode="upload",
                    started_at=started,
                    stopped_at=started + timedelta(milliseconds=dur_ms),
                    duration_ms=dur_ms,
                    prompt_tokens=p_tok,
                    completion_tokens=c_tok,
                    total_tokens=t_tok,
                    estimated_cost_usd=cost,
                    model_name="gpt-6-luna (90%) / gpt-6-sol (10%)",
                    triggered_by_user_id=1,
                    triggered_by_name=eng,
                    final_output_json=json.dumps(out_json),
                    node_timeline_json=json.dumps(timeline),
                    review_status=rev_status,
                    is_anomaly=(rev_status == "pending"),
                    anomaly_reason="Low OCR confidence (0.76 < 0.82)" if rev_status == "pending" else None,
                    has_full_data=True,
                    synced_at=started,
                )
            )
            db.flush()
            db.add(
                SparePart(
                    execution_id=ex_id,
                    vessel_name=vessel,
                    part_number=pn,
                    part_name=p_name,
                    equipment_system=eq_sys,
                    quantity_required=2 if crit == "CRITICAL" else 1,
                    criticality=crit,
                    manual_page=1,
                    confidence=conf,
                    review_status=rev_status,
                )
            )
            db.add(
                MaintenanceJob(
                    execution_id=ex_id,
                    vessel_name=vessel,
                    job_code=j_code,
                    job_title=j_title,
                    equipment_system=eq_sys,
                    frequency=freq,
                    estimated_hours=2.5,
                    assigned_engineer=eng,
                    ticketing_target="Built-in Marine Desk",
                    ticket_id=f"TKT-{ex_id[-2:].upper()}01",
                    status="Ticket Dispatched" if rev_status == "approved" else "Scheduled",
                    manual_page=1,
                    confidence=conf,
                    review_status=rev_status,
                )
            )
            db.add(
                KnowledgeChunk(
                    execution_id=ex_id,
                    vessel_name=vessel,
                    manual_name=fname,
                    page_number=1,
                    equipment_system=eq_sys,
                    content=chunk_txt,
                    keywords=f"{vessel} {pn} {p_name} {eq_sys}",
                )
            )
        db.commit()

    seed_vessels = [
        ("MV Pacific Horizon", "IMO 9842107", "Bulk Carrier", "Marshall Islands", "Pacific Fleet", "wf-cargo-pump", 94.2),
        ("MT Ocean Vanguard", "IMO 9765432", "Product Tanker", "Singapore", "Tanker Fleet", "wf-main-engine", 91.8),
        ("MV Coral Star", "IMO 9910456", "Container Feeder", "Panama", "Pacific Fleet", "wf-inert-gas", 96.5),
    ]
    for v_name, imo, v_type, flag, fleet, wf_id, score in seed_vessels:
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

    mistral_key = bool((os.getenv("MISTRAL_API_KEY") or "").strip())
    rapidocr_enabled = os.getenv("ENABLE_RAPIDOCR", "false").lower() in ("1", "true", "yes")
    seed_integrations = [
        ("native_pdf", "Native Digital PDF & Office Parser", "ocr", True, "active", None, "pypdf + python-docx + openpyxl (low-RAM)"),
        ("rapidocr", "RapidOCR PP-OCRv4 (ONNX)", "ocr", rapidocr_enabled, "active" if rapidocr_enabled else "standby", None, "Set ENABLE_RAPIDOCR=true on >=1GB RAM instances"),
        ("mistral_ocr", "Mistral OCR Cloud", "ocr", mistral_key, "active" if mistral_key else "not_configured", "https://api.mistral.ai/v1/ocr", "Configured via MISTRAL_API_KEY" if mistral_key else "Set MISTRAL_API_KEY to enable cloud OCR"),
        ("n8n_orchestrator", "n8n Cloud / Self-Hosted Webhook", "orchestrator", False, "standby", cfg.N8N_TICKET_WEBHOOK_URL, "Optional external workflow hookup"),
        ("marine_desk", "Built-in Marine Maintenance Desk", "ticketing", True, "active", None, "Native ticket dispatch & workload balancing"),
    ]
    for key, name, cat, enabled, status, url, summary in seed_integrations:
        if not db.query(IntegrationConfig).filter(IntegrationConfig.key == key).first():
            db.add(
                IntegrationConfig(
                    key=key,
                    name=name,
                    category=cat,
                    enabled=enabled,
                    status=status,
                    endpoint_url=url,
                    config_summary=summary,
                    last_checked_at=datetime.now(timezone.utc),
                )
            )

    if db.query(Equipment).count() == 0:
        seed_eq = [
            ("MV Pacific Horizon", "Cargo Pump #1", "Shinko Ind.", "KV-350M", "SN-CP-4481", "EQUIPMENT/MACHINERY/CARGO PUMP"),
            ("MV Pacific Horizon", "Ballast UV Reactor", "Alfa Laval", "PureBallast 3.2", "SN-BWTS-102", "EQUIPMENT/HULL PIPING/BALLAST WATER TREATMENT"),
            ("MT Ocean Vanguard", "Main Engine Turbocharger", "MAN Energy", "TCR20", "SN-ME-881", "EQUIPMENT/MAIN ENGINE"),
            ("MV Coral Star", "Inert Gas Scrubber", "Kongsberg Maritime", "IGS-2000", "SN-IGS-55", "EQUIPMENT/INERT GAS SYSTEM"),
        ]
        for v_name, e_name, mfg, mdl, sn, sys_cat in seed_eq:
            db.add(
                Equipment(
                    vessel_name=v_name,
                    name=e_name,
                    manufacturer=mfg,
                    model_number=mdl,
                    serial_number=sn,
                    equipment_system=sys_cat,
                    status="operational",
                )
            )
    db.commit()

    if os.getenv("DEMO_AUTO_SEED", "true").lower() in ("1", "true", "yes"):
        from app.services.mock_data_service import generate_demo_data

        generate_demo_data(db)
