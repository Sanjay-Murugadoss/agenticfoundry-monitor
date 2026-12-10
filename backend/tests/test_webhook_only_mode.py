import json
from unittest.mock import AsyncMock, patch
from app.config import is_api_key_configured
from app.db import SessionLocal
from app.models import AppSetting, Execution, Workflow
from tests.conftest import login_token


def test_webhook_only_mode_seeding_and_health(client):
    assert is_api_key_configured("") is False
    assert is_api_key_configured("none") is False
    assert is_api_key_configured("NULL") is False
    assert is_api_key_configured("disabled") is False
    assert is_api_key_configured("real-key-123") is True

    db = SessionLocal()
    wfs = db.query(Workflow).all()
    assert any(w.id == "wf-cargo-pump" and w.is_default for w in wfs)
    s = db.query(AppSetting).filter(AppSetting.id == 1).first()
    s.orchestrator_mode = "n8n_later"
    s.n8n_api_key = "none"
    db.commit()
    db.close()

    with patch("app.services.n8n_client.N8NClient.check_webhook_health", new=AsyncMock(return_value=(True, 200, "ok"))):
        h = client.get("/api/health")
        assert h.status_code == 200
        data = h.json()
        assert data["mode"] == "webhook_only"
        assert data["n8nConnected"] is True
        assert data["hasApiKey"] is False
        assert data["n8n"]["webhookStatus"] == 200


def test_run_workflow_persists_nested_execution_metrics_and_retry(client):
    token = login_token(client)
    h = {"Authorization": f"Bearer {token}"}

    db = SessionLocal()
    s = db.query(AppSetting).filter(AppSetting.id == 1).first()
    s.orchestrator_mode = "n8n_later"
    db.commit()
    db.close()

    mock_output = {
        "success": True,
        "message": "Ticket validated and classified successfully.",
        "requestId": "req-1",
        "ticketNumber": "TKT-20261210-0001",
        "category": "BILLING",
        "priority": "HIGH",
        "tokenUsage": {"prompt": 54, "completion": 72, "total": 126},
        "execution": {
            "executionId": "12",
            "workflowName": "AgenticFoundry - Smart Support & Automation",
            "status": "SUCCESS",
            "startedAt": "2026-12-10T11:00:00Z",
            "completedAt": "2026-12-10T11:00:02Z",
            "durationMs": 2000,
        },
    }
    with patch("app.services.n8n_client.N8NClient.trigger_webhook", new=AsyncMock(return_value=mock_output)):
        resp = client.post(
            "/api/workflows/run",
            json={"workflow_id": "wf-cargo-pump", "mode": "ticket", "payload": {"email": "a@b.com"}},
            headers=h,
        )
        assert resp.status_code == 200
        assert resp.json()["executionId"] == "12"

    db = SessionLocal()
    ex = db.query(Execution).filter(Execution.id == "12").first()
    assert ex is not None
    assert ex.status == "success"
    assert ex.total_tokens == 126
    assert ex.duration_ms == 2000
    assert ex.estimated_cost_usd > 0
    timeline = json.loads(ex.node_timeline_json)
    assert len(timeline) == 4
    assert timeline[1]["nodeName"] == "Authenticate, Validate & Classify"
    assert timeline[1]["totalTokens"] == 126
    db.close()

    metrics = client.get("/api/dashboard/metrics?range=7d", headers=h).json()
    assert metrics["kpis"]["executions"]["value"] >= 1
    assert metrics["kpis"]["tokensUsed"]["value"] >= 126

    detail = client.get("/api/executions/12", headers=h).json()
    assert detail["openInN8nUrl"].endswith("/workflow/wf-cargo-pump/executions/12")

    # Retry in webhook_only mode replays input payload
    replay_output = {**mock_output, "execution": {**mock_output["execution"], "executionId": "13"}}
    with patch("app.services.n8n_client.N8NClient.trigger_webhook", new=AsyncMock(return_value=replay_output)):
        r = client.post("/api/executions/12/retry", headers=h)
        assert r.status_code == 200
        assert r.json()["executionId"] == "13"

    # Fallout review endpoint
    rev = client.patch("/api/executions/12/review", json={"status": "approved", "reviewerNotes": "Looks good"})
    assert rev.status_code == 200
    assert rev.json()["review_status"] == "approved"


def test_webhook_ingest_secret_and_storage(client):
    db = SessionLocal()
    s = db.query(AppSetting).filter(AppSetting.id == 1).first()
    s.n8n_webhook_secret = "my-secret"
    db.commit()
    db.close()

    bad = client.post("/api/webhooks/ingest", json={"executionId": "ing-1"}, headers={"X-Webhook-Secret": "wrong"})
    assert bad.status_code == 401

    ok = client.post(
        "/api/webhooks/ingest",
        json={
            "executionId": "ing-1",
            "workflowId": "ijcMebTqkAFHkzd9",
            "status": "success",
            "durationMs": 1250,
            "output": {"ticketId": "TKT-1", "tokens": {"prompt": 50, "completion": 25, "total": 75}},
        },
        headers={"X-Webhook-Secret": "my-secret"},
    )
    assert ok.status_code == 200
    assert ok.json()["executionId"] == "ing-1"
