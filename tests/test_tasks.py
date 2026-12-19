from tests.conftest import register

API = "/api/v1"


def _create(client, **kw):
    body = {"title": "Проверь качество таблицы кликов", "requestedAgent": None, **kw}
    r = client.post(f"{API}/tasks", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def test_create_and_get(client):
    register(client)
    task = _create(client, description="Пропуски и дубли", requestedAgent="analyst", attachment="clicks.csv")
    assert task["id"] == "TRI-003"  # после двух контрольных задач
    assert task["status"] == "new"
    assert task["requestedAgent"] == "analyst"
    assert task["agent"] is None
    assert task["description"] == "Пропуски и дубли\nВложение: clicks.csv"
    assert task["dataset"] == "impressions"
    assert task["created"]["by"]["initials"] == "АП"
    assert task["events"][0]["type"] == "created"
    for key in ("plan", "steps", "tests", "comments"):
        assert task[key] == []
    assert task["commit"] is None and task["report"] is None

    assert client.get(f"{API}/tasks/TRI-003").json()["title"] == task["title"]
    assert client.get(f"{API}/tasks/TRI-999").status_code == 404


def test_tasks_are_private(client):
    register(client)
    task = _create(client)
    client.post(f"{API}/auth/logout")
    register(client, email="other@example.com")
    assert client.get(f"{API}/tasks/{task['id']}").status_code == 404
    ids = [t["id"] for t in client.get(f"{API}/tasks").json()]
    assert ids == ["TRI-002", "TRI-001"]  # у второго пользователя — только свои контрольные задачи


def test_comment_accept_rework_flow(client):
    register(client)
    task = _create(client)
    r = client.post(f"{API}/tasks/{task['id']}/comments", json={"text": "Смотреть только за ноябрь"})
    assert r.json()["comments"][-1]["kind"] == "comment"

    # Принять можно только задачу на проверке
    assert client.post(f"{API}/tasks/{task['id']}/accept", json={}).status_code == 409
    assert client.post(f"{API}/tasks/{task['id']}/rework", json={"comment": "x"}).status_code == 409


def test_create_validation(client):
    register(client)
    r = client.post(f"{API}/tasks", json={"title": "", "requestedAgent": None})
    assert r.status_code == 422
    r = client.post(f"{API}/tasks", json={"title": "x", "requestedAgent": "designer"})
    assert r.status_code == 422


def test_agents_and_metrics_shape(client):
    register(client)
    agents = client.get(f"{API}/agents").json()
    assert [a["id"] for a in agents] == ["orchestrator", "analyst", "data_engineer", "ml_engineer"]
    assert {"state", "currentTaskId", "tasksTotal", "tasksAccepted", "successRate", "avgDurationMin",
            "name", "role", "description", "skills", "colorVar"} <= set(agents[0])
    m = client.get(f"{API}/metrics").json()
    assert m["total"] == 2 and m["successTarget"] == 0.8
    assert set(m["perAgent"]) == {"analyst", "data_engineer", "ml_engineer"}
    assert m["perAgent"]["ml_engineer"]["total"] == 1
    assert len(m["daily"]) == 7 and m["daily"][-1] == {"label": "Сегодня", "value": 2}


def test_import_duplicate(client, monkeypatch):
    from app.services import github

    register(client)
    monkeypatch.setattr(github, "get_issue", lambda repo, number, token=None: {
        "number": number, "title": "DE-1 Подключить витрину покупок", "labels": ["de"], "label": "de",
        "url": f"https://github.com/{repo}/issues/{number}", "state": "open", "body": "Описание"})
    r = client.post(f"{API}/tasks/import", json={"repo": "acme/data", "number": 7})
    assert r.status_code == 201
    task = r.json()
    assert task["source"] == {"repo": "acme/data", "number": 7, "url": "https://github.com/acme/data/issues/7"}
    assert task["humanEstimateMin"] == 30
    assert client.post(f"{API}/tasks/import", json={"repo": "acme/data", "number": 7}).status_code == 409


def test_control_tasks_load_later_if_github_was_down(client, monkeypatch, team_issues):
    from app.services import github

    monkeypatch.setattr(github, "team_issues", lambda: [])
    register(client, email="late@example.com")
    assert client.get("/api/v1/tasks").json() == []
    monkeypatch.setattr(github, "team_issues", lambda: team_issues)
    titles = [t["title"] for t in client.get("/api/v1/tasks").json()]
    assert len(titles) == len(team_issues)
    assert len(client.get("/api/v1/tasks").json()) == len(team_issues)  # повторно не импортируются


def test_local_install_starts_with_empty_board(client, monkeypatch):
    """На своём компьютере (CONTROL_TASKS=false) контрольные задачи не создаются, нетронутые — убираются."""
    from app.config import get_settings

    register(client, email="before@example.com")  # зарегистрирован, пока контрольные задачи были включены
    tasks = client.get("/api/v1/tasks").json()
    assert len(tasks) == 2
    worked = tasks[0]["id"]
    client.post(f"/api/v1/tasks/{worked}/comments", json={"text": "Проверь ещё колонку device"})

    monkeypatch.setattr(get_settings(), "control_tasks", False)
    left = client.get("/api/v1/tasks").json()
    assert [t["id"] for t in left] == [worked]  # обсуждавшаяся задача остаётся

    client.post("/api/v1/auth/logout")
    register(client, email="fresh@example.com")
    assert client.get("/api/v1/tasks").json() == []
    created = client.post("/api/v1/tasks", json={"title": "Проверь качество таблицы кликов"}).json()
    assert created["id"] == "TRI-001"


def test_control_tasks_by_button(client, monkeypatch, team_issues):
    """По умолчанию доска пустая; кнопка «Контрольные задачи» загружает их один раз."""
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "control_tasks", False)
    register(client, email="button@example.com")
    assert client.get("/api/v1/tasks").json() == []
    added = client.post("/api/v1/tasks/control").json()
    assert [t["source"]["number"] for t in added] == [1, 11]
    assert [t["humanEstimateMin"] for t in added] == [18, 40]
    assert client.post("/api/v1/tasks/control").json() == []  # повторно не добавляются
    assert len(client.get("/api/v1/tasks").json()) == 2  # загруженные кнопкой не удаляются
