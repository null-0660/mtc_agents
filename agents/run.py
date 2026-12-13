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


# Подсказки по словам задачи — если модель ответила не по формату
KEYWORDS = {
    "ml": ("модел", "признак", "метрик", "обуч", "предсказ", "auc", "f1", "порог", "classifier", "фич"),
    "de": ("подключ", "витрин", "источник", "etl", "пайплайн", "загруз", "выгрузк", "покуп", "интеграц", "стрим"),
    "quality": ("качеств", "пропуск", "дубл", "аномал", "провер", "выброс", "целостн", "распредел"),
}


def type_by_keywords(text):
    low = text.lower()
    scores = {t: sum(w in low for w in words) for t, words in KEYWORDS.items()}
    best = max(scores, key=scores.get)
    return best if scores[best] else None


def detect_type(task):
    """Возвращает (тип задачи, как определили)."""
    label = task.get("label")
    if label in AGENT_BY_TYPE:
        return label, "по метке"
    requested = {v: k for k, v in AGENT_BY_TYPE.items()}.get(task.get("requestedAgent") or "")
    if requested:
        return requested, "агента выбрал человек"

    # Метки нет — спрашиваем модель
    answer = llm.chat([{"role": "user", "content": CLASSIFY_PROMPT.format(**task)}], tools=None)
    text = (answer["content"] or "").strip().lower()
    words = re.findall(r"[a-z]+", text)
    for t in AGENT_BY_TYPE:
        if t in words:
            return t, "через LLM по тексту задачи"
    by_words = type_by_keywords(f"{task.get('title', '')} {task.get('description', '')}")
    if by_words:
        return by_words, "по словам задачи"
    return None, "это не похоже на задачу для команды: нет ни данных для проверки, ни источника, ни модели"


def main():
    if len(sys.argv) < 2:
        print("Укажи задачу, например: python run.py 11 (с доски) или python run.py DQ-1")
        return
    task = tools.get_task(sys.argv[1])
    task["workspace"] = team.prepare_workspace(task)
    task_type, how = detect_type(task)
    if not task_type:
        print(f"Не удалось определить тип задачи: {how}. "
              "Уточните, что сделать, например: «Проверь качество таблицы кликов»")
        return
    role = AGENT_BY_TYPE[task_type]
    task["route"] = {"type": task_type, "how": how, "agent": role}
    print(f"Задача {task['id']}: {task['title']}")
    print(f"Тип '{task_type}' ({how}) -> агент {role}")
    print(f"Рабочая папка: {task['workspace']}\n")
    result = run_agent(task, role)
    print("\nИтог:", result)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # noqa: BLE001 — бэкенд показывает человеку строку «Ошибка: …»
        import traceback
        traceback.print_exc()
        print(f"Ошибка: {e}")
        sys.exit(1)
