"""Статусы и комментарии задач записываются в Issue на GitHub (доска команды)."""
import httpx
import pytest

from tests.conftest import register, wait_status

API = "/api/v1"
ISSUE = "/repos/null-0660/mtc_agents/issues/1"


class FakeIssue:
    """Issue #1 командного репозитория: метки, состояние, комментарии, токены запросов."""

    def __init__(self, writable_tokens=("board-token",)):
        self.labels: set[str] = {"quality"}
        self.state = "open"
        self.comments: list[str] = []
        self.label_defs: set[str] = {"quality", "rework"}
        self.statuses: list[str] = []
        self.writable = set(writable_tokens)

    def __call__(self, method, path, token=None, **kwargs):
        body = kwargs.get("json") or {}
        req = httpx.Request(method, "https://api.github.com" + path)
        if method != "GET" and token not in self.writable:
            return httpx.Response(403, json={"message": "Resource not accessible"}, request=req)
        if path == ISSUE and method == "GET":
            return httpx.Response(200, json={"labels": [{"name": n} for n in sorted(self.labels)]}, request=req)
        if path == ISSUE and method == "PATCH":
            self.state = body["state"]
            return httpx.Response(200, json={}, request=req)
        if path == f"{ISSUE}/comments":
            self.comments.append(body["body"])
            return httpx.Response(201, json={}, request=req)
        if path == f"{ISSUE}/labels":
            self.labels |= set(body["labels"])
            self.statuses.append(body["labels"][0])
            return httpx.Response(200, json=[], request=req)
        if path.startswith(f"{ISSUE}/labels/"):
            self.labels.discard(path.rsplit("/", 1)[1])
            return httpx.Response(200, json=[], request=req)
        if path.startswith("/repos/null-0660/mtc_agents/labels"):
            if method == "GET":
                name = path.rsplit("/", 1)[1]
                return httpx.Response(200 if name in self.label_defs else 404, json={}, request=req)
            self.label_defs.add(body["name"])
            return httpx.Response(201, json={}, request=req)
        return httpx.Response(404, json={"message": "Not Found"}, request=req)


@pytest.fixture()
def issue(settings, monkeypatch):
    from app.services import github

    fake = FakeIssue()
    monkeypatch.setattr(github, "request", fake)
    monkeypatch.setattr(settings, "github_board_token", "board-token")
    return fake


def _flush():
    from app.services import board

    board.wait()


def test_statuses_and_comments_go_to_issue(client, issue):
    register(client)
    task = client.get(f"{API}/tasks/TRI-001").json()
    assert task["source"]["number"] == 1

    client.post(f"{API}/tasks/TRI-001/run")
    wait_status(client, "TRI-001")
    _flush()
    assert issue.statuses[:2] == ["in_progress", "review"]
    assert issue.labels == {"quality", "review"}
    assert "review" in issue.label_defs  # метку статуса бэкенд создал сам
    assert any(c.startswith("**Analyst** · TRINITY") for c in issue.comments)

    client.post(f"{API}/tasks/TRI-001/comments", json={"text": "Посмотрю отчёт вечером"})
    _flush()
    assert issue.comments[-1] == "**Анна Петрова** · TRINITY\n\nПосмотрю отчёт вечером"

    # На доработку: метка rework и комментарий, затем агент снова берёт задачу
    client.post(f"{API}/tasks/TRI-001/rework", json={"comment": "Добавьте проверку дублей"})
    _flush()
    assert "rework" in issue.statuses
    assert any("На доработку: Добавьте проверку дублей" in c for c in issue.comments)
    wait_status(client, "TRI-001")

    client.post(f"{API}/tasks/TRI-001/accept", json={"comment": "Отлично"})
    _flush()
    assert issue.state == "closed"
    assert issue.labels == {"quality"}  # у принятой задачи метки статуса нет
    assert issue.comments[-1].endswith("Принято. Отлично")


def test_user_token_without_rights_falls_back_to_server_token(client, issue, settings):
    from app.models import Task
    from app.services import board

    class User:
        gh_token_enc = None

    task = Task(source_repo="null-0660/mtc_agents", source_number=1)
    issue.writable = {"board-token"}
    board._run(board.BoardJob(task.source_repo, 1, ("user-token", "board-token"), "review", "Готово"))
    assert issue.labels == {"quality", "review"} and issue.comments == ["Готово"]
    assert board.board_tokens(User()) == ("board-token",)


def test_no_token_or_issue_means_no_requests(client, monkeypatch):
    from app.services import board, github

    calls = []
    monkeypatch.setattr(github, "request", lambda *a, **k: calls.append(a))
    register(client)
    client.post(f"{API}/tasks", json={"title": "Задача без Issue"})
    client.post(f"{API}/tasks/TRI-001/comments", json={"text": "Комментарий"})
    board.wait()
    assert calls == []
