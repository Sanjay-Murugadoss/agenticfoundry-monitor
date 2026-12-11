from datetime import datetime, timedelta, timezone
from app.db import SessionLocal
from app.models import Execution, Workflow
from tests.conftest import login_token


def test_metrics_diff_and_csv(client):
    token = login_token(client)
    h = {"Authorization": f"Bearer {token}"}

    # Seeded DB has at least 3 initial marine runs (plus demo runs when DEMO_AUTO_SEED=true)
    seeded = client.get("/api/dashboard/metrics?range=7d", headers=h)
    assert seeded.status_code == 200
    base_count = seeded.json()["kpis"]["executions"]["value"]
    assert base_count >= 3

    db = SessionLocal()
    now = datetime.now(timezone.utc)
    db.add(Workflow(id="wf-1", name="Support", active=True))
    db.add(
        Execution(
            id="ex-a",
            workflow_id="wf-1",
            status="success",
            started_at=now - timedelta(hours=2),
            duration_ms=2000,
            total_tokens=100,
            estimated_cost_usd=0.01,
            final_output_json='{"category": "Billing", "priority": "normal"}',
        )
    )
    db.add(
        Execution(
            id="ex-b",
            workflow_id="wf-1",
            status="success",
            started_at=now - timedelta(hours=1),
            duration_ms=4000,
            total_tokens=200,
            estimated_cost_usd=0.02,
            final_output_json='{"category": "Billing", "priority": "high"}',
        )
    )
    db.commit()
    db.close()

    pop = client.get("/api/dashboard/metrics?range=7d", headers=h).json()
    assert pop["kpis"]["executions"]["value"] == base_count + 2

    diff = client.get("/api/executions/compare?a=ex-a&b=ex-b", headers=h)
    assert diff.status_code == 200
    assert diff.json()["deltas"]["duration_ms"] == 2000
    assert "priority" in diff.json()["outputDiff"]["changed"]

    csv_resp = client.get("/api/executions/export.csv", headers=h)
    assert csv_resp.status_code == 200
    assert "ex-a" in csv_resp.text
