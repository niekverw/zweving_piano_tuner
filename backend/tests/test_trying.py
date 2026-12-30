"""Trying on a piano that is not yours: the same results, nothing stored."""
import tempfile

import pytest

from app import limits, trials, worker
from app.main import app
from app.models import AnalysisResult, Recording, TuningRun
from .conftest import make_piano_tone, make_wav, sign_in, upload
from .test_accounts import browser


def take(who, data, note=60):
    return who.post(f"/api/try/{note}", files={"file": ("a.wav", data, "audio/wav")})


def test_a_tried_take_is_measured_like_a_saved_one_and_forgotten(client, db, session_id, monkeypatch, tmp_path):
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    tone = make_piano_tone(duration=1.5)
    assert upload(client, session_id, 60, tone).status_code == 200
    saved = client.get(f"/api/{session_id}/analysis").json()[0]
    status = client.get(f"/api/{session_id}/analysis/status").json()["60"]
    before = db.query(Recording).count(), db.query(AnalysisResult).count()

    r = take(browser(), tone)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == status
    for field in ("f0_hz", "B", "cents_deviation", "partials_hz", "error_message"):
        assert r.json()["result"][field] == saved[field], field
    assert (db.query(Recording).count(), db.query(AnalysisResult).count()) == before
    assert list(tmp_path.iterdir()) == []

    def boom(*args):
        raise RuntimeError("broken")
    monkeypatch.setattr(worker, "measure", boom)
    with pytest.raises(RuntimeError):
        take(browser(), tone)
    assert list(tmp_path.iterdir()) == [] and limits._jobs == {}
    assert take(browser(), b"junk").status_code == 400


def test_a_curve_on_somebody_elses_piano_changes_nothing(client, db, session_id, monkeypatch):
    calls = []

    def compute(sid, algorithm, settings_json):
        calls.append(algorithm)
        return {"status": "done", "deviations_json": {"60": 1.5}, "per_note_analysis_json": {}}
    monkeypatch.setattr(trials, "compute_curve", compute)
    assert upload(client, session_id, 60).status_code == 200
    url = f"/api/{session_id}/analysis/tuning-run"
    ask = {"algorithm": "entropy", "force": True}

    made = browser().post(url, json=ask).json()
    assert made["id"] < 0 and made["status"] == "pending"
    done = browser().get(f"/api/{session_id}/analysis/tuning-runs/{made['id']}").json()
    assert done["status"] == "done" and done["deviations_json"] == {"60": 1.5}
    assert browser().post(url, json=ask).json()["id"] == made["id"] and calls == ["entropy"]     # not twice
    assert db.query(TuningRun).count() == 0
    assert client.get(f"/api/{session_id}/analysis/tuning-runs").json() == []

    # a stored run that is up to date is given, and stays
    client.post(url, json=ask)
    stored = db.query(TuningRun).one()
    stored.status, stored.deviations_json = "done", {"60": 2.0}
    db.commit()
    other = browser()
    sign_in(other, "other")
    assert other.post(url, json=ask).json()["id"] == stored.id and db.query(TuningRun).count() == 1 and len(calls) == 1


def test_one_client_cannot_fill_the_queues(client, session_id, monkeypatch):
    async def never_done(*args, **kwargs):
        pass
    monkeypatch.setattr("app.routers.recordings.analyze_recording_queued", never_done)
    monkeypatch.setattr(trials, "calculate", never_done)
    monkeypatch.setitem(limits.QUEUES, "analysis", (2, 3))
    monkeypatch.setitem(limits.QUEUES, "curve", (2, 3))
    assert [upload(client, session_id, n).status_code for n in (60, 61, 62)] == [200, 200, 429]
    assert client.get(f"/api/{session_id}/recordings").json()[-1]["midi_note"] == 61      # nothing of the third is kept

    url = f"/api/{session_id}/analysis/tuning-run"
    methods = [{"algorithm": a} for a in ("entropy", "cri", "entropy")]
    one, two = browser("192.0.2.1"), browser("192.0.2.2")
    assert [one.post(url, json=m).status_code for m in methods[:2]] == [200, 200]
    assert one.post(url, json={**methods[0], "profile": "mild"}).status_code == 429
    assert two.post(url, json={**methods[0], "profile": "mild"}).status_code == 200
    assert two.post(url, json={**methods[1], "profile": "mild"}).status_code == 429      # all together


def test_analysing_your_own_pianos_again_is_not_stopped_by_the_queue(client, db, session_id, monkeypatch):
    async def never_done(*args, **kwargs):
        pass
    monkeypatch.setattr("app.routers.recordings.analyze_recording_queued", never_done)
    assert [upload(client, session_id, n).status_code for n in (60, 61, 62)] == [200] * 3
    db.query(Recording).update({Recording.status: "done"})
    db.commit()
    limits.reset()
    monkeypatch.setitem(limits.QUEUES, "analysis", (1, 1))      # for new takes
    again = f"/api/{session_id}/recordings/{{}}/analyze"
    assert [client.post(again.format(n)).status_code for n in (60, 61, 62)] == [200] * 3
    assert client.post(again.format(60)).status_code == 409     # waits once
    assert [upload(client, session_id, n).status_code for n in (63, 64)] == [200, 429]
