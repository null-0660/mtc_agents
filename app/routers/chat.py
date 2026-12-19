"""Чат с Orchestrator до создания задачи: вопрос — ответ в чате, задача — создаётся отдельно (POST /tasks)."""
from fastapi import APIRouter, Depends
from fastapi.concurrency import run_in_threadpool

from app.deps import current_user
from app.models import User
from app.schemas import ChatIn
from app.services import orchestrator_chat

router = APIRouter(prefix="/chat", tags=["chat"])


@router.post("")
async def ask(body: ChatIn, user: User = Depends(current_user)) -> dict:
    """{kind: 'task'} — создайте задачу; {kind: 'chat', reply} — ответ Orchestrator, задача не нужна."""
    text = body.text.strip()
    if not body.force_chat and orchestrator_chat.classify(text) == "task":
        return {"kind": "task"}
    return {"kind": "chat", "reply": await run_in_threadpool(orchestrator_chat.reply, user, text)}
