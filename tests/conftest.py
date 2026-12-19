import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

FAKE_AGENTS = Path(__file__).parent / "fake_agents"


@pytest.fixture()
def settings(tmp_path, monkeypatch):
    from app.config import get_settings

    for key, value in {
        "DATA_DIR": str(tmp_path / "data"),
        "DATABASE_URL": "",
        "SECRET_KEY": "test-secret-key-for-jwt-and-fernet-0123456789",
        "FERNET_KEY": "",
        "AGENTS_SRC": str(FAKE_AGENTS),
        "LLM_API_KEY": "server-llm-key",
        "LLM_BASE_URL": "",
        "LLM_MODEL": "test-model",
        "GITHUB_TOKEN": "",
        # Сеть в тестах не используется: GitHub недоступен
        "GITHUB_API_URL": "http://127.0.0.1:9",
        "GITHUB_RAW_URL": "http://127.0.0.1:9",
        "GITHUB_GIT_URL": "http://127.0.0.1:9",
        "FREE_RUNS_PER_DAY": "5",
        "RUN_TIMEOUT_MIN": "2",
        # Большинство тестов работает на контрольных задачах сразу после регистрации
        "CONTROL_TASKS": "true",
    }.items():
        monkeypatch.setenv(key, value)
    get_settings.cache_clear()

    # DNS в тестах не нужен: вымышленные хосты считаем публичными, IP-адреса проверяются как есть.
    import socket

    from app.services import net

    real = socket.getaddrinfo

    def fake_getaddrinfo(host, port, *args, **kwargs):
        if host.endswith("example.com"):
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", port))]
        return real(host, port, *args, **kwargs)

    monkeypatch.setattr(net.socket, "getaddrinfo", fake_getaddrinfo)
    yield get_settings()
    get_settings.cache_clear()


@pytest.fixture()
def team_issues(monkeypatch):
    issues = [
        {"number": 1, "title": "Проверка пропусков и дубликатов в таблице users", "labels": ["quality"],
         "url": "https://github.com/x/y/issues/1", "state": "open", "label": "quality",
         "body": "pytest tests/test_a.py"},
        {"number": 11, "title": "ML-01 — Обучить базовую CTR-модель", "labels": ["ml"],
         "url": "https://github.com/x/y/issues/11", "state": "open", "label": "ml", "body": "Описание"},
    ]
    from app.services import github

    monkeypatch.setattr(github, "team_issues", lambda: issues)
    return issues


@pytest.fixture()
def client(settings, team_issues):
    from app.main import create_app

    with TestClient(create_app()) as c:
        yield c


def register(client, email="user@example.com", name="Анна Петрова", password="password123"):
    r = client.post("/api/v1/auth/register", json={"name": name, "email": email, "password": password})
    assert r.status_code == 201, r.text
    return r.json()


def wait_status(client, task_id, status="review", timeout=60):
    deadline = time.time() + timeout
    while time.time() < deadline:
        task = client.get(f"/api/v1/tasks/{task_id}").json()
        if task["status"] == status:
            return task
        time.sleep(0.3)
    raise AssertionError(f"Задача {task_id} не перешла в статус {status}: {task['status']}")
