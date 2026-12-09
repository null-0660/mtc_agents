import importlib.util
import json
import sys

import pytest

from app.services.runtime import OVERLAY


@pytest.fixture()
def tools(tmp_path, monkeypatch):
    monkeypatch.setenv("TRINITY_STATE_DIR", str(tmp_path / "state"))
    monkeypatch.setenv("GITHUB_TOKEN", "ghp_should_be_removed")
    spec = importlib.util.spec_from_file_location("overlay_tools", OVERLAY / "tools.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    ws = tmp_path / "ws"
    (ws / "tests").mkdir(parents=True)
    (ws / "data.csv").write_text("a,b\n1,2\n", encoding="utf-8")
    (tmp_path / "secret.txt").write_text("secret", encoding="utf-8")
    module.set_workspace(ws)
    yield module
    sys.modules.pop("overlay_tools", None)


@pytest.mark.parametrize("path", ["../secret.txt", "..\\secret.txt", "tests/../../secret.txt", "/etc/passwd",
                                  "C:/Windows/win.ini"])
def test_path_traversal_blocked(tools, path):
    with pytest.raises(ValueError, match="Путь вне репозитория"):
        tools.read_file(path)
    with pytest.raises(ValueError):
        tools.write_file(path, "x")


def test_files_inside_workspace(tools):
    assert "data.csv" in tools.list_files()
    tools.write_file("analytics/check.py", "print('ok')")
    assert tools.read_file("analytics/check.py") == "print('ok')"
    assert tools.run_code("python analytics/check.py").strip() == "ok"
    assert tools.run_code("ls -la").startswith("Можно запускать только")


def test_token_removed_and_env_sanitized(tools, monkeypatch):
    import os

    assert "GITHUB_TOKEN" not in os.environ
    monkeypatch.setenv("LLM_API_KEY", "sk-secret")
    monkeypatch.setenv("SECRET_KEY", "server-secret")
    env = tools._env()
    assert "LLM_API_KEY" not in env and "SECRET_KEY" not in env and "GITHUB_TOKEN" not in env


def test_update_task_and_commit_archive(tools, tmp_path):
    tools.update_task("TRI-001", "Взял в работу", "in_progress")
    line = json.loads((tmp_path / "state" / "updates.jsonl").read_text(encoding="utf-8").splitlines()[0])
    assert line["status"] == "in_progress" and line["comment"] == "Взял в работу"

    assert "нечего" in tools.commit("agent/TRI-001", "msg")
    tools.write_file("solution.py", "x = 1\n")
    assert "Недопустимое имя ветки" in tools.commit("main", "msg")
    msg = tools.commit("agent/TRI-001", "TRI-001: задача")
    assert "архив" in msg
    commit = json.loads((tmp_path / "state" / "commit.json").read_text(encoding="utf-8"))
    assert commit["filesChanged"] == 1 and commit["local"] is True


def test_get_task_reads_backend_file(tools, tmp_path):
    (tmp_path / "state" / "task.json").write_text(json.dumps(
        {"id": "TRI-005", "title": "T", "description": "D", "label": "ml", "number": 11}), encoding="utf-8")
    task = tools.get_task("TRI-005")
    assert task["source"] == "github" and task["label"] == "ml" and task["number"] == 11
    with pytest.raises(ValueError):
        tools.get_task("TRI-006")
