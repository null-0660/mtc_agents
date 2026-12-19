"""Очередь запусков агентов.

POST /tasks/:id/run ставит запуск в очередь; рабочие потоки (MAX_CONCURRENT_RUNS) собирают папку
запуска, запускают `python run.py <задача>` из ветки LLM и читают лог шагов logs/<задача>.jsonl.
Каждая строка лога превращается в событие SSE и сохраняется в задаче.
"""
import json
import logging
import os
import queue
import re
import subprocess
import sys
import threading
import time
import zipfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from app.config import get_settings
from app.db import session_scope
from app.models import Run, Task, User, utcnow
from app.schemas import iso
from app.security import decrypt
from app.services import runtime
from app.services.server_llm import server_llm
from app.services.events import bus
from app.services import board
from app.services.tasks import add_comment, add_event, agent_author, publish_task, touch, uid

log = logging.getLogger(__name__)

STEP_FIELDS = ("id", "kind", "agent", "title", "detail", "state", "startedAt", "finishedAt", "log")
POLL_SEC = 0.5
# Переменные бэкенда, которые не должны попасть в процесс агента
_SECRET_ENV = ("SECRET_KEY", "FERNET_KEY", "DATABASE_URL", "LLM_API_KEY", "LLM_BASE_URL", "LLM_MODEL",
               "GITHUB_TOKEN", "OPENAI_API_KEY")


@dataclass
class RunContext:
    run_id: str
    task_pk: int
    user_id: str
    code: str
    run_dir: Path
    seen_tests: str = ""
    updates_read: int = 0
    steps_buf: str = ""
    routed: bool = False


def _agent_time(value: str | None) -> str | None:
    """Время из лога агента (локальное, без пояса) → ISO UTC."""
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value)
    except ValueError:
        return value
    if dt.tzinfo is None:
        dt = dt.astimezone()  # время машины, на которой работает агент
    return iso(dt)


def normalize_step(rec: dict) -> dict:
    step = {k: rec[k] for k in STEP_FIELDS if k in rec and rec[k] is not None}
    step.setdefault("detail", "")
    for k in ("startedAt", "finishedAt"):
        if k in step:
            step[k] = _agent_time(step[k])
    if "log" in step:
        step["log"] = str(step["log"])[:4000]
    return step


def upsert_step(steps: list[dict], step: dict) -> list[dict]:
    for i, s in enumerate(steps):
        if s.get("id") == step["id"]:
            return [*steps[:i], step, *steps[i + 1:]]
    return [*steps, step]


def _plan_from(detail: str) -> list[str]:
    items = [re.sub(r"^\s*(?:[-*•]|\d+[.)])\s*", "", line).strip() for line in detail.splitlines()]
    return [i for i in items if i][:12]


# ---------- Отчёт агента (markdown) → Report сайта ----------

_ARTIFACT_KINDS = {".py": "py", ".sql": "sql", ".csv": "csv", ".md": "md", ".yaml": "yaml", ".yml": "yaml",
                   ".ipynb": "ipynb"}
_METRIC_RE = re.compile(
    r"(?P<name>[A-Za-zА-Яа-я][\w\- /@]{1,40}?)[ \t]*[:=][ \t]*(?P<value>-?\d+(?:[.,]\d+)?)[ \t]*(?P<unit>%?)"
    r"[^\n]*?(?:baseline|базов\w*|было)[ \t]*[:=]?[ \t]*(?P<base>-?\d+(?:[.,]\d+)?)", re.IGNORECASE)
_LOWER_BETTER = ("loss", "mae", "rmse", "mse", "logloss", "error", "ошибк", "psi", "brier")


def _plain(text: str) -> str:
    return re.sub(r"\*\*|__|`", "", text).strip()


def parse_report(markdown: str, changed: list[str]) -> dict:
    paragraphs, findings = [], []
    for block in re.split(r"\n\s*\n", markdown):
        lines = [ln for ln in block.strip().splitlines() if ln.strip()]
        if not lines:
            continue
        bullets = [ln for ln in lines if re.match(r"\s*(?:[-*•]|\d+[.)])\s+", ln)]
        if bullets:
            findings += [_plain(re.sub(r"^\s*(?:[-*•]|\d+[.)])\s+", "", b)) for b in bullets]
        elif not lines[0].lstrip().startswith(("#", "|", "```")):
            paragraphs.append(_plain(" ".join(lines)))
    metrics = []
    for m in _METRIC_RE.finditer(markdown):
        name = _plain(m["name"]).strip(" -")
        if any(x["name"] == name for x in metrics):
            continue
        metric = {"name": name, "value": float(m["value"].replace(",", ".")),
                  "baseline": float(m["base"].replace(",", ".")),
                  "better": "lower" if any(w in name.lower() for w in _LOWER_BETTER) else "higher"}
        if m["unit"]:
            metric["unit"] = m["unit"]
        metrics.append(metric)
    artifacts = [{"name": p, "kind": _ARTIFACT_KINDS[Path(p).suffix.lower()]}
                 for p in changed if Path(p).suffix.lower() in _ARTIFACT_KINDS]
    summary = paragraphs[0] if paragraphs else (findings[0] if findings else "Отчёт агента без текста")
    return {"summary": summary[:600], "findings": [f for f in findings if f][:10],
            "metrics": metrics[:8], "artifacts": artifacts[:20], "markdown": markdown[:20000]}


# ---------- Очередь ----------

class Runner:
    def __init__(self) -> None:
        self._queue: queue.Queue[str | None] = queue.Queue()
        self._threads: list[threading.Thread] = []
        self._procs: dict[str, subprocess.Popen] = {}
        self._lock = threading.Lock()

    def start(self) -> None:
        if self._threads:
            return
        for i in range(max(1, get_settings().max_concurrent_runs)):
            t = threading.Thread(target=self._worker, name=f"agent-runner-{i}", daemon=True)
            t.start()
            self._threads.append(t)

    def stop(self) -> None:
        for _ in self._threads:
            self._queue.put(None)
        with self._lock:
            for p in self._procs.values():
                p.kill()
        for t in self._threads:
            t.join(timeout=5)
        self._threads.clear()

    def enqueue(self, run_id: str) -> None:
        self._queue.put(run_id)

    def pending(self) -> int:
        return self._queue.qsize()

    def _worker(self) -> None:
        while True:
            run_id = self._queue.get()
            if run_id is None:
                return
            try:
                self.execute(run_id)
            except Exception:  # запуск не должен останавливать рабочий поток
                log.exception("Запуск %s завершился ошибкой", run_id)

    # ----- один запуск -----

    def execute(self, run_id: str) -> None:
        s = get_settings()
        with session_scope() as db:
            run = db.get(Run, run_id)
            task = db.get(Task, run.task_pk) if run else None
            user = db.get(User, run.user_id) if run else None
            if not run or not task or not user:
                return
            run.status, run.started_at = "running", utcnow()
            ctx = RunContext(run_id=run.id, task_pk=task.pk, user_id=user.id, code=task.code,
                             run_dir=s.data_dir / "runs" / user.id / f"{task.code}-{run.attempt}")
            env = self._env(user)
            payload = self._task_payload(task)
            run.model = env["LLM_MODEL"]

        proc_log = ctx.run_dir / "process.log"
        try:
            agents = runtime.prepare_run_dir(ctx.run_dir)
            state = ctx.run_dir / "state"
            state.mkdir(parents=True, exist_ok=True)
            (state / "task.json").write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            env["TRINITY_STATE_DIR"] = str(state)
            with proc_log.open("w", encoding="utf-8") as out:
                proc = subprocess.Popen([sys.executable, "run.py", ctx.code], cwd=agents, env=env,
                                        stdout=out, stderr=subprocess.STDOUT)
                with self._lock:
                    self._procs[run_id] = proc
                exit_code, timed_out = self._watch(ctx, proc, agents, s.run_timeout_min * 60)
        except runtime.RuntimeUnavailable as e:
            self._finish(ctx, None, str(e))
            return
        except Exception as e:  # noqa: BLE001
            log.exception("Не удалось запустить агента")
            self._finish(ctx, None, f"Не удалось запустить агента: {e}")
            return
        finally:
            with self._lock:
                self._procs.pop(run_id, None)
        tail = proc_log.read_text(encoding="utf-8", errors="replace")[-3000:] if proc_log.exists() else ""
        reason = None
        if timed_out:
            reason = f"Агент не уложился в {s.run_timeout_min} мин и был остановлен"
        elif exit_code != 0:
            reason = _reason_from_log(tail) or "Процесс агента завершился с ошибкой"
        self._finish(ctx, exit_code, reason, tail)

    def _env(self, user: User) -> dict[str, str]:
        s = get_settings()
        env = {k: v for k, v in os.environ.items() if k.upper() not in _SECRET_ENV}
        if user.llm_mode == "own" and user.llm_key_enc:
            env["LLM_API_KEY"] = decrypt(user.llm_key_enc) or ""
            env["LLM_BASE_URL"] = user.llm_base_url or ""
            env["LLM_MODEL"] = user.llm_model or s.llm_model
        else:
            env["LLM_BASE_URL"], env["LLM_API_KEY"], env["LLM_MODEL"] = server_llm()
        if _is_local_url(env["LLM_BASE_URL"]):
            # Модель на этом компьютере (LM Studio, Ollama) отвечает медленно; у qwen3 отключаем «размышления»
            env["LLM_TIMEOUT"] = "600"
            if "qwen3" in env["LLM_MODEL"].lower():
                env["LLM_NO_THINK"] = "1"
        token = decrypt(user.gh_token_enc)
        if token:
            env["GITHUB_TOKEN"] = token
            env["TRINITY_COMMIT_REPO"] = user.gh_repo or ""
            env["TRINITY_COMMIT_BRANCH"] = user.gh_branch or ""
        env.update(GITHUB_REPO=s.team_repo, TRINITY_GITHUB_API=s.github_api_url,
                   TRINITY_CODE_TIMEOUT=str(s.code_timeout_sec), PYTHONIOENCODING="utf-8", PYTHONUNBUFFERED="1")
        return env

    @staticmethod
    def _task_payload(task: Task) -> dict:
        description = task.description
        rework = [c for c in task.comments if c["kind"] == "rework"]
        if task.attempt > 1 and rework:
            description += f"\n\nКомментарий проверяющего к попытке {task.attempt - 1}: {rework[-1]['text']}"
        return {"id": task.code, "title": task.title, "description": description, "label": task.label,
                "requestedAgent": task.requested_agent,
                "number": task.source_number, "url": task.source_url, "status": task.status,
                "comments": [c["text"] for c in task.comments], "attempt": task.attempt}

    def _watch(self, ctx: RunContext, proc: subprocess.Popen, agents: Path, timeout: float) -> tuple[int, bool]:
        log_path = agents / "logs" / f"{ctx.code}.jsonl"
        offset, deadline = 0, time.monotonic() + timeout
        while True:
            done = proc.poll() is not None
            offset = self._read_steps(ctx, log_path, offset)
            self._read_state(ctx)
            if done:
                return proc.returncode, False
            if time.monotonic() > deadline:
                proc.kill()
                proc.wait(timeout=10)
                self._read_steps(ctx, log_path, offset)
                return proc.returncode or -1, True
            time.sleep(POLL_SEC)

    def _read_steps(self, ctx: RunContext, path: Path, offset: int) -> int:
        if not path.exists():
            return offset
        with path.open("rb") as f:
            f.seek(offset)
            chunk = f.read()
        if not chunk:
            return offset
        text = ctx.steps_buf + chunk.decode("utf-8", errors="replace")
        lines = text.split("\n")
        ctx.steps_buf = lines.pop()  # незаконченная строка
        records = []
        for line in lines:
            try:
                records.append(json.loads(line))
            except json.JSONDecodeError:
                continue
        if records:
            self._apply_steps(ctx, records)
        return offset + len(chunk)

    def _apply_steps(self, ctx: RunContext, records: list[dict]) -> None:
        events = []
        with session_scope() as db:
            task = db.get(Task, ctx.task_pk)
            user = db.get(User, ctx.user_id)
            for rec in records:
                step = normalize_step(rec)
                if "id" not in step or "kind" not in step:
                    continue
                task.steps = upsert_step(task.steps or [], step)
                if not ctx.routed and step.get("agent") in ("analyst", "data_engineer", "ml_engineer"):
                    ctx.routed = True
                    task.agent = step["agent"]
                    add_event(task, "routed", f"Назначил агента {step['agent']}", "orchestrator", "agent")
                    events.append({"type": "task.updated"})
                if step["kind"] == "plan" and step["state"] == "done" and step.get("detail"):
                    task.plan = _plan_from(step["detail"])
                kind = "step.started" if step["state"] == "running" else "step.finished"
                events.append({"type": kind, "taskId": task.code, "step": step})
            touch(task)
            for e in events:
                if e["type"] != "task.updated":
                    bus.publish(ctx.user_id, e)
            if any(e["type"] == "task.updated" for e in events):
                publish_task(task, user)

    def _read_state(self, ctx: RunContext) -> None:
        state = ctx.run_dir / "state"
        tests_file = state / "tests.json"
        if tests_file.exists():
            raw = tests_file.read_text(encoding="utf-8")
            if raw != ctx.seen_tests:
                ctx.seen_tests = raw
                try:
                    tests = json.loads(raw)
                except json.JSONDecodeError:
                    tests = None
                if tests is not None:
                    with session_scope() as db:
                        task = db.get(Task, ctx.task_pk)
                        task.tests = tests
                        touch(task)
                    for t in tests:
                        bus.publish(ctx.user_id, {"type": "test.result", "taskId": ctx.code, "test": t})
        updates = state / "updates.jsonl"
        if updates.exists():
            lines = updates.read_text(encoding="utf-8").splitlines()
            new = lines[ctx.updates_read:]
            if new:
                ctx.updates_read = len(lines)
                with session_scope() as db:
                    task = db.get(Task, ctx.task_pk)
                    user = db.get(User, ctx.user_id)
                    agent = agent_author(task.agent or "orchestrator")
                    for line in new:
                        try:
                            u = json.loads(line)
                        except json.JSONDecodeError:
                            continue
                        text = str(u.get("comment") or "")[:5000]
                        if text:
                            add_comment(task, "comment", text, agent)
                        # Статус агента на доске: «В работе» или «Готово к проверке» (остальные ставит человек)
                        status = u.get("status") if u.get("status") in ("in_progress", "review") else None
                        board.sync(task, user, status=status, comment=text or None, by=agent["name"])
                    touch(task)

    # ----- завершение -----

    def _finish(self, ctx: RunContext, exit_code: int | None, reason: str | None, tail: str = "") -> None:
        state = ctx.run_dir / "state"
        with session_scope() as db:
            run = db.get(Run, ctx.run_id)
            task = db.get(Task, ctx.task_pk)
            user = db.get(User, ctx.user_id)
            now = utcnow()
            run.finished_at, run.exit_code = now, exit_code
            steps = task.steps or []
            ready = next((s for s in reversed(steps) if s.get("kind") == "ready"), None)
            if reason is None and ready is None:
                reason = _reason_from_log(tail) or "Агент завершился, не сдав работу"
            run.status = "failed" if reason else "finished"

            # Шаги, оставшиеся в состоянии running, закрываем
            closed = []
            for s in steps:
                if s.get("state") == "running":
                    s = {**s, "state": "error", "finishedAt": iso(now)}
                    bus.publish(ctx.user_id, {"type": "step.finished", "taskId": task.code, "step": s})
                closed.append(s)
            steps = closed
            if reason:
                step = {"id": uid("error-"), "kind": "ready", "agent": "orchestrator",
                        "title": "Нужна помощь человека", "detail": reason, "state": "error",
                        "startedAt": iso(now), "finishedAt": iso(now)}
                if tail:
                    step["log"] = tail
                steps = [*steps, step]
                bus.publish(ctx.user_id, {"type": "step.finished", "taskId": task.code, "step": step})
                # В чате причина уже видна шагом «Нужна помощь человека»; комментарий — только в Issue
                board.sync(task, user, comment=f"{reason}. Нужна помощь человека.",
                           by=agent_author("orchestrator")["name"])
            task.steps = steps

            ws = self._json(state / "workspace.json")
            commit = self._json(state / "commit.json")
            if commit:
                if commit.pop("local", False):
                    commit["url"] = f"/api/v1/tasks/{task.code}/archive"
                task.commit = commit
            report_md = None
            if ws:
                report_file = Path(ws["repo"]) / "reports" / f"{task.code}.md"
                if report_file.is_file():
                    report_md = report_file.read_text(encoding="utf-8", errors="replace")
            changed = self._changed(state)
            if report_md:
                task.report = parse_report(report_md, changed)

            started = run.started_at or now
            if started.tzinfo is None:
                started = started.replace(tzinfo=timezone.utc)
            task.agent_duration_min = max(1, round((now - started).total_seconds() / 60))
            # Упавшие прогоны тестов (у шага «нет автотестов» вывода pytest нет)
            fixes = sum(1 for s in steps if s.get("kind") == "test" and s.get("state") == "error" and s.get("log"))
            success = reason is None and ready is not None and ready.get("state") == "done"
            task.run = {"model": run.model, "fixAttempts": fixes, "logUrl": f"/api/v1/tasks/{task.code}/log",
                        "success": success, "exitCode": exit_code}
            task.status = "review"
            board.sync(task, user, status="review")
            if task.first_review_at is None:
                task.first_review_at = now
            add_event(task, "review", "Готово к проверке" if success else "Нужна помощь человека",
                      task.agent or "orchestrator", "agent")
            touch(task)
            bus.publish(ctx.user_id, {"type": "task.status", "taskId": task.code, "status": "review"})
            publish_task(task, user)

    @staticmethod
    def _json(path: Path) -> dict | None:
        try:
            return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
        except json.JSONDecodeError:
            return None

    @staticmethod
    def _changed(state: Path) -> list[str]:
        archive = state / "changes.zip"
        if not archive.exists():
            return []
        with zipfile.ZipFile(archive) as z:
            return z.namelist()


runner = Runner()


def recover_interrupted() -> int:
    """После перезапуска сервера задачи «в работе» без живого процесса отдаются человеку."""
    from sqlalchemy import select

    n = 0
    with session_scope() as db:
        for run in db.scalars(select(Run).where(Run.status.in_(("queued", "running")))):
            run.status, run.finished_at = "failed", utcnow()
            task = db.get(Task, run.task_pk)
            if task and task.status == "in_progress":
                now = iso(utcnow())
                task.steps = [*(task.steps or []), {
                    "id": uid("error-"), "kind": "ready", "agent": "orchestrator", "title": "Нужна помощь человека",
                    "detail": "Запуск прерван перезапуском сервера", "state": "error",
                    "startedAt": now, "finishedAt": now}]
                task.status = "review"
                add_event(task, "review", "Запуск прерван перезапуском сервера", "orchestrator", "agent")
                touch(task)
                n += 1
    return n


def _reason_from_log(tail: str) -> str | None:
    """Понятная причина из вывода агента: последняя строка «Ошибка: …» или «Не удалось …»."""
    for line in reversed((tail or "").splitlines()):
        line = line.strip()
        if line.startswith(("Ошибка:", "Не удалось")):
            return line.removeprefix("Ошибка:").strip()
    return None


def _is_local_url(url: str) -> bool:
    """Адрес модели на этом компьютере или в локальной сети (localhost, 127.x, 192.168.x и т. п.)."""
    import ipaddress
    from urllib.parse import urlparse

    host = (urlparse(url).hostname or "").lower()
    if host in ("localhost", "host.docker.internal") or host.endswith(".localhost"):
        return True
    try:
        return not ipaddress.ip_address(host).is_global
    except ValueError:
        return False
