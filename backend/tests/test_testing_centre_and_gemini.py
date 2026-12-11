import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

os.environ.setdefault("DATABASE_URL", "sqlite:///./test_testing_centre.db")
os.environ.setdefault("ENABLE_RAPIDOCR", "false")

from fastapi.testclient import TestClient

from app.db import SessionLocal
from app.main import app
from app.models import SparePart
from app.services.gemini_service import gemini_service


def test_testing_mode_demo_data_isolation_and_suites():
    with TestClient(app) as client:
        # 1. Initial status (key must never be leaked)
        st = client.get("/api/testing/status")
        assert st.status_code == 200
        st_json = st.json()
        assert st_json["testingMode"] in ("demo_mock", "live_gemini")
        assert "api_key" not in str(st_json["gemini"]).lower()

        # 2. Switch mode back and forth without losing data
        m1 = client.post("/api/testing/mode", json={"mode": "live_gemini"})
        assert m1.status_code == 200
        assert m1.json()["testingMode"] == "live_gemini"
        m2 = client.post("/api/testing/mode", json={"mode": "demo_mock"})
        assert m2.status_code == 200
        assert m2.json()["testingMode"] == "demo_mock"

        # 3. Insert a real non-demo SparePart to verify demo reset preserves real data
        db = SessionLocal()
        try:
            db.add(
                SparePart(
                    vessel_name="MV Pacific Horizon",
                    part_number="REAL-KEEP-999",
                    part_name="Real Operator Part",
                    equipment_system="EQUIPMENT/MAIN ENGINE",
                    quantity_required=1,
                    criticality="HIGH",
                    manual_page=1,
                    confidence=0.99,
                    review_status="approved",
                )
            )
            db.commit()
        finally:
            db.close()

        # 4. Generate 100+ demo records
        gen = client.post("/api/testing/demo/generate")
        assert gen.status_code == 200
        counts = gen.json()["counts"]
        assert counts["vessels"] >= 5
        assert counts["equipment"] >= 10
        assert counts["parts"] >= 100
        assert counts["jobs"] >= 80
        assert counts["documents"] >= 20
        assert counts["executions"] >= 50

        # 5. Reset demo data and verify REAL-KEEP-999 is untouched
        rst = client.post("/api/testing/demo/reset")
        assert rst.status_code == 200
        assert rst.json()["counts"]["parts"] >= 100

        db = SessionLocal()
        try:
            kept = db.query(SparePart).filter(SparePart.part_number == "REAL-KEEP-999").first()
            assert kept is not None
        finally:
            db.close()

        # 6. Gemini unconfigured safety check
        old_key = os.environ.pop("GEMINI_API_KEY", None)
        try:
            g_test = client.post("/api/testing/gemini/test")
            assert g_test.status_code == 200
            assert g_test.json()["ok"] is False
            assert g_test.json()["status"]["connectionStatus"] == "not_configured"
        finally:
            if old_key is not None:
                os.environ["GEMINI_API_KEY"] = old_key

        # 7. Gemini budget enforcement & reset check
        gemini_service._daily_cost_usd = 5.0
        assert gemini_service.get_status()["budgetExhausted"] is True
        ru = client.post("/api/testing/gemini/reset-usage")
        assert ru.status_code == 200
        assert ru.json()["gemini"]["budgetExhausted"] is False

        # 8. Run All Automated Test Suites (OCR + 30-Q RAG + 6-Agent + Gemini Guard)
        run_res = client.post("/api/testing/run", json={"suite": "all"})
        assert run_res.status_code == 200
        run_data = run_res.json()
        assert run_data["total"] >= 40
        assert run_data["passed"] >= 38
        suites_by_name = {s["suite"]: s for s in run_data["suites"]}
        assert suites_by_name["ocr"]["passed"] == suites_by_name["ocr"]["total"]
        assert suites_by_name["rag"]["total"] == 30
        assert suites_by_name["rag"]["passed"] >= 28
        assert suites_by_name["agents_and_marine"]["passed"] == suites_by_name["agents_and_marine"]["total"]
