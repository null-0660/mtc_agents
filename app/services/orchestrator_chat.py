"""Orchestrator в чате: отличает задачу для команды от вопроса и отвечает на вопросы сам.

Задача («Проверь качество таблицы кликов») — создаётся и уходит агенту.
Вопрос или приветствие («кто ты», «что умеешь») — Orchestrator отвечает в чате, задача не создаётся
и агент не запускается.
"""
import logging
import re

import httpx

from app.models import User
from app.security import decrypt
from app.services.server_llm import server_llm

log = logging.getLogger(__name__)

# Слова, по которым сообщение — точно задача для команды
_TASK_WORDS = re.compile(
    r"(провер|подключ|улучш|загруз|построй|собер|посчит|обуч|сравни|найди|исправ|добав|создай|сделай|"
    r"витрин|таблиц|датасет|данн|источник|пайплайн|etl|модел|признак|метрик|качеств|пропуск|дубл|аномал|"
    r"клик|показ|rtb|конверс|ctr|auc|csv|parquet|sql|колонк|столб|выгрузк)",
    re.IGNORECASE,
)
# Вопросы и реплики, на которые отвечает сам Orchestrator
_CHAT_PHRASES = re.compile(
    r"^\s*(привет|здравствуй|добрый|хай|hello|hi|кто ты|ты кто|что ты|что умеешь|что ты умеешь|"
    r"как (ты )?работа|как пользоват|помоги|помощь|help|спасибо|ок|окей|понятно|как дела|зачем|"
    r"что такое trinity|что за|расскажи о себе)",
    re.IGNORECASE,
)

_IMPERATIVE = re.compile(
    r"^\s*(пожалуйста\s+)?(проверь|подключи|улучши|собери|сделай|найди|посчитай|добавь|построй|обучи|исправь|"
    r"создай|загрузи|сравни|почисти|очисти|оцени|напиши|запусти|подготовь|выгрузи|проанализируй|настрой)",
    re.IGNORECASE,
)
_QUESTION = re.compile(
    r"^\s*(как|что|зачем|почему|где|когда|какой|какая|какие|каких|какое|можно ли|сколько|чем|кто|"
    r"расскажи|объясни|подскажи)\b",
    re.IGNORECASE,
)

ABOUT = (
    "Я Orchestrator TRINITY. Принимаю задачи по данным и передаю их агентам команды: "
    "Analyst проверяет качество данных (пропуски, дубли, аномалии), Data Engineer подключает новые "
    "источники и витрины, ML Engineer улучшает модели и сравнивает их с базовой метрикой. "
    "Агент пишет план и код, запускает тесты и сдаёт отчёт, а вы принимаете работу или возвращаете "
    "на доработку. Напишите задачу, например: «Проверь качество таблицы кликов»."
)

SYSTEM_PROMPT = (
    "Ты — Orchestrator TRINITY, рабочего места ML-команды. В команде три агента: Analyst (качество данных: "
    "пропуски, дубли, аномалии), Data Engineer (подключение источников данных, витрины, ETL), ML Engineer "
    "(улучшение ML-модели, признаки, сравнение с базовой метрикой). Данные — рекламные: пользователи, показы, "
    "клики, RTB-запросы. Человек ставит задачу в чате, ты передаёшь её агенту, агент пишет план, код, тесты "
    "и отчёт, человек принимает работу. Сейчас человек написал не задачу, а вопрос или реплику. "
    "Ответь коротко (2–4 предложения), по-русски, дружелюбно. Если уместно — подскажи пример задачи. "
    "Не выдумывай возможностей, которых нет."
)


def classify(text: str) -> str:
    """'task' — задача для агента, 'chat' — вопрос/реплика для Orchestrator."""
    t = text.strip()
    if not t:
        return "chat"
    if _CHAT_PHRASES.match(t) and not _TASK_WORDS.search(t):
        return "chat"
    # Поручение («Проверь…», «Подключи…») — задача; вопрос («Как…?», «Что такое…») — ответ в чате
    if _IMPERATIVE.match(t):
        return "task"
    if _QUESTION.match(t) or t.endswith("?"):
        return "chat"
    if _TASK_WORDS.search(t):
        return "task"
    words = re.findall(r"\w+", t)
    # Короткая реплика без слов задачи («кто ты?», «а дальше?») — это разговор, не задача
    if len(words) <= 4 or t.endswith("?"):
        return "chat"
    return "task"


def user_llm(user: User) -> tuple[str, str, str]:
    """(адрес API, ключ, модель) модели пользователя: свой ключ или «Ключ TRINITY»."""
    if user.llm_mode == "own" and user.llm_key_enc:
        return user.llm_base_url or "https://api.openai.com/v1", decrypt(user.llm_key_enc) or "", user.llm_model or ""
    return server_llm()


def clean_answer(text: str) -> str:
    """Убирает «размышления» моделей (<think>…</think>) и лишние пробелы."""
    text = re.sub(r"<think>.*?</think>", "", text or "", flags=re.DOTALL)
    return text.strip()


def reply(user: User, text: str, context: str = "") -> str:
    """Ответ Orchestrator на вопрос. Если модель недоступна — короткая справка о TRINITY."""
    base, key, model = user_llm(user)
    if not key or not model:
        return ABOUT
    system = SYSTEM_PROMPT + (f"\nКонтекст — задача в этом чате: {context}" if context else "")
    if "qwen3" in model.lower():
        system += "\n/no_think"  # у qwen3 без этого — долгие «размышления» перед коротким ответом
    try:
        r = httpx.post(
            (base or "https://api.openai.com/v1").rstrip("/") + "/chat/completions",
            headers={"Authorization": f"Bearer {key}"},
            json={"model": model, "temperature": 0.3, "max_tokens": 400,
                  "messages": [{"role": "system", "content": system}, {"role": "user", "content": text}]},
            timeout=120,
        )
        r.raise_for_status()
        answer = clean_answer((r.json().get("choices") or [{}])[0].get("message", {}).get("content") or "")
    except (httpx.HTTPError, ValueError, AttributeError, IndexError) as e:
        log.warning("Orchestrator не получил ответ модели: %s", e)
        return ABOUT
    return answer or ABOUT
