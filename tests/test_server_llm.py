"""«Ключ TRINITY» на модели этого компьютера: LM Studio / Ollama находятся сами, если ключ сервера не задан."""
import httpx
import pytest

from app.services import server_llm as sl


class _Resp:
    def __init__(self, ids):
        self.status_code = 200
        self._ids = ids

    def json(self):
        return {"data": [{"id": i} for i in self._ids]}


@pytest.fixture
def local_mode(monkeypatch):
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), "allow_private_llm_urls", True)
    monkeypatch.setattr(get_settings(), "llm_api_key", "")
    monkeypatch.setattr(sl, "_cache", (0.0, None))


def test_finds_lm_studio_and_skips_embeddings(local_mode, monkeypatch):
    def fake_get(url, timeout):
        if "1234" in url:
            return _Resp(["text-embedding-nomic", "qwen/qwen3-8b"])
        raise httpx.ConnectError("нет")
    monkeypatch.setattr(sl.httpx, "get", fake_get)
    assert sl.server_llm() == ("http://127.0.0.1:1234/v1", sl.LOCAL_KEY, "qwen/qwen3-8b")
    assert sl.server_llm_is_local()


def test_falls_back_to_ollama(local_mode, monkeypatch):
    def fake_get(url, timeout):
        if "11434" in url:
            return _Resp(["llama3.1:8b"])
        raise httpx.ConnectError("нет")
    monkeypatch.setattr(sl.httpx, "get", fake_get)
    assert sl.detect_local_model() == ("Ollama", "http://127.0.0.1:11434/v1", "llama3.1:8b")


def test_nothing_running(local_mode, monkeypatch):
    def fake_get(url, timeout):
        raise httpx.ConnectError("нет")
    monkeypatch.setattr(sl.httpx, "get", fake_get)
    assert sl.server_llm()[1] == ""
    assert not sl.server_llm_is_local()


def test_hosting_never_probes(monkeypatch):
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), "allow_private_llm_urls", False)
    monkeypatch.setattr(sl, "_cache", (0.0, None))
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
