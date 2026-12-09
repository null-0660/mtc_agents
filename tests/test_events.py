import asyncio

from app.services.events import EventBus


def test_bus_publish_from_thread():
    bus = EventBus()

    async def main():
        q = bus.subscribe("u1")
        other = bus.subscribe("u2")
        await asyncio.to_thread(bus.publish, "u1", {"type": "task.status", "taskId": "TRI-001", "status": "review"})
        event = await asyncio.wait_for(q.get(), 1)
        assert event["status"] == "review"
        assert other.empty()
        bus.unsubscribe("u1", q)
        assert bus.subscribers("u1") == 0

    asyncio.run(main())
