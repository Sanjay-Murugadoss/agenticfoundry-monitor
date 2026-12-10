import asyncio
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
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
    settings as settings_router,
    stream,
    users,
    workflows,
)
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
                await sync_from_n8n(db)
                prune_old_activity_logs(db, days=7)
            finally:
                db.close()
        except Exception:
            pass
        await asyncio.sleep(interval)


def _ensure_review_columns() -> None:
    """Safely add review_status and reviewer_notes to existing tables on upgrade."""
    try:
        with engine.begin() as conn:
            dialect = engine.dialect.name
            if dialect == "postgresql":
                conn.execute(text("ALTER TABLE executions ADD COLUMN IF NOT EXISTS review_status VARCHAR(30)"))
                conn.execute(text("ALTER TABLE executions ADD COLUMN IF NOT EXISTS reviewer_notes TEXT"))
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
    return JSONResponse(status_code=500, content={"detail": f"Internal server error: {str(exc)}"})


app.include_router(health.router)
app.include_router(auth.router)
app.include_router(stream.router)
app.include_router(workflows.router)
app.include_router(dashboard.router)
app.include_router(executions.router)
app.include_router(alerts.router)
app.include_router(users.router)
app.include_router(access.router)
app.include_router(activity.router)
app.include_router(settings_router.router)
