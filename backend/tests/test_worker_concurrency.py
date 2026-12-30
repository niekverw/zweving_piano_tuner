"""Many simultaneous uploads: no database connection held during analysis, bounded concurrency, no pool exhaustion."""
import asyncio
import threading
import time
from unittest import mock

import httpx

from app import worker
from app.database import engine as db_engine
from app.main import app
from app.models import Recording
from .conftest import make_wav, sign_in
from .test_api import fake_analysis

N = int(__import__("os").environ.get("N_UPLOADS", "30"))


def test_many_simultaneous_uploads():
    lock = threading.Lock()
    state = {"running": 0, "max": 0, "checked_out_during": []}

    def slow(path, midi, **kw):
        with lock:
            state["running"] += 1
            state["max"] = max(state["max"], state["running"])
            state["checked_out_during"].append(db_engine.pool.checkedout())
        time.sleep(0.03)
        with lock:
            state["running"] -= 1
        return fake_analysis()

    async def main():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            sign_in(c)
            r = await c.post("/api/sessions/", json={"name": "many"})
            sid = r.json()["id"]
            wav = make_wav(0.3)
            # uploads arrive back to back while the (slow) analyses of the earlier ones are still queued/running:
            # all of them are pending at once.  Previously each held a pooled connection for its whole duration.
            res = []
            for i in range(N):
                res.append(await c.post(f"/api/{sid}/recordings/upload/{21 + i}", files={"file": ("a.wav", wav, "audio/wav")}))
            assert all(x.status_code == 200 for x in res)
            for _ in range(2000):          # wait for the queued analyses (the ASGI transport runs them after each response)
                await asyncio.sleep(0.01)
                lst = (await c.get(f"/api/{sid}/recordings")).json()
                if all(r["status"] != "analyzing" for r in lst):
                    break
            return sid

    with mock.patch.object(worker.engine, "analyze_note", side_effect=slow):
        sid = asyncio.run(main())
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        statuses = [r.status for r in db.query(Recording).filter(Recording.session_id == sid)]
    finally:
        db.close()
    assert len(statuses) == N and set(statuses) == {"done"}
    # no connection is open while the engine runs (the old code held one per analysis).  The ASGI transport runs each
    # analysis before the next upload is sent, so nothing else can hold one; the limit on analyses at once: below.
    assert max(state["checked_out_during"]) == 0
    assert db_engine.pool.checkedout() == 0


def test_analyses_at_once_are_bounded():
    lock = threading.Lock()
    state = {"running": 0, "max": 0}

    def slow(*_):
        with lock:
            state["running"] += 1
            state["max"] = max(state["max"], state["running"])
        time.sleep(0.05)
        with lock:
            state["running"] -= 1

    async def main():
        await asyncio.gather(*(worker.analyze_recording_queued(i, "x.wav", 60, "local") for i in range(4 * worker.ANALYSIS_CONCURRENCY)))

    with mock.patch.object(worker, "analyze_recording", side_effect=slow):
        asyncio.run(main())
    assert state["max"] == worker.ANALYSIS_CONCURRENCY


def test_one_clients_backlog_does_not_hold_up_another():
    order = []

    def slow(client_note, *_):
        time.sleep(0.02)
        order.append(client_note)

    async def main():
        jobs = [worker.analyze_recording_queued("a", "x.wav", 60, "a") for _ in range(20)]
        await asyncio.gather(*jobs, worker.analyze_recording_queued("b", "x.wav", 60, "b"))

    with mock.patch.object(worker, "analyze_recording", side_effect=slow):
        asyncio.run(main())
    assert len(order) == 21 and order.index("b") <= 2 * worker.ANALYSIS_CONCURRENCY
    assert worker._turns == {}
