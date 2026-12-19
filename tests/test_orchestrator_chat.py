"""Orchestrator в чате: вопрос — ответ без задачи, задача — к агенту; удаление чата."""
import httpx
import pytest

from app.services import orchestrator_chat as oc
from tests.conftest import register


@pytest.mark.parametrize("text", [
    "Проверь качество таблицы кликов", "Подключи витрину покупок", "Улучши модель предсказания кликов",
    "Найди дубли в users.csv", "Посчитай CTR по регионам за неделю и сравни с прошлой",
])
def test_tasks(text):
    assert oc.classify(text) == "task"


@pytest.mark.parametrize("text", ["кто ты", "Кто ты?", "привет", "что умеешь?", "спасибо", "а дальше?", "ок"])
def test_chat(text):
    assert oc.classify(text) == "chat"


def test_clean_answer_drops_thinking():
    assert oc.clean_answer("<think>\nхм</think>\n\nЯ Orchestrator.") == "Я Orchestrator."


def _no_network(*_a, **_k):
    raise httpx.ConnectError("в тестах сети нет")


def test_ask_answers_without_creating_task(client, monkeypatch):
    monkeypatch.setattr(oc.httpx, "post", _no_network)  # модель недоступна — короткая справка
    register(client)
    r = client.post("/api/v1/chat", json={"text": "кто ты"})
    assert r.status_code == 200
    body = r.json()
    assert body["kind"] == "chat" and "Orchestrator" in body["reply"]
    assert client.post("/api/v1/chat", json={"text": "Проверь качество таблицы кликов"}).json() == {"kind": "task"}
    forced = client.post("/api/v1/chat", json={"text": "Как проверить качество таблицы кликов", "forceChat": True}).json()
    assert forced["kind"] == "chat"
    assert client.get("/api/v1/tasks").json() == [] or all(t["title"] != "кто ты" for t in client.get("/api/v1/tasks").json())


def test_model_answer_is_used(client, monkeypatch):
    class Resp:
        def raise_for_status(self):
            pass

        def json(self):
            return {"choices": [{"message": {"content": "<think>…</think>Я Orchestrator, помогаю с данными."}}]}

    monkeypatch.setattr(oc.httpx, "post", lambda *a, **k: Resp())
    register(client)
    assert client.post("/api/v1/chat", json={"text": "кто ты"}).json()["reply"] == "Я Orchestrator, помогаю с данными."


def test_delete_task(client):
    register(client)
    code = client.post("/api/v1/tasks", json={"title": "Проверь качество таблицы кликов"}).json()["id"]
    assert client.delete(f"/api/v1/tasks/{code}").status_code == 204
    assert client.get(f"/api/v1/tasks/{code}").status_code == 404


def test_question_in_task_chat_gets_orchestrator_reply(client, monkeypatch):
    import time

    monkeypatch.setattr(oc.httpx, "post", _no_network)
    register(client)
    code = client.post("/api/v1/tasks", json={"title": "Проверь качество таблицы кликов"}).json()["id"]
    client.post(f"/api/v1/tasks/{code}/comments", json={"text": "кто ты"})
    for _ in range(50):
        comments = client.get(f"/api/v1/tasks/{code}").json()["comments"]
        if len(comments) == 2:
            break
        time.sleep(0.1)
    assert comments[1]["created"]["by"]["id"] == "orchestrator"
    # Уточнение по задаче — просто комментарий, без ответа Orchestrator
    client.post(f"/api/v1/tasks/{code}/comments", json={"text": "Добавь проверку дублей по user_id"})
    time.sleep(0.5)
    assert len(client.get(f"/api/v1/tasks/{code}").json()["comments"]) == 3


def test_reason_from_agent_log():
    from app.services.runner import _reason_from_log

    tail = "Traceback ...\nRuntimeError: x\nОшибка: Модель вернула пустой ответ. Проверьте, что она загружена"
    assert _reason_from_log(tail) == "Модель вернула пустой ответ. Проверьте, что она загружена"
    assert _reason_from_log("Не удалось определить тип задачи: это не похоже на задачу").startswith("Не удалось")
    assert _reason_from_log("просто вывод") is None
