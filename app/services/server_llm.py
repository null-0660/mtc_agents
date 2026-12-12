"""Модель для тарифа «Ключ TRINITY».

На хостинге — LLM сервера (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL). Когда TRINITY запущен на своём компьютере
(ALLOW_PRIVATE_LLM_URLS=true) и ключ сервера не задан, берётся модель, запущенная рядом в LM Studio или Ollama:
пользователю ничего не нужно настраивать, лимита запусков нет.
"""
import time

import httpx

from app.config import get_settings

# Где обычно слушают локальные серверы моделей (OpenAI-совместимый API)
LOCAL_SERVERS = (
    ("LM Studio", "http://127.0.0.1:1234/v1"),
    ("Ollama", "http://127.0.0.1:11434/v1"),
)
LOCAL_KEY = "local"
_CACHE_SEC = 15
_cache: tuple[float, tuple[str, str, str] | None] = (0.0, None)


def _pick_model(ids: list[str]) -> str | None:
    """Первая модель для текста: эмбеддинг-модели агентам не подходят."""
    usable = [m for m in ids if "embed" not in m.lower()]
    return usable[0] if usable else None


def detect_local_model() -> tuple[str, str, str] | None:
    """(название сервера, адрес API, модель) первой найденной локальной модели или None."""
    global _cache
    if not get_settings().allow_private_llm_urls:
        return None
    checked_at, found = _cache
    if time.monotonic() - checked_at < _CACHE_SEC:
        return found
    found = None
    for name, base in LOCAL_SERVERS:
        try:
            r = httpx.get(f"{base}/models", timeout=1.5)
            ids = [m.get("id", "") for m in r.json().get("data", [])] if r.status_code == 200 else []
        except (httpx.HTTPError, ValueError, AttributeError):
            continue
        model = _pick_model(ids)
        if model:
            found = (name, base, model)
            break
    _cache = (time.monotonic(), found)
    return found


def server_llm() -> tuple[str, str, str]:
    """(адрес API, ключ, модель) для тарифа «Ключ TRINITY». Пустой ключ — модель не настроена."""
    s = get_settings()
    if s.llm_api_key:
        return s.llm_base_url, s.llm_api_key, s.llm_model
    local = detect_local_model()
    if local:
        return local[1], LOCAL_KEY, local[2]
    return s.llm_base_url, "", s.llm_model


def server_llm_is_local() -> bool:
    """Тариф «Ключ TRINITY» работает на модели этого компьютера (без лимита запусков)."""
    return not get_settings().llm_api_key and detect_local_model() is not None
