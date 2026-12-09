"""Статусы агентов и метрики дашборда — считаются из задач пользователя."""
from datetime import datetime, timedelta, timezone

from app.models import Task
from app.schemas import AGENT_IDS, AGENT_TYPES
from app.services.tasks import AGENT_BY_LABEL, guess_agent

SUCCESS_TARGET = 0.8
WEEKDAYS = ("Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс")

PROFILES = {
    "orchestrator": {
        "name": "Orchestrator", "role": "Принимает задачу и выбирает агента",
        "description": "Определяет тип задачи по метке или по тексту, передаёт её агенту и контролирует "
                       "результат до проверки человеком.",
        "skills": ["Разбор задачи", "Маршрутизация", "Контроль статуса", "Сводный отчёт"],
        "colorVar": "--agent-orchestrator"},
    "analyst": {
        "name": "Analyst", "role": "Проверяет качество данных",
        "description": "Ищет пропуски, дубли и аномалии в таблицах, объясняет, что не так и насколько это критично.",
        "skills": ["Пропуски и дубли", "Аномалии", "Сверка таблиц", "Data quality-отчёт"],
        "colorVar": "--agent-analyst"},
    "data_engineer": {
        "name": "Data Engineer", "role": "Подключает новые источники данных",
        "description": "Подключает новую витрину или таблицу: схема, загрузка, проверки, документация.",
        "skills": ["Новые витрины", "ETL / инкрементальная загрузка", "Схемы и контракты", "SQL"],
        "colorVar": "--agent-data-engineer"},
    "ml_engineer": {
        "name": "ML Engineer", "role": "Улучшает ML-модель",
        "description": "Добавляет признаки, переобучает модель и сравнивает её с базовой метрикой.",
        "skills": ["Новые признаки", "Обучение", "Сравнение с baseline", "Калибровка"],
        "colorVar": "--agent-ml-engineer"},
}


def _reworked(t: Task) -> bool:
    return any(c.get("kind") == "rework" for c in t.comments or [])


def _rate(tasks: list[Task]) -> float:
    """Доля принятых с первой попытки среди задач, по которым человек уже принял решение."""
    done = [t for t in tasks if t.status == "accepted" or _reworked(t)]
    ok = [t for t in done if t.status == "accepted" and not _reworked(t)]
    return round(len(ok) / len(done), 4) if done else 0.0


def _avg(xs: list[float]) -> float:
    return sum(xs) / len(xs) if xs else 0.0


def _expected_agent(t: Task) -> str:
    return t.agent or t.requested_agent or AGENT_BY_LABEL.get(t.label or "") or guess_agent(t.title)


def agent_statuses(tasks: list[Task]) -> list[dict]:
    out = []
    for agent_id in AGENT_IDS:
        own = [t for t in tasks if t.agent] if agent_id == "orchestrator" else [t for t in tasks if t.agent == agent_id]
        busy = [t for t in tasks if t.status == "in_progress"]
        if agent_id == "orchestrator":
            working = next((t for t in busy if not t.agent), None)
        else:
            working = next((t for t in busy if t.agent == agent_id), None)
        durations = [t.agent_duration_min for t in own if t.agent_duration_min]
        out.append({"id": agent_id, **PROFILES[agent_id],
                    "state": "working" if working else "idle",
                    "currentTaskId": working.code if working else None,
                    "tasksTotal": len(own),
                    "tasksAccepted": sum(1 for t in own if t.status == "accepted"),
                    "successRate": _rate(own),
                    "avgDurationMin": round(_avg(durations))})
    return out


def dashboard(tasks: list[Task], now: datetime | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    finished = [t for t in tasks if t.agent_duration_min]
    per_agent = {}
    for a in AGENT_TYPES:
        own = [t for t in tasks if _expected_agent(t) == a]
        per_agent[a] = {"total": len(own), "successRate": _rate(own),
                        "load": round(len(own) / len(tasks), 4) if tasks else 0.0}
    daily = []
    for i in range(6, -1, -1):
        day = (now - timedelta(days=i)).date()
        count = 0
        for t in tasks:
            created = t.created_at if t.created_at.tzinfo else t.created_at.replace(tzinfo=timezone.utc)
            count += created.astimezone(timezone.utc).date() == day
        daily.append({"label": "Сегодня" if i == 0 else WEEKDAYS[day.weekday()], "value": count})
    return {
        "total": len(tasks),
        "accepted": sum(1 for t in tasks if t.status == "accepted"),
        "inProgress": sum(1 for t in tasks if t.status == "in_progress"),
        "onReview": sum(1 for t in tasks if t.status == "review"),
        "successRate": _rate(tasks),
        "successTarget": SUCCESS_TARGET,
        "agentsOnline": len(AGENT_IDS),
        "agentsTotal": len(AGENT_IDS),
        "avgAgentMin": round(_avg([t.agent_duration_min for t in finished])),
        "avgHumanMin": round(_avg([t.human_estimate_min for t in finished])),
        "testsPassed": sum(1 for t in tasks for x in t.tests or [] if x.get("passed")),
        "testsTotal": sum(len(t.tests or []) for t in tasks),
        "perAgent": per_agent,
        "daily": daily,
    }
