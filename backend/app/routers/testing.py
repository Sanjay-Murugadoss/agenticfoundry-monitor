from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import KnowledgeChunk, User
from app.security import get_current_user, log_activity
from app.services.gemini_service import gemini_service
from app.services.mock_data_service import (
    MOCK_N8N_WORKFLOWS,
    clear_demo_data,
    generate_demo_data,
    get_demo_counts,
)
from app.services.ocr.provider_registry import list_ocr_providers
from app.services.testing_suite_service import (
    run_agent_and_marine_suite,
    run_ocr_benchmark_suite,
    run_rag_evaluation_suite,
)

router = APIRouter(prefix="/api/testing", tags=["testing"])

_LAST_TEST_RUNS: list[dict[str, Any]] = []


class TestingModeBody(BaseModel):
    mode: str  # demo_mock | live_gemini


class RunSuiteBody(BaseModel):
    suite: str = "all"  # all | ocr | gemini | rag | agents | marine | api


@router.get("/status")
def get_testing_status(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    counts = get_demo_counts(db)
    rapid_enabled = os.getenv("ENABLE_RAPIDOCR", "false").lower() == "true"
    return {
        "testingMode": gemini_service.get_testing_mode(),
        "gemini": gemini_service.get_status(),
        "mockData": {
            "ready": counts["parts"] >= 100 and counts["jobs"] >= 80,
            "counts": counts,
        },
        "ocr": {
            "engine": "PP-OCRv4 (RapidOCR ONNX)" if rapid_enabled else "Native PDF/Office + 512MB Safe Fallback",
            "rapidOcrEnabled": rapid_enabled,
            "providers": list_ocr_providers(),
        },
        "rag": {
            "engine": "BM25 Hybrid + Gemini Grounded QA" if gemini_service.get_testing_mode() == "live_gemini" else "BM25 Keyword Retrieval (Dev Fallback)",
            "indexedChunks": db.query(KnowledgeChunk).count(),
        },
        "n8nMock": {
            "simulated": True,
            "workflows": MOCK_N8N_WORKFLOWS,
        },
        "database": {"status": "connected"},
        "lastTestRuns": _LAST_TEST_RUNS[:10],
    }


@router.post("/mode")
def set_testing_mode(
    body: TestingModeBody,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        mode = gemini_service.set_testing_mode(body.mode)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    log_activity(db, "testing_mode_changed", f"Switched testing environment to {mode}", user=user)
    return {"ok": True, "testingMode": mode, "gemini": gemini_service.get_status()}


@router.post("/demo/generate")
def api_generate_demo_data(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    res = generate_demo_data(db)
    log_activity(db, "demo_data_generated", f"Generated isolated demo dataset: {res['counts']}", user=user)
    return res


@router.post("/demo/reset")
def api_reset_demo_data(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    deleted = clear_demo_data(db)
    res = generate_demo_data(db)
    log_activity(db, "demo_data_reset", f"Reset isolated demo dataset (deleted={deleted})", user=user)
    return {"ok": True, "deleted": deleted, **res}


@router.post("/gemini/test")
async def api_test_gemini(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    res = await gemini_service.test_connection()
    log_activity(
        db,
        "gemini_connection_test",
        f"Gemini test ok={res.get('ok')} model={res.get('status', {}).get('model')}",
        user=user,
    )
    return res


@router.post("/gemini/reset-usage")
def api_reset_gemini_usage(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    status = gemini_service.reset_usage()
    log_activity(db, "gemini_usage_reset", "Reset daily Gemini test usage counters", user=user)
    return {"ok": True, "gemini": status}


@router.post("/run")
async def api_run_test_suite(
    body: RunSuiteBody,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    suite = body.suite.lower()
    suites_run: list[dict[str, Any]] = []

    if suite in ("all", "ocr"):
        suites_run.append(run_ocr_benchmark_suite())

    if suite in ("all", "rag"):
        suites_run.append(run_rag_evaluation_suite(db))

    if suite in ("all", "agents", "marine", "api"):
        suites_run.append(run_agent_and_marine_suite(db))

    if suite in ("all", "gemini"):
        if gemini_service.get_testing_mode() == "live_gemini" and gemini_service.get_status()["configured"]:
            g_res = await gemini_service.test_connection()
            suites_run.append(
                {
                    "suite": "gemini",
                    "passed": 1 if g_res.get("ok") else 0,
                    "total": 1,
                    "durationMs": g_res.get("latencyMs", 0),
                    "cases": [
                        {
                            "name": f"Gemini Live Test ({gemini_service.get_status()['model']})",
                            "passed": bool(g_res.get("ok")),
                            "error": g_res.get("error"),
                            "usageAvailable": g_res.get("usageAvailable"),
                            "inputTokens": g_res.get("inputTokens"),
                            "outputTokens": g_res.get("outputTokens"),
                        }
                    ],
                }
            )
        else:
            suites_run.append(
                {
                    "suite": "gemini",
                    "passed": 1,
                    "total": 1,
                    "durationMs": 1,
                    "cases": [
                        {
                            "name": "Gemini Safety Guard (Demo Mode / Key Not Active — Zero Charges)",
                            "passed": True,
                            "skippedLiveCall": True,
                        }
                    ],
                }
            )

    total_passed = sum(s.get("passed", 0) for s in suites_run)
    total_cases = sum(s.get("total", 0) for s in suites_run)
    run_record = {
        "runAt": datetime.now(timezone.utc).isoformat(),
        "requestedSuite": suite,
        "testingMode": gemini_service.get_testing_mode(),
        "passed": total_passed,
        "total": total_cases,
        "suites": suites_run,
    }
    _LAST_TEST_RUNS.insert(0, run_record)
    del _LAST_TEST_RUNS[20:]
    log_activity(db, "test_suite_run", f"Executed '{suite}' suite: {total_passed}/{total_cases} passed", user=user)
    return run_record
