"""Задачи: создание, история, решения человека, сериализация в формат фронтенда."""
import re
import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Task, User, utcnow
from app.schemas import iso
from app.services.events import bus

LABEL_BY_AGENT = {"analyst": "quality", "data_engineer": "de", "ml_engineer": "ml"}
AGENT_BY_LABEL = {v: k for k, v in LABEL_BY_AGENT.items()}
AGENT_NAMES = {"orchestrator": "Orchestrator", "analyst": "Analyst",
               "data_engineer": "Data Engineer", "ml_engineer": "ML Engineer"}
# Оценка команды: сколько такая задача занимает у человека, минуты
# Сколько задача занимает у человека, минуты (замеры команды на контрольных задачах)
HUMAN_ESTIMATE_MIN = {"analyst": 25, "data_engineer": 30, "ml_engineer": 40}
CONTROL_BY_BUTTON = "Загрузил контрольную задачу команды"
# Контрольные задачи — Issues #1–#15 репозитория команды: замер «вручную» по каждой
CONTROL_HUMAN_MIN = {1: 18, 2: 20, 3: 25, 4: 25, 5: 30, 6: 25, 7: 32, 8: 35, 9: 35, 10: 25,
                     11: 40, 12: 45, 13: 40, 14: 45, 15: 40}

_DATASETS = ("rtb_requests", "impressions", "users", "ads")
_DATASET_WORDS = (("аукцион", "rtb_requests"), ("rtb", "rtb_requests"), ("показ", "impressions"),
                  ("клик", "impressions"), ("пользовател", "users"), ("объявлен", "ads"), ("кампани", "ads"))
_ROUTE_WORDS = (("ml_engineer", ("модел", "признак", "порог", "дрейф", "сдвиг", "ml-", "baseline")),
                ("data_engineer", ("подключ", "витрин", "источник", "etl", "пайплайн", "загрузк")))


def uid(prefix: str) -> str:
    return prefix + uuid.uuid4().hex[:12]


def initials(name: str) -> str:
    parts = [p for p in re.split(r"\s+", name.strip()) if p]
    return "".join(p[0] for p in parts[:2]).upper() or "?"


def author(user: User) -> dict:
    return {"id": user.id, "name": user.name, "initials": initials(user.name)}


def agent_author(agent_id: str) -> dict:
    name = AGENT_NAMES.get(agent_id, agent_id)
    return {"id": agent_id, "name": name, "initials": initials(name)}


def guess_dataset(text: str) -> str:
    low = text.lower()
    for name in _DATASETS:
        if name in low:
            return name
    for word, name in _DATASET_WORDS:
        if word in low:
            return name
    return ""


def guess_agent(text: str) -> str:
    """Предварительная оценка исполнителя (для оценки времени человека). Агента выбирает Orchestrator."""
    low = text.lower()
    for agent, words in _ROUTE_WORDS:
        if any(w in low for w in words):
            return agent
    return "analyst"


def add_event(task: Task, type_: str, text: str, actor: str, actor_kind: str) -> None:
    task.events = [*task.events, {"id": uid("e_"), "type": type_, "text": text, "actor": actor,
                                  "actorKind": actor_kind, "at": iso(utcnow())}]


def add_comment(task: Task, kind: str, text: str, by: dict) -> None:
    task.comments = [*task.comments, {"id": uid("c_"), "kind": kind, "text": text,
                                      "created": {"by": by, "at": iso(utcnow())}}]


def touch(task: Task) -> None:
    task.updated_at = utcnow()


def next_code(db: Session, user: User) -> str:
    user.task_seq = (user.task_seq or 0) + 1
    db.flush()
    return f"TRI-{user.task_seq:03d}"


def new_task(db: Session, user: User, *, title: str, description: str, requested_agent: str | None,
             label: str | None = None, source: dict | None = None, imported: bool = False) -> Task:
    agent_guess = requested_agent or AGENT_BY_LABEL.get(label or "") or guess_agent(f"{title}\n{description}")
    task = Task(code=next_code(db, user), user_id=user.id, title=title.strip(), description=description.strip(),
                requested_agent=requested_agent, label=label or LABEL_BY_AGENT.get(requested_agent or ""),
                status="new", dataset=guess_dataset(f"{title}\n{description}"), attempt=1,
                plan=[], steps=[], tests=[], comments=[], events=[],
                human_estimate_min=HUMAN_ESTIMATE_MIN[agent_guess])
    if source:
        task.source_repo, task.source_number, task.source_url = source["repo"], source["number"], source.get("url")
    text = f"Импортировал задачу {source['repo']}#{source['number']}" if imported and source else "Создал задачу"
    add_event(task, "created", text, user.name, "human")
    db.add(task)
    db.flush()
    return task


def import_control_tasks(db: Session, user: User, issues: list[dict], repo: str) -> list[Task]:
    """Контрольные задачи команды: Issues с метками quality / de / ml, по возрастанию номера; уже загруженные — пропуск."""
    have = set(db.scalars(select(Task.source_number).where(Task.user_id == user.id, Task.source_repo == repo)))
    added = []
    for issue in sorted(issues, key=lambda i: i["number"]):
        if issue["number"] in have:
            continue
        task = new_task(db, user, title=issue["title"], description=issue.get("body") or "", requested_agent=None,
                        label=issue["label"], source={"repo": repo, "number": issue["number"], "url": issue.get("url")},
                        imported=True)
        if issue["number"] in CONTROL_HUMAN_MIN:
            task.human_estimate_min = CONTROL_HUMAN_MIN[issue["number"]]
        added.append(task)
    return added


def drop_untouched_control_tasks(db: Session, user: User, repo: str) -> int:
    """Удаляет контрольные задачи, загруженные сами при регистрации (раньше так было), если к ним не прикасались."""
    n = 0
    joined = user.created_at.replace(tzinfo=None) if user.created_at else None
    for task in db.scalars(select(Task).where(Task.user_id == user.id, Task.source_repo == repo)):
        created = task.created_at.replace(tzinfo=None) if task.created_at else None
        at_signup = joined is not None and created is not None and abs((created - joined).total_seconds()) < 120
        by_button = any(e.get("text") == CONTROL_BY_BUTTON for e in task.events or [])
        if at_signup and not by_button and task.status == "new" and not task.steps and not task.comments and not task.run:
            db.delete(task)
            n += 1
    return n


def find_task(db: Session, user: User, code: str) -> Task | None:
    return db.scalar(select(Task).where(Task.user_id == user.id, Task.code == code))


def list_tasks(db: Session, user: User) -> list[Task]:
    return list(db.scalars(select(Task).where(Task.user_id == user.id).order_by(Task.pk.desc())))


def task_out(task: Task, user: User | None = None) -> dict[str, Any]:
    created_by = (author(user) if user else {"id": task.user_id, "name": "", "initials": "?"})
    return {
        "id": task.code,
        "title": task.title,
        "description": task.description,
        "agent": task.agent,
        "requestedAgent": task.requested_agent,
        "status": task.status,
        "dataset": task.dataset,
        "created": {"by": created_by, "at": iso(task.created_at)},
        "updatedAt": iso(task.updated_at),
        "attempt": task.attempt,
        "plan": task.plan or [],
        "steps": task.steps or [],
        "tests": task.tests or [],
        "commit": task.commit,
        "report": task.report,
        "run": task.run,
        "comments": task.comments or [],
        "events": task.events or [],
        "agentDurationMin": task.agent_duration_min,
        "humanEstimateMin": task.human_estimate_min,
        "label": task.label,
        "source": ({"repo": task.source_repo, "number": task.source_number, "url": task.source_url}
                   if task.source_repo else None),
    }


def publish_task(task: Task, user: User | None = None) -> None:
    bus.publish(task.user_id, {"type": "task.updated", "task": task_out(task, user)})
