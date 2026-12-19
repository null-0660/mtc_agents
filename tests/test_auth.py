from tests.conftest import register

API = "/api/v1"


def test_health(client):
    r = client.get(f"{API}/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_register_me_logout_login(client):
    user = register(client)
    assert user["email"] == "user@example.com"
    assert user["plan"] == "free"
    assert set(user) == {"id", "name", "email", "plan", "createdAt"}

    cookie = client.cookies.get("trinity_session")
    assert cookie
    me = client.get(f"{API}/auth/me")
    assert me.status_code == 200 and me.json()["id"] == user["id"]

    r = client.post(f"{API}/auth/logout")
    assert r.status_code == 204
    assert "trinity_session" not in client.cookies
    assert client.get(f"{API}/auth/me").status_code == 401

    bad = client.post(f"{API}/auth/login", json={"email": "user@example.com", "password": "wrong-pass"})
    assert bad.status_code == 401
    assert bad.json()["detail"] == "Неверная почта или пароль"

    ok = client.post(f"{API}/auth/login", json={"email": "USER@example.com", "password": "password123"})
    assert ok.status_code == 200
    assert client.get(f"{API}/auth/me").status_code == 200


def test_cookie_flags(client):
    r = client.post(f"{API}/auth/register", json={"name": "Иван", "email": "i@example.com", "password": "password123"})
    header = r.headers["set-cookie"].lower()
    assert "httponly" in header and "samesite=lax" in header


def test_register_validation_and_duplicates(client):
    r = client.post(f"{API}/auth/register", json={"name": "Иван", "email": "i@example.com", "password": "short"})
    assert r.status_code == 422
    assert r.json()["detail"] == "Пароль должен быть не короче 8 символов"
    register(client, email="i@example.com")
    r = client.post(f"{API}/auth/register", json={"name": "Иван", "email": "i@example.com", "password": "password123"})
    assert r.status_code == 409


def test_protected_endpoints_require_auth(client):
    for path in ("/tasks", "/settings", "/agents", "/metrics", "/knowledge", "/tasks/stream"):
        r = client.get(f"{API}{path}")
        assert r.status_code == 401, path
        assert r.json()["detail"] == "Требуется вход в систему"


def test_control_tasks_imported_on_register(client, team_issues):
    register(client)
    tasks = client.get(f"{API}/tasks").json()
    assert sorted(t["id"] for t in tasks) == ["TRI-001", "TRI-002"]
    first = next(t for t in tasks if t["id"] == "TRI-001")
    assert first["status"] == "new"
    assert first["source"]["number"] == 1
    assert first["dataset"] == "users"
    assert first["humanEstimateMin"] == 18  # замер команды для Issue #1


def test_register_works_without_github(settings):
    """GitHub недоступен (адрес API в тестах не отвечает) — регистрация проходит без контрольных задач."""
    from fastapi.testclient import TestClient

    from app.main import create_app

    with TestClient(create_app()) as c:
        register(c)
        assert c.get(f"{API}/tasks").json() == []


def test_invalid_json_message(client):
    r = client.post(f"{API}/auth/login", content=b"{bad", headers={"Content-Type": "application/json"})
    assert r.status_code == 422
    assert r.json()["detail"] == "Некорректный JSON в теле запроса"
