"""Агент для тестов: без LLM и сети проходит те же шаги, что настоящий, через tools.py бэкенда.

Поведение задаётся словом в заголовке задачи: CRASH — процесс падает после выбора агента,
FAIL — тесты не проходят.
"""
import json
import os
import sys
import time
from pathlib import Path

import tools

HERE = Path(__file__).parent
task = tools.get_task(sys.argv[1])
log_path = HERE / "logs" / f"{task['id']}.jsonl"
log_path.parent.mkdir(exist_ok=True)
n = 0


def now():
    return time.strftime("%Y-%m-%dT%H:%M:%S")


def step(kind, agent, title, detail="", state="done", log=None):
    global n
    n += 1
    rec = {"task_id": task["id"], "id": f"{kind}-{n}", "kind": kind, "agent": agent, "title": title,
           "detail": detail, "state": "running", "startedAt": now()}
    with log_path.open("a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        rec.update(state=state, finishedAt=now())
        if log:
            rec["log"] = log
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")


step("route", "orchestrator", "Принимаю задачу", "Передаю задачу агенту analyst (тип 'quality', по метке)")
if "CRASH" in task["title"]:
    raise SystemExit("падение агента")
tools.update_task(task["id"], "Агент analyst взял задачу в работу", "in_progress")
step("read_task", "analyst", "Читаю задачу", task["title"], log=task["description"])

ws = HERE / "sandbox" / "work" / task["id"]
(ws / "tests").mkdir(parents=True, exist_ok=True)
(ws / "tests" / "test_solution.py").write_text(
    "from solution import answer\n\n\ndef test_answer():\n    assert answer() == 42\n\n\n"
    "def test_env_is_clean():\n    import os\n"
    "    assert not [k for k in os.environ if 'KEY' in k.upper() or 'TOKEN' in k.upper()]\n",
    encoding="utf-8")
(ws / "conftest.py").write_text("", encoding="utf-8")
tools.set_workspace(ws)
step("read_kb", "analyst", "Читаю базу знаний", tools.search_kb("качество данных")[:100])
step("plan", "analyst", "Пишу план", "1. Написать функцию\n2. Прогнать тесты\n3. Написать отчёт")
tools.write_file("solution.py", f"def answer():\n    return {41 if 'FAIL' in task['title'] else 42}\n")
step("code", "analyst", "Пишу код", "solution.py — 2 строки")
tools.write_file("env_check.py", "import os\nprint(sorted(k for k in os.environ"
                                 " if 'KEY' in k.upper() or 'TOKEN' in k.upper()))\n")
env_report = tools.run_code("python env_check.py")
result = tools.run_tests()
step("test", "analyst", "Гоняю тесты", "Тесты прошли" if result["passed"] else "Тесты упали",
     state="done" if result["passed"] else "error", log=result["output"])
if result["passed"]:
    report = ("Проверка выполнена, критичных проблем не найдено.\n\n"
              "- Пропусков в ключевых колонках нет\n- Дубликатов: 0\n\n"
              f"ROC-AUC: 0.74 (baseline 0.70)\n\nОкружение кода: {env_report.strip()}\n"
              f"Секреты в процессе агента: {sorted(k for k in os.environ if k in ('GITHUB_TOKEN', 'SECRET_KEY'))}\n")
    tools.write_file(f"reports/{task['id']}.md", report)
    step("report", "analyst", "Пишу отчёт", "Отчёт с выводами готов")
    step("commit", "analyst", "Сохраняю код в GitHub", "Коммит",
         log=tools.commit(f"agent/{task['id']}", f"{task['id']}: {task['title']}"))
    tools.update_task(task["id"], "Агент analyst: задача выполнена, тесты пройдены", "review")
    step("ready", "orchestrator", "Готово к проверке", "Жду Human Review")
else:
    tools.update_task(task["id"], "Агент analyst не справился: тесты так и не прошли. Нужна помощь человека.", "review")
    step("ready", "orchestrator", "Нужна помощь человека", "Агент не справился", state="error")
