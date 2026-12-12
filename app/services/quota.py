"""Тарифы: free — FREE_RUNS_PER_DAY запусков в сутки (UTC) на ключе сервера, own_key — без лимита."""
from datetime import datetime, time, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Run, User
from app.services.server_llm import server_llm_is_local


def runs_used_today(db: Session, user: User) -> int:
    start = datetime.combine(datetime.now(timezone.utc).date(), time.min, tzinfo=timezone.utc)
    q = select(func.count(Run.id)).where(Run.user_id == user.id, Run.server_key.is_(True), Run.created_at >= start)
    return db.scalar(q) or 0


def runs_limit(user: User) -> int | None:
    if user.plan == "own_key" or server_llm_is_local():
        return None  # свой ключ или модель на этом компьютере — без лимита
    return get_settings().free_runs_per_day


def remaining(db: Session, user: User) -> int | None:
    limit = runs_limit(user)
    return None if limit is None else max(0, limit - runs_used_today(db, user))
