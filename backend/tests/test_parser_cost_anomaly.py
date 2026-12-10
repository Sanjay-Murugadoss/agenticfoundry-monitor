from datetime import datetime, timedelta, timezone
from app.db import SessionLocal
from app.models import AppSetting, Execution, Workflow
from app.services.anomaly_service import evaluate_anomalies
from app.services.parser import parse_execution_data


def test_parser_option_a_b_and_waterfall():
    raw = {
        "status": "success",
        "startedAt": "2026-01-01T10:00:00Z",
        "stoppedAt": "2026-01-01T10:00:04Z",
        "data": {
            "resultData": {
                "runData": {
                    "AI Agent": [{"executionTime": 2500, "data": {"main": [[{"json": {"tokenUsage": {"promptTokens": 100, "completionTokens": 40, "totalTokens": 140}}}]]}}],
                    "Code Node": [{"executionTime": 500, "data": {"main": [[{"json": {"tokens": {"prompt": 20, "completion": 10, "total": 30}}}]]}}],
                }
            }
        },
    }
    parsed = parse_execution_data(raw)
    assert parsed["duration_ms"] == 4000
    assert parsed["prompt_tokens"] == 120
    assert parsed["completion_tokens"] == 50
    assert parsed["total_tokens"] == 170
    assert parsed["has_full_data"] is True


def test_anomaly_spike_and_failure_burst():
    db = SessionLocal()
    now = datetime.now(timezone.utc)
    db.add(Workflow(id="wf-a", name="WF A", active=True))
    for i in range(6):
        db.add(
            Execution(
                id=f"ex-{i}",
                workflow_id="wf-a",
                status="error" if i < 3 else "success",
                started_at=now - timedelta(minutes=i),
                duration_ms=20000 if i == 0 else 1000,
                estimated_cost_usd=0.01,
            )
        )
    db.commit()
    setting = db.query(AppSetting).filter(AppSetting.id == 1).first()
    alerts = evaluate_anomalies(db, setting)
    types = {a.alert_type for a in alerts}
    assert "duration_spike" in types
    assert "failure_burst" in types
    db.close()
