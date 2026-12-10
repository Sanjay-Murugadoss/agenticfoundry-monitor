from datetime import datetime, timedelta, timezone
from app.db import SessionLocal
from app.models import ActivityLog, AppSetting
from app.services.sync_service import prune_old_activity_logs
from tests.conftest import login_token


def test_settings_masking_presets_and_pruning(client):
    token = login_token(client)
    h = {"Authorization": f"Bearer {token}"}

    db = SessionLocal()
    s = db.query(AppSetting).filter(AppSetting.id == 1).first()
    s.n8n_api_key = "secret-key"
    db.add(ActivityLog(event_type="login", details="old", created_at=datetime.now(timezone.utc) - timedelta(days=9)))
    db.commit()
    deleted = prune_old_activity_logs(db, days=7)
    assert deleted >= 1
    db.close()

    settings_data = client.get("/api/settings", headers=h).json()
    assert settings_data["n8n_api_key_masked"] == "••••••••••••"
    assert "secret-key" not in str(settings_data)

    p = client.post("/api/presets", json={"name": "Billing Test", "mode": "ticket", "payload": {"subject": "Refund"}}, headers=h)
    assert p.status_code == 201
    pid = p.json()["id"]
    assert len(client.get("/api/presets", headers=h).json()) == 1
    assert client.delete(f"/api/presets/{pid}", headers=h).status_code == 200
