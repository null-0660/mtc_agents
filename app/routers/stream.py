import asyncio
import json

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import StreamingResponse

from app.db import session_scope
from app.models import User
from app.security import COOKIE_NAME, decode_token
from app.services.events import bus

router = APIRouter(tags=["tasks"])

KEEPALIVE_SEC = 15


@router.get("/tasks/stream")
async def stream(request: Request) -> StreamingResponse:
    """Server-Sent Events: изменения задач текущего пользователя."""
    token = request.cookies.get(COOKIE_NAME)
    user_id = decode_token(token) if token else None
    with session_scope() as db:  # сессия БД не держится открытой на всё время потока
        if not user_id or db.get(User, user_id) is None:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Требуется вход в систему")
    q = bus.subscribe(user_id)

    async def events():
        try:
            yield "retry: 3000\n\n"
            while not await request.is_disconnected():
                try:
                    event = await asyncio.wait_for(q.get(), timeout=KEEPALIVE_SEC)
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
                    continue
                yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
        finally:
            bus.unsubscribe(user_id, q)

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no",
                                      "Connection": "keep-alive"})
