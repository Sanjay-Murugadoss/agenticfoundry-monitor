import json
import time
from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import is_api_key_configured
from app.db import get_db
from app.models import ActivityLog, Alert, Execution, User, Workflow
from app.security import require_admin
from app.services.n8n_client import N8NClient
from app.services.sync_service import get_app_setting

router = APIRouter(tags=["health"])


@router.get("/api/health")
async def health_check(db: Session = Depends(get_db)):
    db_ok = False
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False

    setting = get_app_setting(db)
    if setting.orchestrator_mode == "native_render":
        h = {"reachable": True, "mode": "native_render", "webhookStatus": 200, "message": "PP-OCR + Render Engine Active"}
    else:
        client = N8NClient(
            setting.n8n_base_url,
            setting.n8n_api_key,
            setting.n8n_webhook_url,
            setting.n8n_webhook_secret,
        )
        h = await client.check_health()
        if h["reachable"] and h["mode"] == "webhook_only":
            setting.last_sync_status = "ok"
            setting.last_sync_error = None
            db.commit()

    return {
        "status": "ok" if db_ok else "degraded",
        "database": "connected" if db_ok else "error",
        "mode": h["mode"],
        "n8nConnected": h["reachable"],
        "n8n": {
            "connected": h["reachable"],
            "reachable": h["reachable"],
            "mode": h["mode"],
            "webhookStatus": h["webhookStatus"],
            "message": h["message"],
        },
        "hasApiKey": is_api_key_configured(setting.n8n_api_key),
        "lastSyncAt": setting.last_sync_at.isoformat() if setting.last_sync_at else None,
        "lastSyncStatus": setting.last_sync_status,
        "lastSyncError": setting.last_sync_error,
    }


@router.get("/api/diagnostics")
async def get_diagnostics(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    t0 = time.perf_counter()
    db.execute(text("SELECT 1"))
    db_ms = round((time.perf_counter() - t0) * 1000, 2)

    setting = get_app_setting(db)
    client = N8NClient(
        setting.n8n_base_url,
        setting.n8n_api_key,
        setting.n8n_webhook_url,
        setting.n8n_webhook_secret,
    )
    t1 = time.perf_counter()
    h = await client.check_health()
    n8n_ms = round((time.perf_counter() - t1) * 1000, 2)

    try:
        sync_history = json.loads(setting.sync_history_json or "[]")
    except Exception:
        sync_history = []

    return {
        "database": {"status": "connected", "latencyMs": db_ms},
        "n8n": {
            "connected": h["reachable"],
            "reachable": h["reachable"],
            "mode": h["mode"],
            "webhookStatus": h["webhookStatus"],
            "message": h["message"],
            "latencyMs": n8n_ms,
            "baseUrl": setting.n8n_base_url,
        },
        "counts": {
            "workflows": db.query(Workflow).count(),
            "executions": db.query(Execution).count(),
            "alerts": db.query(Alert).count(),
            "activityLogs": db.query(ActivityLog).count(),
            "users": db.query(User).count(),
        },
        "sync": {
            "lastSyncAt": setting.last_sync_at.isoformat() if setting.last_sync_at else None,
            "lastSyncStatus": setting.last_sync_status,
            "lastSyncError": setting.last_sync_error,
            "history": sync_history[:5],
        },
    }
