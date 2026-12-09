"""Шина событий для SSE: подписки по пользователю, публикация из любого потока."""
import asyncio
import threading
from typing import Any


class EventBus:
    def __init__(self) -> None:
        self._subs: dict[str, set[tuple[asyncio.AbstractEventLoop, asyncio.Queue]]] = {}
        self._lock = threading.Lock()

    def subscribe(self, user_id: str) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue(maxsize=1000)
        with self._lock:
            self._subs.setdefault(user_id, set()).add((asyncio.get_running_loop(), q))
        return q

    def unsubscribe(self, user_id: str, q: asyncio.Queue) -> None:
        with self._lock:
            subs = self._subs.get(user_id, set())
            for item in [s for s in subs if s[1] is q]:
                subs.discard(item)
            if not subs:
                self._subs.pop(user_id, None)

    def publish(self, user_id: str, event: dict[str, Any]) -> None:
        with self._lock:
            subs = list(self._subs.get(user_id, ()))
        for loop, q in subs:
            try:
                loop.call_soon_threadsafe(_put, q, event)
            except RuntimeError:  # цикл событий уже закрыт
                self.unsubscribe(user_id, q)

    def subscribers(self, user_id: str) -> int:
        with self._lock:
            return len(self._subs.get(user_id, ()))


def _put(q: asyncio.Queue, event: dict[str, Any]) -> None:
    if q.full():  # медленный клиент: старые события выбрасываем, задачу он перечитает при переподключении
        q.get_nowait()
    q.put_nowait(event)


bus = EventBus()
