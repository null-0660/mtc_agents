"""Цикл агента: думает -> вызывает инструмент -> получает результат -> снова думает.

Код (а не модель) следит за правилами:
  - писать файлы можно только после плана (submit_plan);
  - сдать работу (finish) можно только после зелёных тестов;
  - не больше MAX_STEPS шагов и MAX_TEST_FAILS упавших прогонов тестов.
В конце код сам сохраняет отчёт, коммитит и обновляет задачу на доске.
"""
import json
import time
from pathlib import Path

import llm
import tools
from prompts import system_prompt

MAX_STEPS = 25        # сколько раз агент может обратиться к модели
MAX_TEST_FAILS = 3    # сколько раз тесты могут упасть, прежде чем агент сдастся
LOG_DIR = Path(__file__).parent / "logs"
# Статусы задач — как на сайте: new -> in_progress -> review -> accepted / rework
IN_PROGRESS_STATUS = "in_progress"  # агент взял задачу
REVIEW_STATUS = "review"            # готово к проверке человеком (и при успехе, и если агент не справился)


def _fn(name, description, props=None, required=None):
    """Короткая запись описания инструмента в формате, который понимает модель."""
    return {"type": "function", "function": {
        "name": name, "description": description,
        "parameters": {"type": "object", "properties": props or {}, "required": required or []}}}


_STR = {"type": "string"}
TOOLS = [
    _fn("search_kb", "Поиск в базе знаний: описания таблиц, правила качества, правила команды.",
        {"query": _STR}, ["query"]),
    _fn("list_files", "Список файлов в репозитории (или в его подпапке).", {"path": _STR}),
    _fn("read_file", "Прочитать файл из репозитория.", {"path": _STR}, ["path"]),
    _fn("submit_plan", "Отправить план работы. Обязательно до записи файлов.",
        {"plan": _STR, "specification": _STR, "done_criteria": _STR},
        ["plan", "specification", "done_criteria"]),
    _fn("write_file", "Создать или перезаписать файл в репозитории.",
        {"path": _STR, "content": _STR}, ["path", "content"]),
    _fn("run_code", "Запустить скрипт, например 'python analytics/report.py'.",
        {"command": _STR}, ["command"]),
    _fn("run_tests", "Прогнать все автотесты (pytest)."),
    _fn("finish", "Сдать работу. Можно только после успешного run_tests.",
        {"report": {"type": "string", "description": "Отчёт в markdown"}}, ["report"]),
]


class StepLog:
    """Пишет шаги агента в logs/<задача>.jsonl в формате сайта TRINITY (AgentStep из frontend).

    Одна строка — состояние одного шага: {task_id, id, kind, agent, title, detail, state,
    startedAt, finishedAt, log}. Шаг сначала пишется со state="running", потом той же id
    со state="done" или "error" — сайт показывает последнюю строку для каждого id.
    kind: route, read_task, read_kb, plan, code, test, commit, report, ready.
    """

    def __init__(self, task_id):
        LOG_DIR.mkdir(exist_ok=True)
        self.path = LOG_DIR / f"{task_id}.jsonl"
        self.path.write_text("", encoding="utf-8")
        self.task_id, self.n, self.steps = task_id, 0, {}

    @staticmethod
    def _now():
        return time.strftime("%Y-%m-%dT%H:%M:%S")

    def _write(self, rec):
        with self.path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        print(f"[{rec['id']}] {rec['kind']} {rec['state']}: {rec['title']} — {str(rec['detail'])[:120]}")

    def start(self, kind, agent, title, detail="", log=None):
        self.n += 1
        rec = {"task_id": self.task_id, "id": f"{kind}-{self.n}", "kind": kind, "agent": agent,
               "title": title, "detail": detail, "state": "running", "startedAt": self._now()}
        if log:
            rec["log"] = log
        self.steps[rec["id"]] = rec
        self._write(rec)
        return rec["id"]

    def finish(self, step_id, state="done", detail=None, log=None, **extra):
        rec = dict(self.steps[step_id], state=state, finishedAt=self._now(), **extra)
        if detail is not None:
            rec["detail"] = detail
        if log:
            rec["log"] = (rec.get("log", "") + "\n" + log).strip()[:4000]
        self.steps[step_id] = rec
        self._write(rec)

    def step(self, kind, agent, title, detail="", state="done", log=None, **extra):
        """Короткий шаг, который начинается и заканчивается сразу."""
        sid = self.start(kind, agent, title, detail)
        self.finish(sid, state, log=log, **extra)


# Какой шаг сайта соответствует какому инструменту
TOOL_STEP = {
    "search_kb": ("read_kb", "Читаю базу знаний"),
    "list_files": ("read_kb", "Изучаю файлы проекта"),
    "read_file": ("read_kb", "Читаю файл"),
    "submit_plan": ("plan", "Пишу план"),
    "write_file": ("code", "Пишу код"),
    "run_code": ("code", "Запускаю код"),
    "run_tests": ("test", "Гоняю тесты"),
    "finish": ("report", "Пишу отчёт"),
}


def _detail(name, args):
    """Короткое описание шага для сайта."""
    if name == "search_kb":
        return f"Запрос: {args.get('query', '')}"
    if name in ("list_files", "read_file"):
        return args.get("path") or "."
    if name == "submit_plan":
        return str(args.get("plan", ""))[:300]
    if name == "write_file":
        return f"{args.get('path', '')} — {len(str(args.get('content', '')).splitlines())} строк"
    if name == "run_code":
        return args.get("command", "")
    return ""


def run_agent(task, role):
    """Решает одну задачу. Возвращает словарь с итогом."""
    log = StepLog(task["id"])
    started = time.time()
    state = {"plan": None, "tests_passed": False, "test_fails": 0, "thought": None}

    route = task.get("route") or {}
    log.step("route", "orchestrator", "Принимаю задачу",
             f"Передаю задачу агенту {role} (тип '{route.get('type', '?')}', {route.get('how', '')})".strip())
    tools.update_task(task["id"], f"Агент {role} взял задачу в работу", IN_PROGRESS_STATUS)
    log.step("read_task", role, "Читаю задачу", task["title"], log=task.get("description", ""))

    ws = tools.workspace()
    tests = ", ".join(ws["tests"]) if ws["tests"] else "все тесты из папки tests/"
    messages = [
        {"role": "system", "content": system_prompt(role)},
        {"role": "user", "content": f"Задача {task['id']}: {task['title']}\n\n{task['description']}\n\n"
                                    f"Автотесты задачи: {tests}."},
    ]

    report = None
    incomplete = task.get("source") == "github" and (
        not ws["tests"] or not all((Path(ws["repo"]) / f).is_file() for f in ws["tests"])
    )
    if incomplete or not tools.has_tests():
        # Без автотестов агент не может доказать, что задача решена, — сразу отдаём человеку.
        state["stop_reason"] = "для задачи нет автотестов, проверить результат нечем"
        log.step("test", role, "Ищу автотесты задачи", "Автотестов нет — сдать работу нельзя", state="error")

    for _ in range(0 if state.get("stop_reason") else MAX_STEPS):
        answer = llm.chat(messages, TOOLS)
        state["thought"] = answer["content"]

        if not answer["tool_calls"]:
            # Модель ответила текстом и ничего не вызвала — напоминаем порядок работы.
            messages.append({"role": "assistant", "content": answer["content"] or ""})
            messages.append({"role": "user", "content": "Продолжай по порядку работы, используя инструменты."})
            continue

        messages.append(answer["raw"])

        for call in answer["tool_calls"]:
            result = _execute(call, state, log, role)
            messages.append({"role": "tool", "tool_call_id": call["id"], "content": result})
            if call["name"] == "finish" and state.get("report"):
                report = state["report"]
                break

        if report or state["test_fails"] >= MAX_TEST_FAILS:
            break

    return _wrap_up(task, role, report, state, log, time.time() - started)


def _execute(call, state, log, role):
    """Выполняет один вызов инструмента с проверкой правил. Возвращает текст для модели."""
    name = call["name"]
    try:
        args = json.loads(call["arguments"] or "{}")
    except json.JSONDecodeError:
        return "Ошибка: аргументы не в формате JSON. Повтори вызов."

    kind, title = TOOL_STEP.get(name, ("code", name))
    thought = state.pop("thought", None)
    sid = log.start(kind, role, title, _detail(name, args), log=thought)
    step_state, detail = "done", None

    try:
        if name == "submit_plan":
            state["plan"] = args
            result = "План принят. Можно приступать к работе."
        elif name in ("write_file", "run_code") and not state["plan"]:
            result, step_state = "Сначала отправь план через submit_plan.", "error"
        elif name == "write_file" and args.get("path", "").replace("\\", "/").lower().startswith("tests/"):
            result, step_state = "Тесты в tests/ менять нельзя.", "error"
        elif name == "run_tests":
            state["tests_passed"] = False
            r = tools.run_tests()
            state["tests_passed"] = r["passed"]
            if not r["passed"]:
                state["test_fails"] += 1
            left = MAX_TEST_FAILS - state["test_fails"]
            detail = "Тесты прошли" if r["passed"] else f"Тесты упали, осталось попыток: {left}"
            step_state = "done" if r["passed"] else "error"
            result = ("ТЕСТЫ ПРОШЛИ" if r["passed"] else f"ТЕСТЫ УПАЛИ (осталось попыток: {left})") \
                + "\n" + r["output"]
        elif name == "finish":
            if not state["tests_passed"]:
                result, step_state = "Нельзя сдать работу: тесты не пройдены. Запусти run_tests.", "error"
            else:
                if not isinstance(args.get("report"), str) or not args["report"].strip():
                    raise ValueError("Нужен непустой отчёт по задаче")
                state["report"] = args["report"]
                result, detail = "Работа принята.", "Отчёт с выводами готов"
        elif name == "write_file":
            state["tests_passed"] = False  # код изменился — тесты нужно прогнать заново
            result = tools.write_file(**args)
        elif name in ("search_kb", "list_files", "read_file", "run_code"):
            result = getattr(tools, name)(**args)
            if name == "run_code" and result.startswith("Ошибка Python"):
                step_state = "error"
        else:
            result, step_state = f"Нет такого инструмента: {name}", "error"
    except Exception as e:  # ошибка инструмента не должна ронять агента — пусть модель разберётся
        result, step_state = f"Ошибка: {e}", "error"

    if step_state == "error" and detail is None:
        detail = str(result)[:200]
    log.finish(sid, step_state, detail=detail, log=str(result)[:2000])
    return str(result)


def _wrap_up(task, role, report, state, log, seconds):
    """Финал: сохранить отчёт, закоммитить, обновить задачу на доске."""
    ok = report is not None
    if ok:
        path = f"reports/{task['id']}.md"
        tools.write_file(path, report)
        branch = f"agent/{task['id']}"
        log.step("commit", role, "Сохраняю код в GitHub",
                 f"Коммит в ветку {branch}", log=tools.commit(branch, f"{task['id']}: {task['title']}"))
        comment = f"Агент {role}: задача выполнена, тесты пройдены. Отчёт: {path}\n\n{report[:1500]}"
        title, detail = "Готово к проверке", "Жду Human Review"
    else:
        reason = state.get("stop_reason") or (
            "тесты так и не прошли" if state["test_fails"] >= MAX_TEST_FAILS else "закончился лимит шагов")
        comment = f"Агент {role} не справился: {reason}. Нужна помощь человека. Лог: logs/{task['id']}.jsonl"
        title, detail = "Нужна помощь человека", f"Агент не справился: {reason}"
    tools.update_task(task["id"], comment, REVIEW_STATUS)
    result = {"task_id": task["id"], "agent": role, "success": ok,
              "seconds": round(seconds), "steps": log.n + 1, "status": REVIEW_STATUS}
    log.step("ready", "orchestrator", title, detail, state="done" if ok else "error", result=result)
    return result
