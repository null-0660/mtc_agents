"""Модель для тарифа «Ключ TRINITY».

На хостинге — LLM сервера (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL). Когда TRINITY запущен на своём компьютере
(ALLOW_PRIVATE_LLM_URLS=true) и ключ сервера не задан, берётся модель, запущенная рядом в LM Studio или Ollama:
пользователю ничего не нужно настраивать, лимита запусков нет.

Агентам нужна модель с вызовом инструментов (tools): LM Studio и Ollama сообщают это сами, такие модели
выбираются первыми; из них — уже загруженная в память.
"""
import time

import httpx

from app.config import get_settings

LM_STUDIO = "http://127.0.0.1:1234"
OLLAMA = "http://127.0.0.1:11434"
LOCAL_KEY = "local"
_CACHE_SEC = 15
# (время проверки, (сервер, адрес API, модель) | None, понятная причина, если модели нет)
_cache: tuple[float, tuple[str, str, str] | None, str | None] = (0.0, None, None)

NOT_RUNNING = ("Модель не найдена: запустите LM Studio (вкладка Developer → переключатель Status: Running) "
               "или Ollama и скачайте модель с поддержкой инструментов, например qwen3-8b")


def _lm_studio() -> tuple[tuple[str, str, str] | None, str | None]:
    """LM Studio: /api/v0/models знает тип модели, загружена ли она и умеет ли tools."""
    try:
        r = httpx.get(f"{LM_STUDIO}/api/v0/models", timeout=1.5)
        models = r.json().get("data", []) if r.status_code == 200 else None
    except (httpx.HTTPError, ValueError, AttributeError):
        models = None
    if models is None:  # старые версии LM Studio — только OpenAI-совместимый список
        try:
            r = httpx.get(f"{LM_STUDIO}/v1/models", timeout=1.5)
            if r.status_code != 200:
                return None, None
            models = [{"id": m.get("id", ""), "type": "llm"} for m in r.json().get("data", [])]
        except (httpx.HTTPError, ValueError, AttributeError):
            return None, None
    llms = [m for m in models if m.get("type") in ("llm", "vlm") and "embed" not in m.get("id", "").lower()]
    if not llms:
        return None, "LM Studio запущен, но в нём нет языковых моделей: скачайте qwen3-8b во вкладке Discover"

    def rank(m: dict) -> tuple[int, int]:
        return ("tool_use" in (m.get("capabilities") or []), m.get("state") == "loaded")

    best = max(llms, key=rank)
    return ("LM Studio", f"{LM_STUDIO}/v1", best["id"]), None


def _ollama() -> tuple[tuple[str, str, str] | None, str | None]:
    """Ollama: /api/tags — скачанные модели, /api/show — умеет ли модель вызывать инструменты."""
    try:
        r = httpx.get(f"{OLLAMA}/api/tags", timeout=1.5)
        if r.status_code != 200:
            return None, None
        names = [m.get("name") or m.get("model") for m in r.json().get("models", [])]
    except (httpx.HTTPError, ValueError, AttributeError):
        return None, None
    names = [n for n in names if n and "embed" not in n.lower()]
    if not names:
        return None, "Ollama запущена, но в ней нет моделей: выполните в терминале  ollama pull qwen3:8b"
    for name in names:
        try:
            caps = httpx.post(f"{OLLAMA}/api/show", json={"model": name}, timeout=3).json().get("capabilities") or []
        except (httpx.HTTPError, ValueError, AttributeError):
            caps = []
        if "tools" in caps:
            return ("Ollama", f"{OLLAMA}/v1", name), None
    return None, (f"В Ollama нет модели с поддержкой инструментов (tools) — у {', '.join(names[:3])} её нет. "
                  "Выполните  ollama pull qwen3:8b")


def _probe() -> tuple[tuple[str, str, str] | None, str | None]:
    global _cache
    if not get_settings().allow_private_llm_urls:
        return None, None
    checked_at, found, problem = _cache
    if time.monotonic() - checked_at < _CACHE_SEC:
        return found, problem
    problems = []
    found = None
    for probe in (_lm_studio, _ollama):
        found, problem = probe()
        if found:
            break
        if problem:
            problems.append(problem)
    problem = None if found else (problems[0] if problems else NOT_RUNNING)
    _cache = (time.monotonic(), found, problem)
    return found, problem


def detect_local_model() -> tuple[str, str, str] | None:
    """(название сервера, адрес API, модель) лучшей локальной модели или None."""
    return _probe()[0]


def local_model_problem() -> str | None:
    """Почему локальная модель не найдена (для подсказки на сайте); None — найдена или это хостинг."""
    if get_settings().llm_api_key:
        return None
    return _probe()[1]


def server_llm() -> tuple[str, str, str]:
    """(адрес API, ключ, модель) для тарифа «Ключ TRINITY». Пустой ключ — модель не настроена."""
    s = get_settings()
    if s.llm_api_key:
        return s.llm_base_url, s.llm_api_key, s.llm_model
    local = detect_local_model()
    if local:
        return local[1], LOCAL_KEY, local[2]
    if s.allow_private_llm_urls:
        return "", "", ""  # на своём компьютере без модели — не показываем чужое имя модели по умолчанию
    return s.llm_base_url, "", s.llm_model


def server_llm_is_local() -> bool:
    """Тариф «Ключ TRINITY» работает на модели этого компьютера (без лимита запусков)."""
    return not get_settings().llm_api_key and detect_local_model() is not None
