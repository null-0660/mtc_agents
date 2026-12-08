"""Запуск агента на задаче.

Примеры:
  python run.py 11     — задача #11 с доски GitHub Issues
  python run.py DQ-1   — локальная тестовая задача из sandbox/tasks.json

Перед задачами с доски один раз запусти python sync_team.py (скачает базу знаний и ML-проект).

Оркестратор (временная версия, настоящий доделывает разработчик):
  1. берёт задачу с доски;
  2. определяет её тип: по метке, а если метки нет или она незнакомая — через LLM по тексту задачи;
  3. отдаёт задачу нужному агенту.
"""
import re
import sys

import llm
import team
import tools
from agent import run_agent

# Тип задачи -> агент
AGENT_BY_TYPE = {"quality": "analyst", "de": "data_engineer", "ml": "ml_engineer"}

CLASSIFY_PROMPT = """Определи тип задачи для ML-команды. Ответь ОДНИМ словом:
quality — проверка качества данных (пропуски, дубли, аномалии, распределения);
de — подключение нового источника данных, ETL-пайплайн, витрина, загрузка и преобразование данных;
ml — улучшение ML-модели (признаки, алгоритмы, метрики, сравнение с базовой моделью).

Задача: {title}
{description}"""


def detect_type(task):
    """Возвращает (тип задачи, как определили)."""
    label = task.get("label")
    if label in AGENT_BY_TYPE:
        return label, "по метке"

    # Метки нет — спрашиваем модель
    answer = llm.chat([{"role": "user", "content": CLASSIFY_PROMPT.format(**task)}], tools=None)
    text = (answer["content"] or "").strip().lower()
    words = re.findall(r"[a-z]+", text)
    for t in AGENT_BY_TYPE:
        if t in words:
            return t, "через LLM по тексту задачи"
    return None, f"LLM не смогла определить тип (ответ: {text!r})"


def main():
    if len(sys.argv) < 2:
        print("Укажи задачу, например: python run.py 11 (с доски) или python run.py DQ-1")
        return
    task = tools.get_task(sys.argv[1])
    task["workspace"] = team.prepare_workspace(task)
    task_type, how = detect_type(task)
    if not task_type:
        print(f"Не удалось определить тип задачи: {how}")
        return
    role = AGENT_BY_TYPE[task_type]
    task["route"] = {"type": task_type, "how": how, "agent": role}
    print(f"Задача {task['id']}: {task['title']}")
    print(f"Тип '{task_type}' ({how}) -> агент {role}")
    print(f"Рабочая папка: {task['workspace']}\n")
    result = run_agent(task, role)
    print("\nИтог:", result)


if __name__ == "__main__":
    main()
