from unittest.mock import AsyncMock, patch
from app.db import SessionLocal
from app.models import AppSetting, Execution, Workflow
from tests.conftest import login_token


def test_webhook_only_mode_seeding_and_health(client):
    db = SessionLocal()
    wfs = db.query(Workflow).all()
    assert len(wfs) >= 1
    assert any(w.id == "smart-support-ticket" and w.is_default for w in wfs)
    db.close()

    with patch("app.services.n8n_client.N8NClient.check_webhook_health", new=AsyncMock(return_value=(True, 200, "ok"))):
        h = client.get("/api/health")
        assert h.status_code == 200
        data = h.json()
        assert data["mode"] == "webhook_only"
        assert data["n8n"]["reachable"] is True
        assert data["n8n"]["webhookStatus"] == 200


def test_run_workflow_records_execution_without_api_key(client):
    token = login_token(client)
    h = {"Authorization": f"Bearer {token}"}

    mock_output = {
        "valid": True,
        "executionId": "exec-trial-101",
        "category": "Billing",
        "tokens": {"prompt": 80, "completion": 20, "total": 100},
    }
    with patch("app.services.n8n_client.N8NClient.trigger_webhook", new=AsyncMock(return_value=mock_output)):
        resp = client.post(
            "/api/workflows/run",
            json={"workflow_id": "smart-support-ticket", "mode": "ticket", "payload": {"email": "a@b.com"}},
            headers=h,
        )
        assert resp.status_code == 200
        assert resp.json()["executionId"] == "exec-trial-101"

    db = SessionLocal()
    ex = db.query(Execution).filter(Execution.id == "exec-trial-101").first()
    assert ex is not None
    assert ex.status == "success"
    assert ex.total_tokens == 100
    assert ex.estimated_cost_usd > 0
    assert ex.triggered_by_name == "Admin"
    db.close()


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
            "workflowId": "smart-support-ticket",
            "status": "success",
            "durationMs": 1250,
            "output": {"ticketId": "TKT-1", "tokens": {"prompt": 50, "completion": 25, "total": 75}},
        },
        headers={"X-Webhook-Secret": "my-secret"},
    )
    assert ok.status_code == 200
    assert ok.json()["executionId"] == "ing-1"
