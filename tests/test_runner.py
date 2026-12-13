import json

from tests.conftest import register, wait_status

API = "/api/v1"


def _new(client, title="Проверь качество таблицы кликов"):
    r = client.post(f"{API}/tasks", json={"title": title, "requestedAgent": "analyst"})
    assert r.status_code == 201
    return r.json()["id"]


def test_run_with_fake_agent(client):
    register(client)
    task_id = _new(client)
    r = client.post(f"{API}/tasks/{task_id}/run")
    assert r.status_code == 200
    assert r.json()["status"] == "in_progress"
    assert client.post(f"{API}/tasks/{task_id}/run").status_code == 409  # уже в работе

    task = wait_status(client, task_id)
    kinds = [s["kind"] for s in task["steps"]]
    assert kinds == ["route", "read_task", "read_kb", "plan", "code", "test", "report", "commit", "ready"]
    assert all(s["state"] == "done" for s in task["steps"])
    assert all(s["startedAt"].endswith("Z") for s in task["steps"])
    assert task["agent"] == "analyst"
    assert task["plan"] == ["Написать функцию", "Прогнать тесты", "Написать отчёт"]
    assert {t["name"].split("::")[-1]: t["passed"] for t in task["tests"]} == {
        "test_answer": True, "test_env_is_clean": True}

    report = task["report"]
    assert report["summary"] == "Проверка выполнена, критичных проблем не найдено."
    assert "Дубликатов: 0" in report["findings"]
    assert report["metrics"][0] == {"name": "ROC-AUC", "value": 0.74, "baseline": 0.7, "better": "higher"}
    assert {"name": "solution.py", "kind": "py"} in report["artifacts"]
    # Ни код агента, ни процесс агента не видят ключей и токенов
    assert "Окружение кода: []" in report["markdown"]
    assert "Секреты в процессе агента: []" in report["markdown"]

    # GitHub не подключён — код сохранён в архив задачи
    assert task["commit"]["branch"] == f"agent/{task_id}"
    assert task["commit"]["url"] == f"/api/v1/tasks/{task_id}/archive"
    assert task["commit"]["filesChanged"] == 3
    archive = client.get(f"{API}/tasks/{task_id}/archive")
    assert archive.status_code == 200 and archive.content[:2] == b"PK"

    assert task["run"]["model"] == "test-model"
    assert task["run"]["fixAttempts"] == 0 and task["run"]["success"] is True
    assert task["agentDurationMin"] >= 1
    assert any(c["created"]["by"]["id"] == "analyst" for c in task["comments"])
    assert [e["type"] for e in task["events"]] == ["created", "started", "routed", "review"]

    log = client.get(f"{API}/tasks/{task_id}/log").json()
    assert log[0]["kind"] == "route"

    # Решение человека
    r = client.post(f"{API}/tasks/{task_id}/accept", json={"comment": "Отлично"})
    assert r.json()["status"] == "accepted"
    assert client.post(f"{API}/tasks/{task_id}/run").status_code == 409

    m = client.get(f"{API}/metrics").json()
    assert m["accepted"] == 1 and m["successRate"] == 1.0
    assert m["testsPassed"] == 2 and m["testsTotal"] == 2
    agents = {a["id"]: a for a in client.get(f"{API}/agents").json()}
    assert agents["analyst"]["tasksAccepted"] == 1


def test_failed_tests_and_rework_restarts(client):
    register(client)
    task_id = _new(client, "FAIL проверка таблицы")
    client.post(f"{API}/tasks/{task_id}/run")
    task = wait_status(client, task_id)
    assert task["run"]["success"] is False and task["run"]["fixAttempts"] == 1
    assert task["steps"][-1]["state"] == "error"
    assert any(not t["passed"] and t.get("output") for t in task["tests"])

    r = client.post(f"{API}/tasks/{task_id}/rework", json={"comment": "Исправь функцию"})
    assert r.status_code == 200
    assert r.json()["status"] == "in_progress"
    assert r.json()["attempt"] == 2
    task = wait_status(client, task_id)
    assert task["attempt"] == 2
    assert [c["kind"] for c in task["comments"]].count("rework") == 1


def test_agent_crash_goes_to_human(client):
    register(client)
    task_id = _new(client, "CRASH проверка")
    client.post(f"{API}/tasks/{task_id}/run")
    task = wait_status(client, task_id)
    last = task["steps"][-1]
    assert last["kind"] == "ready" and last["state"] == "error"
    assert "падение агента" in last["log"]
    assert last["title"] == "Нужна помощь человека"
    # Причина видна шагом; в чате не дублируется комментарием
    assert not any("Нужна помощь человека" in c["text"] for c in task["comments"])
    assert task["run"]["success"] is False


def test_free_quota(client, settings):
    settings.free_runs_per_day = 1
    register(client)
    first = _new(client)
    assert client.post(f"{API}/tasks/{first}/run").status_code == 200
    wait_status(client, first)
    second = _new(client)
    r = client.post(f"{API}/tasks/{second}/run")
    assert r.status_code == 429
    assert "Лимит бесплатных запусков" in r.json()["detail"]
    assert client.get(f"{API}/settings").json()["plan"]["runsUsedToday"] == 1

    # Свой ключ — без лимита
    client.put(f"{API}/settings/llm", json={"mode": "own", "baseUrl": "https://llm.example.com/v1",
                                            "model": "own-model", "apiKey": "sk-own"})
    assert client.post(f"{API}/tasks/{second}/run").status_code == 200
    task = wait_status(client, second)
    assert task["run"]["model"] == "own-model"


def test_task_payload_for_agent(client, settings):
    register(client)
    task_id = _new(client)
    client.post(f"{API}/tasks/{task_id}/run")
    wait_status(client, task_id)
    users = list((settings.data_dir / "runs").iterdir())
    payload = json.loads((users[0] / f"{task_id}-1" / "state" / "task.json").read_text(encoding="utf-8"))
    assert payload["id"] == task_id and payload["label"] == "quality"
    assert "key" not in json.dumps(payload).lower()
