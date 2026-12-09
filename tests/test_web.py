"""Раздача собранного фронтенда тем же сервером (WEB_DIR)."""
from fastapi.testclient import TestClient


def test_web_dir_serves_site_and_spa_routes(settings, team_issues, tmp_path, monkeypatch):
    web = tmp_path / "web"
    web.mkdir()
    (web / "index.html").write_text("<app-root></app-root>", encoding="utf-8")
    (web / "main-ABCDEFGH.js").write_text("1", encoding="utf-8")
    (web / "config.json").write_text('{"api":"http"}', encoding="utf-8")
    (tmp_path / "secret.txt").write_text("secret", encoding="utf-8")
    monkeypatch.setattr(settings, "web_dir", str(web))

    from app.main import create_app

    with TestClient(create_app()) as c:
        assert c.get("/").text == "<app-root></app-root>"
        assert c.get("/workspace/board").text == "<app-root></app-root>"
        assert "immutable" in c.get("/main-ABCDEFGH.js").headers["cache-control"]
        assert c.get("/config.json").headers["cache-control"] == "no-cache"
        assert c.get("/api/v1/health").json()["status"] == "ok"
        assert c.get("/api/v1/unknown").status_code == 404
        assert c.get("/missing.js").status_code == 404
        assert c.get("/../secret.txt").status_code == 404
        assert c.head("/").status_code == 200


def test_postgres_url_from_hosting_uses_psycopg(settings, monkeypatch):
    monkeypatch.setattr(settings, "database_url", "postgres://u:p@host:5432/db")
    assert settings.db_url == "postgresql+psycopg://u:p@host:5432/db"
