"""Подключение к языковой модели (LLM).

Всё, что касается конкретной нейросети, живёт только здесь.
Когда команда выберет модель, меняем настройки в файле .env, а не код.

Работает с любой моделью, у которой OpenAI-совместимый API
(OpenAI, YandexGPT, DeepSeek, Qwen, локальные модели через vLLM/Ollama и т.д.).
"""
import os
import re
import time

from dotenv import load_dotenv
from openai import OpenAI

load_dotenv()

BASE_URL = os.getenv("LLM_BASE_URL")  # адрес API; пусто = официальный OpenAI
API_KEY = os.getenv("LLM_API_KEY")
MODEL = os.getenv("LLM_MODEL", "gpt-4o-mini")

_client = None


def _get_client():
    global _client
    if _client is None:
        if not API_KEY:
            raise RuntimeError("Нет ключа: впиши LLM_API_KEY в файл .env")
        # При перегрузке модели — до 3 повторов по 60 с, чтобы не висеть минутами
        _client = OpenAI(base_url=BASE_URL or None, api_key=API_KEY, max_retries=1, timeout=float(os.getenv("LLM_TIMEOUT", "60")))
    return _client


def chat(messages, tools):
    """Отправляет переписку модели и возвращает её ответ.

    messages — история диалога (список словарей).
    tools    — описание инструментов, которые модель может вызвать.
    Возвращает словарь: {"content": текст или None, "tool_calls": [...]}.
    """
    if os.getenv("LLM_NO_THINK") and messages:
        # qwen3: «/no_think» в системном сообщении, а если его нет — в первом сообщении пользователя
        i = 0 if messages[0].get("role") == "system" else next(
            (k for k, m in enumerate(messages) if m.get("role") == "user"), None)
        if i is not None and not str(messages[i].get("content")).endswith("/no_think"):
            messages[i] = {**messages[i], "content": str(messages[i].get("content")) + "\n/no_think"}
    params = {"model": MODEL, "messages": messages, "temperature": 0.2}
    if tools:  # без инструментов (например, для определения типа задачи) параметр не передаём
        params["tools"] = tools
    # Локальная модель может вернуть пустой ответ, пока загружается, — пробуем ещё раз
    for attempt in range(3):
        resp = _get_client().chat.completions.create(**params)
        if resp.choices:
            break
        time.sleep(5 * (attempt + 1))
    else:
        raise RuntimeError("Модель вернула пустой ответ. Проверьте, что она загружена и сервер модели запущен")
    msg = resp.choices[0].message
    calls = []
    for c in msg.tool_calls or []:
        calls.append({"id": c.id, "name": c.function.name, "arguments": c.function.arguments})
    content = msg.content
    if content and "<think>" in content:  # «размышления» модели в ответ не попадают
        content = re.sub(r"<think>.*?</think>", "", content, flags=re.DOTALL).strip()
    return {"content": content, "tool_calls": calls, "raw": msg.model_dump(exclude_none=True)}
