"""Work that waits in the background must not hold database connections: re-measuring a whole piano used to run out of them."""
import threading
from unittest import mock

from app.database import engine
from app.models import Recording


def test_a_request_gives_its_connection_back_before_its_background_job_ends(client, session_id, db, tmp_path):
    db.add(Recording(session_id=session_id, midi_note=60, wav_path=str(tmp_path / "x.wav"), status="done"))
    db.commit()
    db.close()
    started, held = threading.Event(), []

    async def job(*_, **__):
        held.append(engine.pool.checkedout())
        started.set()

    (tmp_path / "x.wav").write_bytes(b"x")
    with mock.patch("app.routers.recordings.analyze_recording_queued", job):
        assert client.post(f"/api/{session_id}/recordings/60/analyze").status_code == 200
    with mock.patch("app.routers.analysis.run_tuning_optimization_queued", job):
        assert client.post(f"/api/{session_id}/analysis/tuning-run", json={"algorithm": "cri"}).status_code == 200
    assert held == [0, 0]
