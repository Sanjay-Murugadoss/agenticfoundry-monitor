import asyncio
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from app.models import User
from app.security import get_stream_user
from app.services.event_bus import event_bus

router = APIRouter(prefix="/api/stream", tags=["stream"])


@router.get("/events")
async def stream_events(_user: User = Depends(get_stream_user)):
    queue = event_bus.subscribe()

    async def event_generator():
        try:
            yield ": connected\n\n"
            while True:
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield f"data: {msg}\n\n"
                except asyncio.TimeoutError:
                    yield ": heartbeat\n\n"
        finally:
            event_bus.unsubscribe(queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
