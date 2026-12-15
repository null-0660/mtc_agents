"""Локальные проверки без сетевых запросов и расходов на модель."""
import json
import runpy
import shutil
import subprocess
import sys
from pathlib import Path
from unittest.mock import Mock, patch

import agent
import llm
import tools


def test_suites(tmp_path, monkeypatch):
    monkeypatch.setattr(tools, "_ws", dict(tools.workspace()))
    (tmp_path / "tests").mkdir()
    (tmp_path / "tests/test_a.py").touch()
    for suite, expected in [(None, True), ([], False), (["tests/test_a.py"], True),
                            (["tests/test_a.py", "tests/test_b.py"], False)]:
        tools.set_workspace(tmp_path, tests=suite)
        assert tools.has_tests() == expected


def test_failed_rerun():
    state = dict(plan=True, tests_passed=True, test_fails=0, thought=None)
    with patch.object(tools, "run_tests", side_effect=TimeoutError()):
        agent._execute({"name": "run_tests", "arguments": "{}"}, state, Mock(), "analyst")
    assert not state["tests_passed"]


def test_empty_report():
    state = dict(plan=True, tests_passed=True, test_fails=0, thought=None)
    agent._execute({"name": "finish", "arguments": '{"report":" "}'}, state, Mock(), "analyst")
    assert not state.get("report")


def test_rpm(monkeypatch):
    monkeypatch.setenv("LLM_RPM", "12")
    monkeypatch.setattr(llm, "_last_call", 100.0)
    with patch.object(llm.time, "monotonic", return_value=101), patch.object(llm.time, "sleep") as pause:
        llm._pace()
    pause.assert_called_once_with(4)


def test_rate_retry():
    response = Mock(history=[], next_request=None, request=Mock(headers={}), status_code=429, headers={"retry-after": "70"})
    error = llm.RateLimitError("slow down", response=response, body=None)
    with patch.object(llm, "_get_client") as client, patch.object(llm, "_pace"), patch.object(llm.time, "sleep") as pause:
        client.return_value.chat.completions.create.side_effect = [error, "ok"]
        assert llm._request({}) == "ok"
        pause.assert_called_once_with(70)


def test_code_env(monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "example")
    monkeypatch.setenv("GITHUB_TOKEN", "example")
    assert not {"LLM_API_KEY", "GITHUB_TOKEN"}.intersection(tools._env())


def test_quoted_command(tmp_path, monkeypatch):
    monkeypatch.setattr(tools, "_ws", dict(tools.workspace()))
    tools.set_workspace(tmp_path)
    assert tools.run_code("""python -c "print('hello world')" """).strip() == "hello world"
    assert "Ошибка Python" in tools.run_code("python missing_script.py")


def test_batch(tmp_path, monkeypatch):
    path = shutil.copy(Path(__file__).with_name("run_all.py"), tmp_path)
    monkeypatch.setattr(sys, "argv", [path, "1", "2", "3", "4"])
    ok = "Итог: {'task_id':'GH-1','success': True,'status':'review'}"
    outputs = [subprocess.CompletedProcess([], 0, ok, "warning"),
               subprocess.TimeoutExpired([], 1800, output=b"partial"),
               subprocess.CompletedProcess([], 1, ok, ""),
               subprocess.CompletedProcess([], 0, ok, "")]
    with patch("subprocess.run", side_effect=outputs):
        runpy.run_path(path)
    rows = json.loads((tmp_path / "results/summary.json").read_text(encoding="utf-8"))
    assert [r["solved"] for r in rows] == [True, False, False, False]
    monkeypatch.setattr(sys, "argv", [path, "--retry-errors"])
    outputs = [subprocess.CompletedProcess([], 0, ok.replace("GH-1", f"GH-{i}"), "") for i in (2, 3, 4)]
    with patch("subprocess.run", side_effect=outputs) as calls:
        runpy.run_path(path)
    assert calls.call_count == 3
    assert all(r["solved"] for r in json.loads((tmp_path / "results/summary.json").read_text(encoding="utf-8")))
    saved = next((tmp_path / "results/history").glob("*/summary.json"))
    assert json.loads(saved.read_text(encoding="utf-8")) == rows
