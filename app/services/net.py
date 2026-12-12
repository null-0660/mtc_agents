"""Проверка адресов, которые вводит пользователь (свой LLM API): сервер не должен ходить во внутреннюю сеть."""
import ipaddress
import socket
from urllib.parse import urlparse

from app.config import get_settings


class UnsafeUrl(ValueError):
    pass


def check_public_url(raw: str) -> str:
    """Возвращает адрес, если он http(s) и указывает на публичный хост. Иначе — UnsafeUrl с причиной."""
    url = urlparse(raw)
    if url.scheme not in ("http", "https") or not url.hostname:
        raise UnsafeUrl("Адрес API должен начинаться с http:// или https://")
    if get_settings().allow_private_llm_urls:
        return raw
    try:
        infos = socket.getaddrinfo(url.hostname, url.port or (443 if url.scheme == "https" else 80))
    except socket.gaierror:
        raise UnsafeUrl("Не удалось найти хост API") from None
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global:
            raise UnsafeUrl(
                "Адрес API указывает во внутреннюю сеть, а сервер TRINITY в интернете не видит ваш компьютер. "
                "Для модели на своём компьютере (Ollama, LM Studio) запустите TRINITY локально "
                "(scripts/start-local.ps1) или откройте к ней доступ через туннель с адресом https://…"
            )
    return raw
