from sqlalchemy import create_engine, text

from app.services import github
from tests.conftest import register

API = "/api/v1"
SECRET = "sk-very-secret-user-key-123"
GH_TOKEN = "ghp_secretGithubToken000111"


def _raw_db(settings) -> str:
    engine = create_engine(settings.db_url)
    with engine.connect() as conn:
        rows = conn.execute(text("SELECT * FROM users")).fetchall()
    engine.dispose()
    return repr(rows)


def test_default_settings(client):
    register(client)
    s = client.get(f"{API}/settings").json()
    assert s["llm"] == {"mode": "server", "baseUrl": None, "model": "test-model", "hasKey": True,
                        "localModels": False, "serverLocal": None, "localProblem": None}
    assert s["github"] == {"connected": False, "login": None, "repo": None, "branch": None}
    assert s["plan"] == {"name": "free", "runsUsedToday": 0, "runsLimit": 5}


def test_own_llm_key_is_encrypted(client, settings):
    register(client)
    r = client.put(f"{API}/settings/llm", json={"mode": "own", "baseUrl": "https://llm.example.com/v1",
                                                 "model": "my-model", "apiKey": SECRET})
    assert r.status_code == 200
    assert SECRET not in r.text
    body = r.json()
    assert body["llm"] == {"mode": "own", "baseUrl": "https://llm.example.com/v1", "model": "my-model", "hasKey": True,
                           "localModels": False, "serverLocal": None, "localProblem": None}
    assert body["plan"] == {"name": "own_key", "runsUsedToday": 0, "runsLimit": None}
    assert client.get(f"{API}/auth/me").json()["plan"] == "own_key"
    assert SECRET not in client.get(f"{API}/settings").text
    assert SECRET not in _raw_db(settings)

    # Ключ хранится и расшифровывается
    from app.db import session_scope
    from app.models import User
    from app.security import decrypt

    with session_scope() as db:
        user = db.query(User).one()
        assert user.llm_key_enc and decrypt(user.llm_key_enc) == SECRET

    # Обратно на ключ сервера
    r = client.put(f"{API}/settings/llm", json={"mode": "server"})
    assert r.json()["plan"]["name"] == "free"


def test_own_llm_requires_key(client):
    register(client)
    r = client.put(f"{API}/settings/llm", json={"mode": "own", "model": "m"})
    assert r.status_code == 422
    assert r.json()["detail"] == "Укажите ключ API"


def test_github_token_verified_and_encrypted(client, settings, monkeypatch):
    register(client)
    monkeypatch.setattr(github, "get_user", lambda token: "octocat" if token == GH_TOKEN else (_ for _ in ()).throw(
        github.GitHubError("GitHub отклонил токен: проверьте, что он действителен", 400)))
    monkeypatch.setattr(github, "get_repo", lambda token, repo: {"full_name": repo})

    bad = client.put(f"{API}/settings/github", json={"token": "wrong"})
    assert bad.status_code == 400

    r = client.put(f"{API}/settings/github", json={"token": GH_TOKEN, "repo": "octocat/data"})
    assert r.status_code == 200
    assert r.json()["github"] == {"connected": True, "login": "octocat", "repo": "octocat/data", "branch": None}
    assert GH_TOKEN not in r.text
    assert GH_TOKEN not in _raw_db(settings)

    # Смена репозитория без токена: доступ проверяется сохранённым токеном
    seen = []
    monkeypatch.setattr(github, "get_repo", lambda token, repo: seen.append((token, repo)) or {"full_name": repo})
    r = client.put(f"{API}/settings/github", json={"repo": "octocat/other", "branch": "dev"})
    assert r.status_code == 200
    assert r.json()["github"] == {"connected": True, "login": "octocat", "repo": "octocat/other", "branch": "dev"}
    assert client.put(f"{API}/settings/github", json={"repo": "octocat/other", "branch": "bad name;"}).status_code == 422
    assert seen == [(GH_TOKEN, "octocat/other")]

    r = client.delete(f"{API}/settings/github")
    assert r.json()["github"] == {"connected": False, "login": None, "repo": None, "branch": None}


def test_github_repo_without_token_requires_connection(client):
    register(client)
    r = client.put(f"{API}/settings/github", json={"repo": "octocat/data"})
    assert r.status_code == 400
    assert r.json()["detail"] == "Укажите токен GitHub: аккаунт ещё не подключён"


def test_llm_test_without_key(client, settings):
    register(client)
    settings.llm_api_key = ""
    r = client.post(f"{API}/settings/llm/test")
    assert r.status_code == 200
    assert r.json()["ok"] is False


def test_own_llm_rejects_internal_addresses(client):
    register(client)
    for url in ("http://127.0.0.1:11434/v1", "http://169.254.169.254/latest", "http://10.0.0.5/v1", "ftp://llm.example.com"):
        r = client.put(f"{API}/settings/llm", json={"mode": "own", "baseUrl": url, "model": "m", "apiKey": "k"})
        assert r.status_code == 422, url
