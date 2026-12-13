"""«Ключ TRINITY» на модели этого компьютера: LM Studio / Ollama находятся сами, если ключ сервера не задан."""
import httpx
import pytest

from app.services import server_llm as sl


class _Resp:
    def __init__(self, data, status=200):
        self.status_code = status
        self._data = data

    def json(self):
        return self._data


def _down(*_a, **_k):
    raise httpx.ConnectError("нет")


@pytest.fixture
def local_mode(monkeypatch):
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), "allow_private_llm_urls", True)
    monkeypatch.setattr(get_settings(), "llm_api_key", "")
    monkeypatch.setattr(sl, "_cache", (0.0, None, None))
    monkeypatch.setattr(sl.httpx, "get", _down)
    monkeypatch.setattr(sl.httpx, "post", _down)


LMS_MODELS = {"data": [
    {"id": "qwen2.5-coder-1.5b-instruct", "type": "llm", "state": "not-loaded"},
    {"id": "qwen/qwen3-8b", "type": "llm", "state": "not-loaded", "capabilities": ["tool_use"]},
    {"id": "text-embedding-nomic-embed-text-v1.5", "type": "embeddings", "state": "not-loaded"},
]}


def test_lm_studio_prefers_tool_use_model(local_mode, monkeypatch):
    monkeypatch.setattr(sl.httpx, "get", lambda url, timeout: _Resp(LMS_MODELS) if "1234/api/v0" in url else _down())
    assert sl.server_llm() == ("http://127.0.0.1:1234/v1", sl.LOCAL_KEY, "qwen/qwen3-8b")
    assert sl.server_llm_is_local()
    assert sl.local_model_problem() is None


def test_lm_studio_without_llm_models(local_mode, monkeypatch):
    only_embed = {"data": [LMS_MODELS["data"][2]]}
    monkeypatch.setattr(sl.httpx, "get", lambda url, timeout: _Resp(only_embed) if "1234/api/v0" in url else _down())
    assert sl.detect_local_model() is None
    assert "нет языковых моделей" in sl.local_model_problem()


def test_ollama_picks_model_with_tools(local_mode, monkeypatch):
    tags = {"models": [{"name": "gemma3:4b"}, {"name": "qwen3:8b"}]}
    monkeypatch.setattr(sl.httpx, "get", lambda url, timeout: _Resp(tags) if "11434/api/tags" in url else _down())
    caps = {"gemma3:4b": ["completion", "vision"], "qwen3:8b": ["completion", "tools", "thinking"]}
    monkeypatch.setattr(sl.httpx, "post", lambda url, json, timeout: _Resp({"capabilities": caps[json["model"]]}))
    assert sl.detect_local_model() == ("Ollama", "http://127.0.0.1:11434/v1", "qwen3:8b")


def test_ollama_without_tools_explains(local_mode, monkeypatch):
    tags = {"models": [{"name": "gemma3:4b"}]}
    monkeypatch.setattr(sl.httpx, "get", lambda url, timeout: _Resp(tags) if "11434/api/tags" in url else _down())
    monkeypatch.setattr(sl.httpx, "post", lambda url, json, timeout: _Resp({"capabilities": ["completion"]}))
    assert sl.detect_local_model() is None
    assert "ollama pull qwen3:8b" in sl.local_model_problem()


def test_ollama_empty(local_mode, monkeypatch):
    monkeypatch.setattr(sl.httpx, "get", lambda url, timeout: _Resp({"models": []}) if "11434/api/tags" in url else _down())
    assert "нет моделей" in sl.local_model_problem()


def test_nothing_running(local_mode):
    assert sl.server_llm() == ("", "", "")  # не показываем gpt-4o-mini по умолчанию
    assert not sl.server_llm_is_local()
    assert "Status: Running" in sl.local_model_problem()


def test_hosting_never_probes(monkeypatch):
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), "allow_private_llm_urls", False)
    monkeypatch.setattr(sl, "_cache", (0.0, None, None))
    monkeypatch.setattr(sl.httpx, "get", lambda *a, **k: pytest.fail("на хостинге локальные адреса не опрашиваются"))
    assert sl.detect_local_model() is None


def test_server_key_wins(local_mode, monkeypatch):
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), "llm_api_key", "sk-server")
    monkeypatch.setattr(sl.httpx, "get", lambda *a, **k: pytest.fail("ключ сервера задан — опрашивать не нужно"))
    assert sl.server_llm()[1] == "sk-server"


def test_rmtree_removes_read_only_git_files(tmp_path):
    """Обновление материалов команды на Windows: файлы .git только для чтения не мешают удалить старую версию."""
    import os
    import stat

    from app.services.github import _rmtree

    pack = tmp_path / "ml" / ".git" / "objects" / "pack" / "pack-1.idx"
    pack.parent.mkdir(parents=True)
    pack.write_bytes(b"x")
    os.chmod(pack, stat.S_IREAD)
    _rmtree(tmp_path / "ml")
    assert not (tmp_path / "ml").exists()
