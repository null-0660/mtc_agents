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
READY_STATUS = "ready-for-review"   # статус «Готово к проверке»
FAILED_STATUS = "needs-human"       # агент не справился, нужен человек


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
    """Пишет каждый шаг агента в файл logs/<задача>.jsonl — по нему потом видно, что делал агент.
    Этот же файл будет показывать сайт (формат согласовать с дизайнером и разработчиком)."""

    def __init__(self, task_id, role):
        LOG_DIR.mkdir(exist_ok=True)
        self.path = LOG_DIR / f"{task_id}.jsonl"
        self.path.write_text("", encoding="utf-8")
        self.task_id, self.role, self.n = task_id, role, 0

    def write(self, kind, data):
        self.n += 1
        rec = {"task_id": self.task_id, "agent": self.role, "step": self.n,
               "time": time.strftime("%Y-%m-%dT%H:%M:%S"), "type": kind, "data": data}
        with self.path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        print(f"[{self.n:02}] {kind}: {str(data)[:150]}")


def run_agent(task, role):
    """Решает одну задачу. Возвращает словарь с итогом."""
    log = StepLog(task["id"], role)
    started = time.time()
    state = {"plan": None, "tests_passed": False, "test_fails": 0}

    messages = [
        {"role": "system", "content": system_prompt(role)},
        {"role": "user", "content": f"Задача {task['id']}: {task['title']}\n\n{task['description']}"},
    ]
    log.write("task", {"title": task["title"], "route": task.get("route")})

    report = None
    for _ in range(MAX_STEPS):
        answer = llm.chat(messages, TOOLS)
        if answer["content"]:
            log.write("thought", answer["content"])

        if not answer["tool_calls"]:
            # Модель ответила текстом и ничего не вызвала — напоминаем порядок работы.
            messages.append({"role": "assistant", "content": answer["content"] or ""})
            messages.append({"role": "user", "content": "Продолжай по порядку работы, используя инструменты."})
            continue

        messages.append(answer["raw"])

        for call in answer["tool_calls"]:
            result = _execute(call, state, log)
            messages.append({"role": "tool", "tool_call_id": call["id"], "content": result})
            if call["name"] == "finish" and state.get("report"):
                report = state["report"]

        if report or state["test_fails"] >= MAX_TEST_FAILS:
            break

    return _wrap_up(task, role, report, state, log, time.time() - started)


def _execute(call, state, log):
    """Выполняет один вызов инструмента с проверкой правил. Возвращает текст для модели."""
    name = call["name"]
    try:
        args = json.loads(call["arguments"] or "{}")
    except json.JSONDecodeError:
        return "Ошибка: аргументы не в формате JSON. Повтори вызов."
    log.write("tool_call", {"tool": name, "args": args})

    try:
        if name == "submit_plan":
            state["plan"] = args
            result = "План принят. Можно приступать к работе."
        elif name in ("write_file", "run_code") and not state["plan"]:
            result = "Сначала отправь план через submit_plan."
        elif name == "write_file" and args.get("path", "").startswith("tests/"):
            result = "Тесты в tests/ менять нельзя."
        elif name == "run_tests":
            r = tools.run_tests()
            state["tests_passed"] = r["passed"]
            if not r["passed"]:
                state["test_fails"] += 1
            left = MAX_TEST_FAILS - state["test_fails"]
            result = ("ТЕСТЫ ПРОШЛИ" if r["passed"] else f"ТЕСТЫ УПАЛИ (осталось попыток: {left})") \
                + "\n" + r["output"]
        elif name == "finish":
            if not state["tests_passed"]:
                result = "Нельзя сдать работу: тесты не пройдены. Запусти run_tests."
            else:
                state["report"] = args["report"]
                result = "Работа принята."
        elif name == "write_file":
            state["tests_passed"] = False  # код изменился — тесты нужно прогнать заново
            result = tools.write_file(**args)
        elif name in ("search_kb", "list_files", "read_file", "run_code"):
            result = getattr(tools, name)(**args)
        else:
            result = f"Нет такого инструмента: {name}"
    except Exception as e:  # ошибка инструмента не должна ронять агента — пусть модель разберётся
        result = f"Ошибка: {e}"

    log.write("tool_result", {"tool": name, "result": str(result)[:2000]})
    return str(result)


def _wrap_up(task, role, report, state, log, seconds):
    """Финал: сохранить отчёт, закоммитить, обновить задачу на доске."""
    ok = report is not None
    if ok:
        path = f"reports/{task['id']}.md"
        tools.write_file(path, report)
        log.write("commit", tools.commit(f"agent/{task['id']}", f"{task['id']}: {task['title']}"))
        comment = f"Агент {role}: задача выполнена, тесты пройдены. Отчёт: {path}\n\n{report[:1500]}"
        status = READY_STATUS
    else:
        reason = "тесты так и не прошли" if state["test_fails"] >= MAX_TEST_FAILS else "закончился лимит шагов"
        comment = f"Агент {role} не справился: {reason}. Нужна помощь человека. Лог: logs/{task['id']}.jsonl"
        status = FAILED_STATUS
    log.write("update_task", tools.update_task(task["id"], comment, status))
    result = {"task_id": task["id"], "agent": role, "success": ok,
              "seconds": round(seconds), "steps": log.n, "status": status}
    log.write("done", result)
    return result
