from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.models import ActivityLog
from app.services.pipeline_engine import MARINE_PRESETS, run_marine_pipeline
from app.services.sync_service import get_app_setting


async def trigger_scheduled_cycle(db: Session, reason: str = "automated") -> dict:
    setting = get_app_setting(db)
    preset = MARINE_PRESETS["cargo-pump"]
    res = await run_marine_pipeline(
        db,
        filename=f"scheduled-{preset['manual_name']}.txt",
        raw_text=preset["text"],
        vessel_name=preset["vessel_name"],
        workflow_id=preset["workflow_id"],
        source_mode="scheduler",
        ticketing_target=setting.ticketing_target,
    )
    now = datetime.now(timezone.utc)
    interval_min = max(1, int(setting.scheduler_interval_min or 15))
    setting.last_scheduler_run_at = now
    setting.next_scheduler_run_at = now + timedelta(minutes=interval_min)
    db.add(
        ActivityLog(
            user_id=1,
            user_name="Scheduler",
            user_email="scheduler@agenticfoundry.org",
            event_type="scheduler_run",
            details=f"Executed {reason} marine cycle -> #{res['executionId']}",
            ip_address="127.0.0.1",
        )
    )
    db.commit()
    return res
