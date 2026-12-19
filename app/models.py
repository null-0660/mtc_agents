"""Таблицы базы данных."""
import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return uuid.uuid4().hex


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    task_seq: Mapped[int] = mapped_column(Integer, default=0)

    # LLM: server — ключ сервера (тариф free), own — свой OpenAI-совместимый ключ (тариф own_key)
    llm_mode: Mapped[str] = mapped_column(String(10), default="server")
    llm_base_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    llm_model: Mapped[str | None] = mapped_column(String(200), nullable=True)
    llm_key_enc: Mapped[str | None] = mapped_column(Text, nullable=True)

    gh_token_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    gh_login: Mapped[str | None] = mapped_column(String(100), nullable=True)
    gh_repo: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # Ветка, куда агенты пишут код; пусто — своя ветка agent/TRI-… на каждую задачу
    gh_branch: Mapped[str | None] = mapped_column(String(200), nullable=True)

    @property
    def plan(self) -> str:
        return "own_key" if self.llm_mode == "own" and self.llm_key_enc else "free"


class Task(Base):
    """Задача. Списки (шаги, тесты, комментарии, события) хранятся в JSON в формате фронтенда."""

    __tablename__ = "tasks"
    __table_args__ = (UniqueConstraint("user_id", "code"),)

    pk: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(20))  # TRI-001
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)

    title: Mapped[str] = mapped_column(String(300))
    description: Mapped[str] = mapped_column(Text, default="")
    agent: Mapped[str | None] = mapped_column(String(20), nullable=True)
    requested_agent: Mapped[str | None] = mapped_column(String(20), nullable=True)
    label: Mapped[str | None] = mapped_column(String(20), nullable=True)  # quality / de / ml
    status: Mapped[str] = mapped_column(String(20), default="new")
    dataset: Mapped[str] = mapped_column(String(100), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    attempt: Mapped[int] = mapped_column(Integer, default=1)

    plan: Mapped[list] = mapped_column(JSON, default=list)
    steps: Mapped[list] = mapped_column(JSON, default=list)
    tests: Mapped[list] = mapped_column(JSON, default=list)
    commit: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    report: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    run: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    comments: Mapped[list] = mapped_column(JSON, default=list)
    events: Mapped[list] = mapped_column(JSON, default=list)

    agent_duration_min: Mapped[int | None] = mapped_column(Integer, nullable=True)
    human_estimate_min: Mapped[int] = mapped_column(Integer, default=140)
    first_review_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Источник: Issue на GitHub (контрольные задачи и задачи с подключённым репозиторием)
    source_repo: Mapped[str | None] = mapped_column(String(200), nullable=True)
    source_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_url: Mapped[str | None] = mapped_column(String(500), nullable=True)


class Run(Base):
    """Запуск агента по задаче. По запускам на ключе сервера считается дневной лимит."""

    __tablename__ = "runs"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    task_pk: Mapped[int] = mapped_column(ForeignKey("tasks.pk", ondelete="CASCADE"), index=True)
    attempt: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(20), default="queued")  # queued/running/finished/failed
    server_key: Mapped[bool] = mapped_column(Boolean, default=True)
    model: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    exit_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
