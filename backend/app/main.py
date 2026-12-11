import asyncio
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from sqlalchemy import text
from app.config import get_settings
from app.db import Base, SessionLocal, engine
from app.routers import (
    access,
    activity,
    alerts,
    auth,
    dashboard,
    executions,
    health,
    integrations,
    marine,
    operations,
    settings as settings_router,
    stream,
    testing,
    users,
    workflows,
)
from datetime import datetime, timezone
from app.services.scheduler_service import trigger_scheduled_cycle
from app.services.seed_service import ensure_seeded
from app.services.sync_service import get_app_setting, prune_old_activity_logs, sync_from_n8n

_bg_task: Optional[asyncio.Task] = None


async def _background_sync_loop() -> None:
    while True:
        interval = 60
        try:
            db = SessionLocal()
            try:
                setting = get_app_setting(db)
                interval = max(15, int(setting.sync_interval_sec or 60))
                if setting.orchestrator_mode != "native_render":
                    await sync_from_n8n(db)
                elif setting.scheduler_enabled:
                    now = datetime.now(timezone.utc)
                    nxt = setting.next_scheduler_run_at
                    if nxt and nxt.tzinfo is None:
                        nxt = nxt.replace(tzinfo=timezone.utc)
                    if nxt and now >= nxt:
                        await trigger_scheduled_cycle(db, reason="automated-interval")
                prune_old_activity_logs(db, days=7)
            finally:
                db.close()
        except Exception:
            pass
        await asyncio.sleep(interval)


def _ensure_review_columns() -> None:
    """Safely add new columns to existing tables on upgrade."""
    try:
        with engine.begin() as conn:
            dialect = engine.dialect.name
            if dialect == "postgresql":
                conn.execute(text("ALTER TABLE executions ADD COLUMN IF NOT EXISTS review_status VARCHAR(30)"))
                conn.execute(text("ALTER TABLE executions ADD COLUMN IF NOT EXISTS reviewer_notes TEXT"))
                conn.execute(text("ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS orchestrator_mode VARCHAR(30) DEFAULT 'native_render'"))
                conn.execute(text("ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS ticketing_target VARCHAR(60) DEFAULT 'Built-in Marine Desk'"))
                conn.execute(text("ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS storage_source VARCHAR(60) DEFAULT 'Upload / Local'"))
                conn.execute(text("ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS scheduler_enabled BOOLEAN DEFAULT TRUE"))
                conn.execute(text("ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS scheduler_interval_min INTEGER DEFAULT 15"))
                conn.execute(text("ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS last_scheduler_run_at TIMESTAMPTZ"))
                conn.execute(text("ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS next_scheduler_run_at TIMESTAMPTZ"))
            else:
                cols = {r[1] for r in conn.execute(text("PRAGMA table_info(executions)")).fetchall()}
                if "review_status" not in cols:
                    conn.execute(text("ALTER TABLE executions ADD COLUMN review_status VARCHAR(30)"))
                if "reviewer_notes" not in cols:
                    conn.execute(text("ALTER TABLE executions ADD COLUMN reviewer_notes TEXT"))
    except Exception:
        pass


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _bg_task
    Base.metadata.create_all(bind=engine)
    _ensure_review_columns()
    db = SessionLocal()
    try:
        ensure_seeded(db)
    finally:
        db.close()

    _bg_task = asyncio.create_task(_background_sync_loop())
    try:
        yield
    finally:
        if _bg_task:
            _bg_task.cancel()
            try:
                await _bg_task
            except asyncio.CancelledError:
                pass


app = FastAPI(
    title="AgenticFoundry Monitor API",
    version="1.0.0",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)

cfg = get_settings()
app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


@app.exception_handler(Exception)
async def global_exception_handler(_request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"detail": f"Internal server error: {str(exc)}"},
        headers={
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "*",
            "Access-Control-Allow-Headers": "*",
        },
    )


app.include_router(health.router)
app.include_router(auth.router)
app.include_router(stream.router)
app.include_router(workflows.router)
app.include_router(marine.router)
app.include_router(integrations.router)
app.include_router(operations.router)
app.include_router(testing.router)
app.include_router(dashboard.router)
app.include_router(executions.router)
app.include_router(alerts.router)
app.include_router(users.router)
app.include_router(access.router)
app.include_router(activity.router)
app.include_router(settings_router.router)
