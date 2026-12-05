"""Запуск агента на задаче с доски.

Пример:  python run.py DQ-1

Оркестратор (временная версия, настоящий доделывает разработчик):
  1. берёт задачу с доски;
  2. определяет её тип: по метке, а если метки нет или она незнакомая — через LLM по тексту задачи;
  3. отдаёт задачу нужному агенту.
"""
import re
import sys

import llm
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
        print("Укажи id задачи, например: python run.py DQ-1")
        return
    task = tools.get_task(sys.argv[1])
    task_type, how = detect_type(task)
    if not task_type:
        print(f"Не удалось определить тип задачи: {how}")
        return
    role = AGENT_BY_TYPE[task_type]
    task["route"] = {"type": task_type, "how": how, "agent": role}
    print(f"Задача {task['id']}: тип '{task_type}' ({how}) -> агент {role}\n")
    result = run_agent(task, role)
    print("\nИтог:", result)


if __name__ == "__main__":
    main()
