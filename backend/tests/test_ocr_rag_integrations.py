import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

os.environ.setdefault("DATABASE_URL", "sqlite:///./test_ocr_rag_integrations.db")
os.environ.setdefault("ENABLE_RAPIDOCR", "false")

from fastapi.testclient import TestClient

from app.db import SessionLocal
from app.main import app
from app.models import DocumentRecord, ExtractedFieldRecord, OCRJob, UsageCostRecord
from app.services.ocr.document_router import detect_document_format, route_and_extract
from app.services.ocr.provider_registry import get_ocr_provider, list_ocr_providers
from app.services.ocr.quality_evaluator import (
    classify_quality_gate,
    evaluate_extraction_field,
    evaluate_ocr_page,
)


def test_ocr_provider_registry_and_low_ram_safety():
    providers = list_ocr_providers()
    ids = {p["id"] for p in providers}
    assert {"rapidocr", "ppocr_v6_medium", "paddleocr_vl", "mistral_ocr"}.issubset(ids)

    rapid = get_ocr_provider("rapidocr")
    ok, reason = rapid.is_available()
    assert ok is True
    assert "ENABLE_RAPIDOCR" in reason

    v6 = get_ocr_provider("ppocr_v6_medium")
    v6_ok, _ = v6.is_available()
    assert v6_ok is False

    mistral = get_ocr_provider("mistral_ocr")
    m_ok, _ = mistral.is_available()
    assert isinstance(m_ok, bool)


def test_quality_evaluator_and_document_router():
    assert classify_quality_gate(0.92, True, 120) == "VERIFIED"
    assert classify_quality_gate(0.75, True, 120) == "NEEDS_REVIEW"
    assert classify_quality_gate(0.40, True, 120) == "REJECTED"
    assert classify_quality_gate(0.95, True, 5) == "REJECTED"

    q_good = evaluate_ocr_page("Replace Mechanical Seal Kit P/N CP-4481-A Qty 2 CRITICAL", 0.94, 4)
    assert q_good["needs_retry"] is False
    assert q_good["quality_score"] > 0.85

    q_bad = evaluate_ocr_page("...", 0.45, 0)
    assert q_bad["needs_retry"] is True
    assert "sparse_text" in q_bad["reasons"]

    field_meta = evaluate_extraction_field(
        field_name="part_number",
        field_value="CP-4481-A",
        confidence=0.91,
        ocr_provider="native-pdf",
        ocr_model_version="pypdf-v1",
    )
    assert field_meta["verification_status"] == "VERIFIED"
    assert field_meta["review_status"] == "approved"

    assert detect_document_format("manual.PDF") == "pdf"
    assert detect_document_format("scan.png") == "image"
    assert detect_document_format("parts.xlsx") == "xlsx"
    assert detect_document_format("schedule.csv") == "csv"

    txt_res = route_and_extract(
        filename="pump_manual.txt",
        raw_bytes=b"Cargo Pump Seal P/N CP-4481-A Qty 2 CRITICAL every 4000 Hrs",
    )
    assert txt_res["total_pages"] == 1
    assert "CP-4481-A" in txt_res["pages"][0]["text"]

    img_res = route_and_extract(filename="scan.png", raw_bytes=b"\x89PNG\r\n\x1a\n")
    assert "rapidocr" in img_res["engine"]


def test_integrations_vessels_jobs_and_bm25_rag():
    with TestClient(app) as client:
        # Integrations & OCR providers
        int_res = client.get("/api/integrations")
        assert int_res.status_code == 200
        int_data = int_res.json()
        assert len(int_data["items"]) >= 4
        assert len(int_data["ocrProviders"]) >= 4

        patch_res = client.patch("/api/integrations/n8n_orchestrator", json={"enabled": True})
        assert patch_res.status_code == 200
        assert patch_res.json()["enabled"] is True

        # Vessels with IMO & flag
        v_res = client.get("/api/vessels")
        assert v_res.status_code == 200
        vessels = v_res.json()["items"]
        assert len(vessels) >= 3
        assert any(v["imoNumber"] == "IMO 9842107" for v in vessels)

        # Trigger pipeline via REST call
        call_res = client.post(
            "/api/pipeline/call",
            json={
                "vesselName": "MV Pacific Horizon",
                "manualName": "BM25_Test_Manual.txt",
                "text": "Section 9.9 Ballast UV Lamp Quartz Sleeve P/N BWTS-999-UV Qty 3 CRITICAL Monthly inspection.",
            },
        )
        assert call_res.status_code == 200
        ex_id = call_res.json()["executionId"]

        # Verify durable OCRJob, DocumentRecord, UsageCostRecord, ExtractedFieldRecord
        db = SessionLocal()
        try:
            job = db.query(OCRJob).filter(OCRJob.execution_id == ex_id).first()
            doc = db.query(DocumentRecord).filter(DocumentRecord.execution_id == ex_id).first()
            cost = db.query(UsageCostRecord).filter(UsageCostRecord.execution_id == ex_id).first()
            fields = db.query(ExtractedFieldRecord).filter(ExtractedFieldRecord.execution_id == ex_id).all()
            assert job is not None and job.status == "completed"
            assert doc is not None and doc.filename == "BM25_Test_Manual.txt"
            assert cost is not None and cost.savings_usd >= 0.0
            assert len(fields) >= 1
            job_id = job.id
        finally:
            db.close()

        jobs_res = client.get("/api/jobs")
        assert jobs_res.status_code == 200
        assert any(j["id"] == job_id for j in jobs_res.json()["items"])

        # BM25 RAG chat query
        rag_res = client.post(
            "/api/knowledge/chat",
            json={"question": "BWTS-999-UV Ballast UV Lamp", "vessel_name": "MV Pacific Horizon"},
        )
        assert rag_res.status_code == 200
        rag_data = rag_res.json()
        assert len(rag_data["citations"]) >= 1
        assert rag_data["citations"][0]["score"] > 0
        assert "BWTS-999-UV" in rag_data["citations"][0]["excerpt"] or "BM25_Test_Manual" in rag_data["citations"][0]["manual_name"]

        # Global Search across vessels, documents, parts, jobs, executions
        s_res = client.get("/api/search", params={"q": "BWTS-999-UV"})
        assert s_res.status_code == 200
        assert len(s_res.json()["parts"]) >= 1

        # Documents library
        d_res = client.get("/api/documents")
        assert d_res.status_code == 200
        assert any(d["filename"] == "BM25_Test_Manual.txt" for d in d_res.json()["items"])

        # Operational Reports Summary + CSV Export
        r_res = client.get("/api/reports/summary", params={"range": "30d"})
        assert r_res.status_code == 200
        rep = r_res.json()
        assert rep["fleet"]["vesselCount"] >= 3
        assert rep["ocrAndDocuments"]["documentsProcessed"] >= 1

        csv_res = client.get("/api/reports/export.csv", params={"range": "30d"})
        assert csv_res.status_code == 200
        assert "text/csv" in csv_res.headers.get("content-type", "")
        assert "AgenticFoundry" in csv_res.text or "Fleet" in csv_res.text

        # Malformed / no-startxref PDF upload must recover cleanly (HTTP 200, never 500)
        bad_pdf_res = client.post(
            "/api/pipeline/upload",
            files={"file": ("PREM_M.pdf", b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF", "application/pdf")},
            data={"vessel_name": "MV Pacific Horizon"},
        )
        assert bad_pdf_res.status_code == 200
        assert bad_pdf_res.json()["ok"] is True

        # Equipment Registry (GET + POST)
        eq_get = client.get("/api/equipment")
        assert eq_get.status_code == 200
        assert len(eq_get.json()["items"]) >= 4

        eq_post = client.post(
            "/api/equipment",
            json={
                "vessel_name": "MV Pacific Horizon",
                "name": "Aux Feed Pump",
                "manufacturer": "Grundfos",
                "model_number": "CR-45",
                "serial_number": "SN-GF-01",
                "equipment_system": "EQUIPMENT/AUX BOILER",
            },
        )
        assert eq_post.status_code == 200
        assert eq_post.json()["name"] == "Aux Feed Pump"

        # OCR Quality Dashboard
        oq_res = client.get("/api/ocr/quality")
        assert oq_res.status_code == 200
        oq_data = oq_res.json()
        assert oq_data["pagesProcessed"] >= 1
        assert oq_data["totalDocuments"] >= 1
