from datetime import datetime, timedelta, timezone
import httpx
from sqlalchemy.orm import Session
from app.models import Alert, AppSetting, Execution


async def dispatch_alert_webhook(webhook_url: str, alert: Alert) -> None:
    if not webhook_url:
        return
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            await client.post(
                webhook_url,
                json={
                    "text": f"[{alert.severity.upper()}] {alert.title}: {alert.message}",
                    "alert_type": alert.alert_type,
                    "severity": alert.severity,
                    "workflow_id": alert.workflow_id,
                    "execution_id": alert.execution_id,
                },
            )
    except Exception:
        pass


def _create_alert_if_new(
    db: Session,
    alert_type: str,
    severity: str,
    title: str,
    message: str,
    workflow_id: str | None = None,
    execution_id: str | None = None,
) -> Alert | None:
    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    existing = (
        db.query(Alert)
        .filter(
            Alert.alert_type == alert_type,
            Alert.workflow_id == workflow_id,
            Alert.execution_id == execution_id,
            Alert.created_at >= today_start,
        )
        .first()
    )
    if existing:
        return None
    alert = Alert(
        alert_type=alert_type,
        severity=severity,
        workflow_id=workflow_id,
        execution_id=execution_id,
        title=title,
        message=message,
        status="open",
    )
    db.add(alert)
    db.commit()
    db.refresh(alert)
    return alert


def evaluate_anomalies(db: Session, setting: AppSetting) -> list[Alert]:
    created_alerts: list[Alert] = []
    now = datetime.now(timezone.utc)

    # 1. Duration spike & consecutive failure burst per workflow
    wf_ids = [r[0] for r in db.query(Execution.workflow_id).distinct().all()]
    for wf_id in wf_ids:
        execs = (
            db.query(Execution)
            .filter(Execution.workflow_id == wf_id)
            .order_by(Execution.started_at.desc())
            .limit(25)
            .all()
        )
        if not execs:
            continue

        latest = execs[0]
        # Duration spike: requires at least 5 prior baseline runs
        if len(execs) >= 6:
            baseline = [e.duration_ms for e in execs[1:] if e.duration_ms > 0]
            if baseline:
                avg_ms = sum(baseline) / len(baseline)
                threshold_ms = max(avg_ms * setting.spike_multiplier, 5000.0)
                if latest.duration_ms > threshold_ms:
                    latest.is_anomaly = True
                    latest.anomaly_reason = f"Duration spike ({latest.duration_ms}ms > {int(threshold_ms)}ms)"
                    db.commit()
                    a = _create_alert_if_new(
                        db,
                        "duration_spike",
                        "warning",
                        f"Duration spike on #{latest.id}",
                        f"Execution #{latest.id} took {latest.duration_ms / 1000:.2f}s (baseline avg {avg_ms / 1000:.2f}s).",
                        workflow_id=wf_id,
                        execution_id=latest.id,
                    )
                    if a:
                        created_alerts.append(a)

        # Consecutive failure burst
        burst_n = max(2, setting.failure_burst_threshold)
        if len(execs) >= burst_n and all(e.status == "error" for e in execs[:burst_n]):
            a = _create_alert_if_new(
                db,
                "failure_burst",
                "critical",
                f"{burst_n} consecutive failures on {wf_id}",
                f"Workflow {wf_id} has failed {burst_n} times in a row (latest: #{latest.id}).",
                workflow_id=wf_id,
                execution_id=None,
            )
            if a:
                created_alerts.append(a)

    # 2. Daily & Monthly budget warnings
    day_ago = now - timedelta(days=1)
    month_ago = now - timedelta(days=30)
    daily_spend = sum(
        e.estimated_cost_usd for e in db.query(Execution).filter(Execution.started_at >= day_ago).all()
    )
    if setting.daily_budget_usd > 0 and daily_spend > setting.daily_budget_usd:
        a = _create_alert_if_new(
            db,
            "budget_warning",
            "warning",
            "Daily cost budget exceeded",
            f"Trailing 24h spend (${daily_spend:.2f}) exceeded daily budget (${setting.daily_budget_usd:.2f}).",
        )
        if a:
            created_alerts.append(a)

    monthly_spend = sum(
        e.estimated_cost_usd for e in db.query(Execution).filter(Execution.started_at >= month_ago).all()
    )
    if setting.monthly_budget_usd > 0 and monthly_spend > setting.monthly_budget_usd:
        a = _create_alert_if_new(
            db,
            "budget_warning",
            "critical",
            "Monthly cost budget exceeded",
            f"Trailing 30d spend (${monthly_spend:.2f}) exceeded monthly budget (${setting.monthly_budget_usd:.2f}).",
        )
        if a:
            created_alerts.append(a)

    return created_alerts
