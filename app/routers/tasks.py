import json
import logging
import threading

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.deps import current_user
from app.models import Run, Task, User, utcnow
from app.schemas import AcceptIn, CommentIn, ImportTaskIn, NewTaskIn, ReworkIn
from app.security import decrypt
from app.db import session_scope
from app.services import board, github, orchestrator_chat, quota
from app.services.server_llm import local_model_problem, server_llm
from app.services.events import bus
from app.services.runner import runner
from app.services.tasks import (
    CONTROL_BY_BUTTON,
    LABEL_BY_AGENT,
    add_comment,
    add_event,
    agent_author,
    author,
    drop_untouched_control_tasks,
    find_task,
    import_control_tasks,
    list_tasks,
    new_task,
    publish_task,
    task_out,
    touch,
)

router = APIRouter(prefix="/tasks", tags=["tasks"])
log = logging.getLogger(__name__)


def _get(db: Session, user: User, code: str) -> Task:
    task = find_task(db, user, code)
    if task is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Задача {code} не найдена")
    return task


def _done(db: Session, user: User, task: Task) -> dict:
    touch(task)
    db.commit()
    publish_task(task, user)
    return task_out(task, user)


@router.get("")
def get_tasks(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
    tasks = list_tasks(db, user)
    s = get_settings()
    team_repo = s.team_repo
    if not s.control_tasks:
        # Доска начинается пустой: убираем контрольные задачи, загруженные сами при регистрации и нетронутые
        if drop_untouched_control_tasks(db, user, team_repo):
            db.commit()
            tasks = list_tasks(db, user)
    # Контрольные задачи не загрузились при регистрации (GitHub был недоступен) — догружаем
    elif not any(t.source_repo == team_repo for t in tasks):
        issues = github.team_issues()
        if issues:
            import_control_tasks(db, user, issues, team_repo)
            db.commit()
            tasks = list_tasks(db, user)
    return [task_out(t, user) for t in tasks]


@router.post("/control")
def load_control_tasks(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
    """15 контрольных задач команды по кнопке на доске; уже загруженные не повторяются."""
    issues = github.team_issues()
    if not issues:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY,
                            "Не удалось получить задачи из GitHub. Проверьте интернет и попробуйте ещё раз")
    added = import_control_tasks(db, user, issues, get_settings().team_repo)
    for task in added:
        add_event(task, "created", CONTROL_BY_BUTTON, user.name, "human")
    db.commit()
    for task in added:
        publish_task(task, user)
    return [task_out(t, user) for t in added]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_task(body: NewTaskIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    title = body.title.strip()
    if not title:
        raise HTTPException(422, "Название задачи не может быть пустым")
    description = "\n".join(x for x in ((body.description or "").strip(),
                                        f"Вложение: {body.attachment}" if body.attachment else "") if x)
    source = None
    token = decrypt(user.gh_token_enc)
    if token and user.gh_repo:
        label = LABEL_BY_AGENT.get(body.requested_agent or "")
        try:
            issue = github.create_issue(token, user.gh_repo, title, description, [label] if label else [])
            source = {"repo": user.gh_repo, "number": issue["number"], "url": issue["url"]}
        except github.GitHubError as e:
            log.warning("Issue не создан: %s", e.message)
    task = new_task(db, user, title=title, description=description, requested_agent=body.requested_agent,
                    source=source)
    if token and user.gh_repo and source is None:
        add_event(task, "comment", "Issue в GitHub создать не удалось, задача сохранена только в TRINITY",
                  "orchestrator", "agent")
    return _done(db, user, task)


@router.post("/import", status_code=status.HTTP_201_CREATED)
def import_task(body: ImportTaskIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    s = get_settings()
    repo = body.repo or user.gh_repo or s.team_repo
    if not github.valid_repo(repo):
        raise HTTPException(422, "Репозиторий указывается как owner/name")
    existing = db.scalar(select(Task).where(Task.user_id == user.id, Task.source_repo == repo,
                                            Task.source_number == body.number))
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Эта задача уже импортирована: {existing.code}")
    try:
        issue = github.get_issue(repo, body.number, decrypt(user.gh_token_enc) or s.github_token or None)
    except github.GitHubError as e:
        raise HTTPException(e.status if e.status < 500 else status.HTTP_502_BAD_GATEWAY, e.message) from None
    task = new_task(db, user, title=issue["title"], description=issue["body"], requested_agent=None,
                    label=issue["label"], source={"repo": repo, "number": issue["number"], "url": issue["url"]},
                    imported=True)
    return _done(db, user, task)


@router.get("/{code}")
def get_task(code: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    return task_out(_get(db, user, code), user)


def start_run(db: Session, user: User, task: Task) -> Run:
    """Проверяет статус и лимит, сбрасывает результаты прошлой попытки и ставит запуск в очередь."""
    s = get_settings()
    if task.status == "in_progress":
        raise HTTPException(status.HTTP_409_CONFLICT, "Агент уже работает над задачей")
    if task.status == "accepted":
        raise HTTPException(status.HTTP_409_CONFLICT, "Задача уже принята")
    server_key = user.plan != "own_key"
    if server_key:
        if not server_llm()[1]:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE,
                                (local_model_problem() or "Модель для агентов не найдена")
                                if s.allow_private_llm_urls else
                                "На сервере не настроен ключ LLM. Подключите свой ключ в настройках")
        if quota.remaining(db, user) == 0:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS,
                                f"Лимит бесплатных запусков на сегодня исчерпан ({s.free_runs_per_day}). "
                                "Подключите свой ключ LLM в настройках")
    previous = db.scalar(select(func.count(Run.id)).where(Run.task_pk == task.pk)) or 0
    if previous:
        task.attempt += 1
    model = (user.llm_model or s.llm_model) if not server_key else server_llm()[2]
    task.status = "in_progress"
    task.plan, task.steps, task.tests = [], [], []
    task.commit = task.report = None
    task.run = {"model": model}
    task.agent_duration_min = None
    add_event(task, "started", f"Попытка {task.attempt}: агент перезапущен" if previous else "Взял задачу в работу",
              "orchestrator", "agent")
    run = Run(user_id=user.id, task_pk=task.pk, attempt=task.attempt, server_key=server_key, model=model)
    db.add(run)
    touch(task)
    db.commit()
    runner.enqueue(run.id)
    board.sync(task, user, status="in_progress")
    bus.publish(user.id, {"type": "task.status", "taskId": task.code, "status": "in_progress"})
    publish_task(task, user)
    return run


@router.post("/{code}/run")
def run_task(code: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    task = _get(db, user, code)
    start_run(db, user, task)
    return task_out(task, user)


@router.post("/{code}/accept")
def accept(code: str, body: AcceptIn | None = None, user: User = Depends(current_user),
           db: Session = Depends(get_db)) -> dict:
    task = _get(db, user, code)
    if task.status != "review":
        raise HTTPException(status.HTTP_409_CONFLICT, "Принять можно только задачу в статусе «Готово к проверке»")
    task.status, task.accepted_at = "accepted", utcnow()
    text = ((body.comment if body else None) or "").strip() or "Принято."
    add_comment(task, "accept", text, author(user))
    board.sync(task, user, status="accepted", comment=f"Принято. {text}" if text != "Принято." else text,
               by=user.name)
    add_event(task, "accepted", "Принял результат", user.name, "human")
    bus.publish(user.id, {"type": "task.status", "taskId": task.code, "status": "accepted"})
    return _done(db, user, task)


@router.post("/{code}/rework")
def rework(code: str, body: ReworkIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    task = _get(db, user, code)
    if task.status != "review":
        raise HTTPException(status.HTTP_409_CONFLICT,
                            "Вернуть на доработку можно только задачу в статусе «Готово к проверке»")
    task.status = "rework"
    add_comment(task, "rework", body.comment.strip(), author(user))
    board.sync(task, user, status="rework", comment=f"На доработку: {body.comment.strip()}", by=user.name)
    add_event(task, "rework", "Вернул на доработку", user.name, "human")
    touch(task)
    db.commit()
    # Агент перезапускается с учётом комментария; если лимит исчерпан — задача ждёт ручного запуска
    try:
        start_run(db, user, task)
    except HTTPException as e:
        add_event(task, "comment", f"Повторный запуск не выполнен: {e.detail}", "orchestrator", "agent")
        return _done(db, user, task)
    return task_out(task, user)


@router.post("/{code}/comments")
def comment(code: str, body: CommentIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    task = _get(db, user, code)
    text = body.text.strip()
    add_comment(task, "comment", text, author(user))
    add_event(task, "comment", "Оставил комментарий", user.name, "human")
    board.sync(task, user, comment=text, by=user.name)
    out = _done(db, user, task)
    # Вопрос в чате задачи («кто ты», «что дальше?») — Orchestrator отвечает сам, в фоне
    if task.status != "in_progress" and orchestrator_chat.classify(text) == "chat":
        threading.Thread(target=_orchestrator_reply, args=(user.id, task.pk, text), daemon=True).start()
    return out


def _orchestrator_reply(user_id: str, task_pk: int, text: str) -> None:
    with session_scope() as db:
        user, task = db.get(User, user_id), db.get(Task, task_pk)
        if user is None or task is None:
            return
        context = f"{task.code} «{task.title}», статус {task.status}"
    answer = orchestrator_chat.reply(user, text, context)
    with session_scope() as db:
        task, user = db.get(Task, task_pk), db.get(User, user_id)
        if task is None:
            return
        add_comment(task, "comment", answer, agent_author("orchestrator"))
        touch(task)
        db.commit()
        publish_task(task, user)


@router.delete("/{code}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(code: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> None:
    """Удалить чат с задачей. Issue в GitHub не трогается."""
    task = _get(db, user, code)
    if task.status == "in_progress":
        raise HTTPException(status.HTTP_409_CONFLICT, "Агент сейчас работает над задачей — дождитесь окончания")
    db.delete(task)
    db.commit()
    bus.publish(user.id, {"type": "task.deleted", "taskId": code})


def _last_run_dir(db: Session, user: User, task: Task):
    run = db.scalar(select(Run).where(Run.task_pk == task.pk).order_by(Run.attempt.desc()))
    if run is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Агент ещё не запускался по этой задаче")
    return get_settings().data_dir / "runs" / user.id / f"{task.code}-{run.attempt}"


@router.get("/{code}/log")
def run_log(code: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
    """Полный лог последнего запуска: все строки logs/<задача>.jsonl агента."""
    task = _get(db, user, code)
    path = _last_run_dir(db, user, task) / "agents" / "logs" / f"{task.code}.jsonl"
    if not path.exists():
        return []
    out = []
    for line in path.read_text(encoding="utf-8").splitlines():
        try:
            out.append(json.loads(line))
        except json.JSONDecodeError:
            continue
    return out


@router.get("/{code}/archive")
def archive(code: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> FileResponse:
    """Архив файлов, изменённых агентом (если код не отправлен в GitHub)."""
    task = _get(db, user, code)
    path = _last_run_dir(db, user, task) / "state" / "changes.zip"
    if not path.exists():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Архив изменений не найден")
    return FileResponse(path, media_type="application/zip", filename=f"{task.code}.zip")
