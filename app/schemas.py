"""Схемы запросов и ответов API (поля — camelCase, как в моделях фронтенда)."""
from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from pydantic.alias_generators import to_camel

AgentType = Literal["analyst", "data_engineer", "ml_engineer"]
AGENT_TYPES: tuple[str, ...] = ("analyst", "data_engineer", "ml_engineer")
AGENT_IDS: tuple[str, ...] = ("orchestrator", *AGENT_TYPES)
TASK_STATUSES = ("new", "in_progress", "review", "accepted", "rework")


class Camel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


def iso(dt: datetime | None) -> str | None:
    """ISO 8601 в UTC с суффиксом Z (SQLite возвращает время без часового пояса)."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


# ---------- Авторизация ----------

class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("name")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Имя не может быть пустым")
        return v


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserOut(Camel):
    id: str
    name: str
    email: str
    plan: Literal["free", "own_key"]
    created_at: str


# ---------- Настройки ----------

class LlmSettingsIn(Camel):
    mode: Literal["server", "own"]
    base_url: str | None = Field(default=None, max_length=500)
    model: str | None = Field(default=None, max_length=200)
    api_key: str | None = Field(default=None, max_length=500)


class GithubSettingsIn(Camel):
    token: str | None = Field(default=None, max_length=500)  # не нужен, если GitHub уже подключён
    repo: str | None = Field(default=None, max_length=200)
    branch: str | None = Field(default=None, max_length=200)


class LlmSettingsOut(Camel):
    mode: Literal["server", "own"]
    base_url: str | None
    model: str
    has_key: bool
    # TRINITY запущен на компьютере пользователя: можно подключить модель из LM Studio / Ollama
    local_models: bool = False
    # «Ключ TRINITY» работает на модели этого компьютера (LM Studio / Ollama), её название — в model
    server_local: str | None = None
    # TRINITY у пользователя, а модель не найдена: что сделать (запустить LM Studio, скачать модель…)
    local_problem: str | None = None


class GithubSettingsOut(Camel):
    connected: bool
    login: str | None
    repo: str | None
    branch: str | None = None


class PlanOut(Camel):
    name: Literal["free", "own_key"]
    runs_used_today: int
    runs_limit: int | None


class SettingsOut(Camel):
    llm: LlmSettingsOut
    github: GithubSettingsOut
    plan: PlanOut


class LlmTestOut(Camel):
    ok: bool
    model: str
    message: str


# ---------- Задачи ----------

class NewTaskIn(Camel):
    title: str = Field(min_length=1, max_length=300)
    description: str | None = Field(default=None, max_length=20000)
    requested_agent: AgentType | None = None
    attachment: str | None = Field(default=None, max_length=500)


class ImportTaskIn(Camel):
    repo: str | None = Field(default=None, max_length=200)
    number: int = Field(ge=1)


class AcceptIn(Camel):
    comment: str | None = Field(default=None, max_length=5000)


class ReworkIn(Camel):
    comment: str = Field(min_length=1, max_length=5000)


class CommentIn(Camel):
    text: str = Field(min_length=1, max_length=5000)


class ChatIn(CommentIn):
    # «/вопрос» в чате — всегда ответ Orchestrator, без задачи
    force_chat: bool = False
