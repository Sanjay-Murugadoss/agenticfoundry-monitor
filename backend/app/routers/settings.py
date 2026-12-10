import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.config import is_api_key_configured
from app.db import get_db
from app.models import ModelPricing, User
from app.schemas import ModelPricingRequest, UpdateSettingsRequest
from app.security import get_client_ip, log_activity, require_admin
from app.services.n8n_client import N8NClient
from app.services.sync_service import get_app_setting

router = APIRouter(prefix="/api/settings", tags=["settings"])


@router.get("")
def get_settings_endpoint(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    s = get_app_setting(db)
    return {
        "n8n_base_url": s.n8n_base_url,
        "n8n_api_key_masked": "••••••••••••" if is_api_key_configured(s.n8n_api_key) else "",
        "has_api_key": is_api_key_configured(s.n8n_api_key),
        "n8n_webhook_url": s.n8n_webhook_url,
        "n8n_webhook_secret_masked": "••••••••••••" if s.n8n_webhook_secret else "",
        "has_webhook_secret": bool(s.n8n_webhook_secret),
        "default_workflow_id": s.default_workflow_id,
        "timezone": s.timezone,
        "currency": s.currency,
        "usd_to_inr_rate": s.usd_to_inr_rate,
        "refresh_interval_sec": s.refresh_interval_sec,
        "sync_interval_sec": s.sync_interval_sec,
        "daily_budget_usd": s.daily_budget_usd,
        "monthly_budget_usd": s.monthly_budget_usd,
        "spike_multiplier": s.spike_multiplier,
        "failure_burst_threshold": s.failure_burst_threshold,
        "alert_webhook_url_masked": "••••••••••••" if s.alert_webhook_url else "",
        "has_alert_webhook": bool(s.alert_webhook_url),
        "orchestrator_mode": s.orchestrator_mode,
        "ticketing_target": s.ticketing_target,
        "storage_source": s.storage_source,
        "scheduler_enabled": s.scheduler_enabled,
        "scheduler_interval_min": s.scheduler_interval_min,
        "last_sync_at": s.last_sync_at.isoformat() if s.last_sync_at else None,
    }


@router.patch("")
def update_settings_endpoint(
    body: UpdateSettingsRequest,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    s = get_app_setting(db)
    if body.n8n_base_url is not None:
        s.n8n_base_url = body.n8n_base_url.strip().rstrip("/")
    if body.n8n_api_key is not None and body.n8n_api_key.strip() and not body.n8n_api_key.startswith("••••"):
        s.n8n_api_key = body.n8n_api_key.strip()
    if body.n8n_webhook_url is not None:
        s.n8n_webhook_url = body.n8n_webhook_url.strip()
    if body.n8n_webhook_secret is not None and body.n8n_webhook_secret.strip() and not body.n8n_webhook_secret.startswith("••••"):
        s.n8n_webhook_secret = body.n8n_webhook_secret.strip()
    if body.default_workflow_id is not None:
        s.default_workflow_id = body.default_workflow_id
    if body.timezone is not None:
        s.timezone = body.timezone.strip()
    if body.currency in ("USD", "INR"):
        s.currency = body.currency
    if body.usd_to_inr_rate is not None:
        s.usd_to_inr_rate = body.usd_to_inr_rate
    if body.refresh_interval_sec is not None:
        s.refresh_interval_sec = body.refresh_interval_sec
    if body.sync_interval_sec is not None:
        s.sync_interval_sec = max(15, body.sync_interval_sec)
    if body.daily_budget_usd is not None:
        s.daily_budget_usd = body.daily_budget_usd
    if body.monthly_budget_usd is not None:
        s.monthly_budget_usd = body.monthly_budget_usd
    if body.spike_multiplier is not None:
        s.spike_multiplier = body.spike_multiplier
    if body.failure_burst_threshold is not None:
        s.failure_burst_threshold = body.failure_burst_threshold
    if body.alert_webhook_url is not None and not body.alert_webhook_url.startswith("••••"):
        s.alert_webhook_url = body.alert_webhook_url.strip()
    if body.orchestrator_mode in ("native_render", "n8n_later"):
        s.orchestrator_mode = body.orchestrator_mode
    if body.ticketing_target is not None:
        s.ticketing_target = body.ticketing_target.strip()
    if body.storage_source is not None:
        s.storage_source = body.storage_source.strip()
    if body.scheduler_enabled is not None:
        s.scheduler_enabled = body.scheduler_enabled
    if body.scheduler_interval_min is not None:
        s.scheduler_interval_min = max(1, body.scheduler_interval_min)

    db.commit()
    log_activity(db, "admin_change", "Updated application settings", user=admin, ip_address=get_client_ip(request))
    return {"ok": True}


@router.post("/test-connection")
async def test_n8n_connection(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    s = get_app_setting(db)
    client = N8NClient(s.n8n_base_url, s.n8n_api_key, s.n8n_webhook_url, s.n8n_webhook_secret)
    h = await client.check_health()
    if h["reachable"] and h["mode"] == "webhook_only":
        s.last_sync_status = "ok"
        s.last_sync_error = None
        db.commit()
    return {
        "connected": h["reachable"],
        "n8nConnected": h["reachable"],
        "reachable": h["reachable"],
        "mode": h["mode"],
        "webhookStatus": h["webhookStatus"],
        "message": h["message"],
    }


@router.post("/test-alert-webhook")
async def test_alert_webhook(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    s = get_app_setting(db)
    if not s.alert_webhook_url:
        raise HTTPException(status_code=400, detail="Alert webhook URL not configured")
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(
                s.alert_webhook_url,
                json={"text": "AgenticFoundry Monitor: Test alert webhook notification."},
            )
            return {"ok": resp.status_code < 400, "status_code": resp.status_code}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@router.get("/models")
def list_models(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    rows = db.query(ModelPricing).order_by(ModelPricing.id.asc()).all()
    return [
        {
            "id": m.id,
            "model_name": m.model_name,
            "prompt_price_per_1m": m.prompt_price_per_1m,
            "completion_price_per_1m": m.completion_price_per_1m,
            "is_default": m.is_default,
        }
        for m in rows
    ]


@router.post("/models")
def upsert_model(
    body: ModelPricingRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if body.is_default:
        db.query(ModelPricing).update({ModelPricing.is_default: False})
    existing = db.query(ModelPricing).filter(ModelPricing.model_name == body.model_name.strip()).first()
    if existing:
        existing.prompt_price_per_1m = body.prompt_price_per_1m
        existing.completion_price_per_1m = body.completion_price_per_1m
        existing.is_default = body.is_default
    else:
        existing = ModelPricing(
            model_name=body.model_name.strip(),
            prompt_price_per_1m=body.prompt_price_per_1m,
            completion_price_per_1m=body.completion_price_per_1m,
            is_default=body.is_default,
        )
        db.add(existing)
    db.commit()
    db.refresh(existing)
    return {"id": existing.id, "model_name": existing.model_name}


@router.delete("/models/{model_id}")
def delete_model(model_id: int, _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    m = db.query(ModelPricing).filter(ModelPricing.id == model_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")
    db.delete(m)
    db.commit()
    return {"ok": True}
