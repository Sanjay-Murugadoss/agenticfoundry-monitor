import json
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.config import is_api_key_configured
from app.models import ActivityLog, AppSetting, Execution, Workflow
from app.services.anomaly_service import dispatch_alert_webhook, evaluate_anomalies
from app.services.cost_service import get_model_pricing
from app.services.event_bus import event_bus
from app.services.n8n_client import N8NClient
from app.services.parser import parse_execution_data


def get_app_setting(db: Session) -> AppSetting:
    setting = db.query(AppSetting).filter(AppSetting.id == 1).first()
    if not setting:
        setting = AppSetting(id=1)
        db.add(setting)
        db.commit()
        db.refresh(setting)
    return setting


def prune_old_activity_logs(db: Session, days: int = 7) -> int:
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    deleted = db.query(ActivityLog).filter(ActivityLog.created_at < cutoff).delete()
    db.commit()
    return deleted


def _append_sync_history(setting: AppSetting, entry: dict) -> None:
    try:
        history = json.loads(setting.sync_history_json or "[]")
        if not isinstance(history, list):
            history = []
    except Exception:
        history = []
    history.insert(0, entry)
    setting.sync_history_json = json.dumps(history[:10])


async def sync_from_n8n(db: Session) -> dict:
    setting = get_app_setting(db)
    if not setting.n8n_base_url or not is_api_key_configured(setting.n8n_api_key):
        prune_old_activity_logs(db, days=7)
        setting.last_sync_at = datetime.now(timezone.utc)
        setting.last_sync_status = "ok"
        setting.last_sync_error = None
        db.commit()
        return {
            "synced": True,
            "mode": "webhook_only",
            "message": "Webhook telemetry mode active (no n8n REST API key required).",
            "workflows": 0,
            "executions": 0,
        }

    client = N8NClient(
        base_url=setting.n8n_base_url,
        api_key=setting.n8n_api_key,
        webhook_url=setting.n8n_webhook_url,
        webhook_secret=setting.n8n_webhook_secret,
    )

    model_name, prompt_price, completion_price = get_model_pricing(db)
    wf_count = 0
    ex_count = 0
    started_ts = datetime.now(timezone.utc)

    try:
        workflows = await client.list_workflows()
        wf_names: dict[str, str] = {}
        for wf in workflows:
            wf_id = str(wf.get("id"))
            if not wf_id:
                continue
            wf_name = wf.get("name") or f"Workflow {wf_id}"
            wf_names[wf_id] = wf_name
            existing = db.query(Workflow).filter(Workflow.id == wf_id).first()
            raw_json = json.dumps(wf)
            if existing:
                existing.name = wf_name
                existing.active = bool(wf.get("active", False))
                existing.raw_json = raw_json
                existing.synced_at = datetime.now(timezone.utc)
            else:
                db.add(
                    Workflow(
                        id=wf_id,
                        name=wf_name,
                        active=bool(wf.get("active", False)),
                        raw_json=raw_json,
                    )
                )
            wf_count += 1
        db.commit()

        exec_resp = await client.list_executions(limit=50)
        raw_execs = exec_resp.get("data") or []
        for ex in raw_execs:
            ex_id = str(ex.get("id"))
            wf_id = str(ex.get("workflowId") or "")
            if not ex_id or not wf_id:
                continue

            if not db.query(Workflow).filter(Workflow.id == wf_id).first():
                db.add(Workflow(id=wf_id, name=wf_names.get(wf_id, f"Workflow {wf_id}"), active=True))
                db.commit()

            existing_ex = db.query(Execution).filter(Execution.id == ex_id).first()
            detail = ex
            if not existing_ex or not existing_ex.has_full_data:
                try:
                    detail = await client.get_execution(ex_id, include_data=True)
                except Exception:
                    pass

            parsed = parse_execution_data(
                detail,
                prompt_price_per_1m=prompt_price,
                completion_price_per_1m=completion_price,
                default_model=model_name,
            )

            if existing_ex:
                for k, v in parsed.items():
                    setattr(existing_ex, k, v)
                existing_ex.workflow_name = wf_names.get(wf_id, existing_ex.workflow_name)
                existing_ex.synced_at = datetime.now(timezone.utc)
            else:
                db.add(
                    Execution(
                        id=ex_id,
                        workflow_id=wf_id,
                        workflow_name=wf_names.get(wf_id, f"Workflow {wf_id}"),
                        **parsed,
                    )
                )
            ex_count += 1

        db.commit()

        new_alerts = evaluate_anomalies(db, setting)
        for alert in new_alerts:
            await dispatch_alert_webhook(setting.alert_webhook_url, alert)
            await event_bus.publish(
                "alert_created",
                {"id": alert.id, "title": alert.title, "severity": alert.severity},
            )

        setting.last_sync_at = datetime.now(timezone.utc)
        setting.last_sync_status = "ok"
        setting.last_sync_error = None
        _append_sync_history(
            setting,
            {
                "at": started_ts.isoformat(),
                "status": "ok",
                "workflows": wf_count,
                "executions": ex_count,
            },
        )
        db.commit()

        await event_bus.publish("sync_completed", {"workflows": wf_count, "executions": ex_count})
        return {"synced": True, "workflows": wf_count, "executions": ex_count}
    except Exception as exc:
        setting.last_sync_status = "error"
        setting.last_sync_error = str(exc)
        _append_sync_history(
            setting,
            {
                "at": started_ts.isoformat(),
                "status": "error",
                "error": str(exc),
            },
        )
        db.commit()
        return {"synced": False, "reason": str(exc), "workflows": wf_count, "executions": ex_count}
