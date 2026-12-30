"""export_session: read-only copy of a session through the HTTP API (FastAPI TestClient on SQLite)."""
import json
from unittest import mock

from app import worker, storage
from evaluation import calibrate
from evaluation.export_session import export_session, list_sessions
from .conftest import make_wav, take_path, upload
from .test_api import fake_analysis


class GetOnly:
    """Only .get exists: any other HTTP method would raise AttributeError, proving the export is read-only."""
    def __init__(self, client):
        self._c, self.paths = client, []

    def get(self, path):
        self.paths.append(path)
        return self._c.get(path)


def test_export_session_is_read_only_and_calibrate_finds_it(client, session_id, tmp_path):
    with mock.patch.object(worker.engine, "analyze_note", return_value=fake_analysis()):
        upload(client, session_id, 60, make_wav(0.5))
        upload(client, session_id, 72, make_wav(0.6))
    client.post(f"/api/{session_id}/analysis/tuning-run", json={"algorithm": "railsback_best"})
    g = GetOnly(client)
    assert [s["id"] for s in list_sessions(g)] == [session_id]
    folder = export_session(g, session_id, tmp_path / "sessions")
    assert folder.name == f"{session_id}_test-piano"
    meta = json.loads((folder / "session.json").read_text())
    assert meta["session"]["name"] == "Test piano" and [r["midi_note"] for r in meta["recordings"]] == [60, 72]
    assert [a["midi_note"] for a in meta["stored_analysis_results"]] == [60, 72]
    run = meta["stored_tuning_runs"][0]
    assert run["algorithm"] == "railsback_best" and run["settings_json"]        # in full, not as the lists give them
    assert meta["stored_analysis_results"][0]["partials_hz_joint"] == [261.6]
    for note in (60, 72):
        assert (folder / f"note_{note:03d}.flac").read_bytes() == take_path(session_id, note).read_bytes()
    assert all(p.startswith("/api/") for p in g.paths)
    sets = calibrate.session_sets(tmp_path / "sessions")
    assert list(sets) == [f"session_{session_id}_test-piano"] and sorted(sets[next(iter(sets))]["wavs"]) == [60, 72]
    assert calibrate.session_sets(tmp_path / "missing") == {}
