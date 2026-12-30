import io
import math
import os
from datetime import datetime
from types import SimpleNamespace
from unittest import mock

import pytest
from sqlalchemy.orm import Session

from app import worker, storage
from app.models import Recording, AnalysisResult, TuningRun, PianoSession
from app.runs import drop_replaced_runs
from app.worker import _run_tuning
from app.recovery import drop_leftover_takes, recover_interrupted_work
from engine.tuning_report import NOTES_KEY
from .conftest import make_wav, make_piano_tone, sign_in, take_files, take_path, upload


def fake_analysis(**over):
    vals = dict(
        f0_hz=261.6, f0_et_hz=261.63, cents_deviation=1.0, f0_sigma_cents=0.5, f0_estimated=False, B=0.0004, B_joint=0.0004,
        f0_hz_joint=261.6, partials_hz=[261.6, 523.2], partials_amplitude=[1.0, 0.5],
        partials_hz_joint=[261.6], partials_amplitude_joint=[1.0], snr_db=30.0,
        onset_s=0.1, duration_s=2.0, pyin_voiced_ratio=0.9, f0_confidence=0.9,
        fft_peak_hz=261.6, noise_floor_db=-80.0, decay_tau_s=1.0,
        spectral_centroid_hz=800.0, stretch_factor=1.0, b_pfd_converged=True,
        suspect=False, suspect_reasons="", pyin_f0_hz=261.6, unison_split_cents=None,
    )
    vals.update(over)
    return SimpleNamespace(**vals)


@pytest.fixture
def mock_analysis():
    with mock.patch.object(worker.engine, "analyze_note", return_value=fake_analysis()) as m:
        yield m


def wav_exists(sid, note):
    return bool(take_files(sid, note))


def stored(upload_bytes):
    return storage.to_flac(io.BytesIO(upload_bytes))


# ---- item 1
def test_engine_is_sqlite_and_foreign_keys_on(db):
    assert db.bind.dialect.name == "sqlite"
    assert db.execute(__import__("sqlalchemy").text("PRAGMA foreign_keys")).scalar() == 1


# ---- item 2
def test_recovery(client, session_id, db):
    s = PianoSession(name="x")
    db.add(s); db.flush()
    r1 = Recording(session_id=s.id, midi_note=60, status="analyzing")
    r2 = Recording(session_id=s.id, midi_note=61, status="recorded")
    r3 = Recording(session_id=s.id, midi_note=62, status="done")
    db.add_all([r1, r2, r3]); db.flush()
    db.add(AnalysisResult(recording_id=r2.id, f0_hz=1.0))
    db.add_all([TuningRun(session_id=s.id, algorithm="cri", status="running"),
                TuningRun(session_id=s.id, algorithm="entropy", status="pending"),
                TuningRun(session_id=s.id, algorithm="railsback_pfd", status="done")])
    db.commit()
    counts = recover_interrupted_work(db)
    assert counts == {"recordings": 2, "tuning_runs": 2}
    db.expire_all()
    assert [db.get(Recording, r.id).status for r in (r1, r2, r3)] == ["suspect", "suspect", "done"]
    assert "restart" in r1.analysis_result.error_message
    assert "restart" in r2.analysis_result.error_message
    assert r2.analysis_result.f0_hz == 1.0
    assert db.query(AnalysisResult).filter_by(recording_id=r2.id).count() == 1
    statuses = sorted(r.status for r in db.query(TuningRun))
    assert statuses == ["done", "failed", "failed"]
    assert all("restart" in r.error_message for r in db.query(TuningRun) if r.status == "failed")
    assert recover_interrupted_work(db) == {"recordings": 0, "tuning_runs": 0}


def test_startup_runs_recovery(db):
    from fastapi.testclient import TestClient
    from app.main import app
    s = PianoSession(name="x"); db.add(s); db.flush()
    db.add(Recording(session_id=s.id, midi_note=60, status="analyzing")); db.commit()
    with TestClient(app):
        pass
    db.expire_all()
    assert db.query(Recording).one().status == "suspect"


# ---- item 3
def test_reanalyze(client, session_id, mock_analysis):
    assert client.post(f"/api/{session_id}/recordings/60/analyze").status_code == 404
    assert upload(client, session_id, 60).status_code == 200
    r = client.post(f"/api/{session_id}/recordings/60/analyze")
    assert r.status_code == 200
    assert "wav_path" not in r.json()
    assert mock_analysis.call_count == 2
    assert client.get(f"/api/{session_id}/recordings").json()[0]["status"] == "done"


def test_the_gap_between_two_strings_is_a_number_beside_the_verdict(client, session_id, mock_analysis):
    mock_analysis.return_value = fake_analysis(unison_split_cents=8.6)
    upload(client, session_id, 60)
    mock_analysis.return_value = fake_analysis(unison_split_cents=6.2, suspect=True, suspect_reasons="Too soft.")
    upload(client, session_id, 61)
    a, b = client.get(f"/api/{session_id}/analysis").json()
    assert (a["unison_split_cents"], a["error_message"]) == (8.6, None)
    assert (b["unison_split_cents"], b["error_message"]) == (6.2, "Too soft.")


def test_notes_of_a_low_piano_are_judged_again_when_more_come_in(client, session_id, mock_analysis):
    """Q-07.  The sixth note shows that the piano is low; then the first five are good, and a wrong key isn't."""
    far = "The measured pitch is -101 cents from this key. It may be the wrong key."
    mock_analysis.return_value = fake_analysis(cents_deviation=-101.0, suspect=True, suspect_reasons=far)
    statuses = lambda: client.get(f"/api/{session_id}/analysis/status").json()      # noqa: E731
    for note in range(60, 65):
        upload(client, session_id, note)
    assert set(statuses().values()) == {"suspect"}
    upload(client, session_id, 65)
    assert set(statuses().values()) == {"done"}
    assert all(r["error_message"] is None for r in client.get(f"/api/{session_id}/analysis").json())
    mock_analysis.return_value = fake_analysis(cents_deviation=-1.0)
    upload(client, session_id, 66)
    assert [n for n, s in statuses().items() if s == "suspect"] == ["66"]


def test_reanalyze_missing_file_and_conflict(client, session_id, db, mock_analysis):
    upload(client, session_id, 60)
    os.remove(take_path(session_id, 60))
    assert client.post(f"/api/{session_id}/recordings/60/analyze").status_code == 404
    upload(client, session_id, 60)
    rec = db.query(Recording).one()
    rec.status = "analyzing"; db.commit()
    assert client.post(f"/api/{session_id}/recordings/60/analyze").status_code == 409


def test_failure_replaces_stale_result(client, session_id, db, mock_analysis):
    upload(client, session_id, 60)
    assert db.query(AnalysisResult).one().f0_hz == pytest.approx(261.6)
    mock_analysis.side_effect = RuntimeError("boom")
    client.post(f"/api/{session_id}/recordings/60/analyze")
    db.expire_all()
    res = db.query(AnalysisResult).one()
    assert res.error_message == "boom" and res.f0_hz is None
    assert db.query(Recording).one().status == "suspect"


def test_stale_analysis_does_not_overwrite_newer_upload(client, session_id, db, mock_analysis):
    upload(client, session_id, 60, make_wav(0.5))
    rec = db.query(Recording).one()
    path = str(take_path(session_id, 60))

    calls = []

    def slow_analysis(p, note, **kw):
        calls.append(1)
        if len(calls) == 1:
            # A new upload replaces the WAV while the old analysis is running;
            # its own analysis (call 2) runs to completion first.
            upload(client, session_id, 60, make_wav(0.7))
            return fake_analysis(f0_hz=111.0)
        return fake_analysis(f0_hz=222.0, fft_peak_hz=222.0, cents_deviation=0.0)

    with mock.patch.object(worker.engine, "analyze_note", side_effect=slow_analysis):
        worker.analyze_recording(rec.id, path, 60)
    db.expire_all()
    assert len(calls) == 2
    assert db.query(AnalysisResult).one().f0_hz == 222.0
    assert db.query(Recording).one().status == "done"


# ---- item 4
def test_tuning_run_validation_and_conflict(client, session_id, db):
    url = f"/api/{session_id}/analysis/tuning-run"
    assert client.post(url, json={"algorithm": "bogus"}).status_code == 422
    with mock.patch("app.routers.analysis.run_tuning_optimization_queued"):
        r = client.post(url, json={"algorithm": "cri"})
        assert r.status_code == 200 and r.json()["status"] == "pending"
        assert client.post(url, json={"algorithm": "cri"}).status_code == 409
        assert client.post(url, json={"algorithm": "entropy"}).status_code == 200
        run = db.query(TuningRun).filter_by(algorithm="cri").one()
        run.status = "failed"; db.commit()
        assert client.post(url, json={"algorithm": "cri"}).status_code == 200
    assert db.query(TuningRun).filter_by(algorithm="cri").count() == 2     # the failed one goes when the new one ends


def test_tuning_runs_latest_per_algorithm(client, session_id, db):
    for i, (alg, st) in enumerate([("cri", "failed"), ("cri", "done"), ("entropy", "done")]):
        db.add(TuningRun(session_id=session_id, algorithm=alg, status=st,
                         created_at=datetime(2024, 1, 1, 0, 0, i)))
    db.commit()
    runs = client.get(f"/api/{session_id}/analysis/tuning-runs").json()
    assert sorted(r["algorithm"] for r in runs) == ["cri", "entropy"]
    assert next(r for r in runs if r["algorithm"] == "cri")["status"] == "done"


def _run(db, session_id, status, algorithm="railsback_best", profile="default"):
    r = TuningRun(session_id=session_id, algorithm=algorithm, status=status, profile=profile)
    db.add(r); db.commit()
    return r


def test_a_finished_run_replaces_the_earlier_ones_of_its_method_and_profile_only(client, session_id, db):
    _run(db, session_id, "done"); _run(db, session_id, "failed"); _run(db, session_id, "done", profile=None)
    other_profile, other_method = _run(db, session_id, "done", profile="wide"), _run(db, session_id, "done", "cri")
    other_piano = _run(db, client.post("/api/sessions", json={"name": "other"}).json()["id"], "done")
    new = _run(db, session_id, "done")
    keep = {other_profile.id, other_method.id, other_piano.id, new.id}
    assert drop_replaced_runs(db, new) == 3
    db.commit()
    assert {r.id for r in db.query(TuningRun).all()} == keep


def test_a_failed_or_busy_run_never_removes_or_hides_the_last_curve(client, session_id, db):
    good, _ = _run(db, session_id, "done"), _run(db, session_id, "failed")
    failed = _run(db, session_id, "failed")
    assert drop_replaced_runs(db, failed) == 1
    busy = _run(db, session_id, "running")
    assert drop_replaced_runs(db, busy) == 0
    db.commit()
    runs = client.get(f"/api/{session_id}/analysis/tuning-runs").json()
    assert {r["id"] for r in runs} == {good.id, busy.id}


def test_the_worker_keeps_one_run_per_method_and_profile(client, session_id, db):
    _run(db, session_id, "failed")
    new = _run(db, session_id, "pending")
    run_id = new.id
    _run_tuning(run_id, session_id)          # no recordings: this run fails, and replaces the earlier failure
    db.expire_all()
    assert [(r.id, r.status) for r in db.query(TuningRun).all()] == [(run_id, "failed")]


# ---- item 5
def test_delete_session_removes_files_only_for_that_session(client, session_id, mock_analysis):
    other = client.post("/api/sessions/", json={"name": "other"}).json()["id"]
    upload(client, session_id, 60); upload(client, other, 60)
    assert client.delete(f"/api/sessions/{session_id}").status_code == 200
    assert not wav_exists(session_id, 60) and wav_exists(other, 60)


def test_delete_session_tolerates_missing_files(client, session_id):
    assert client.delete(f"/api/sessions/{session_id}").status_code == 200


def test_reset_recordings(client, session_id, db, mock_analysis):
    upload(client, session_id, 60); upload(client, session_id, 61)
    db.add(TuningRun(session_id=session_id, algorithm="cri", status="done")); db.commit()
    assert client.delete(f"/api/sessions/{session_id}/recordings").status_code == 200
    assert not wav_exists(session_id, 60) and not wav_exists(session_id, 61)
    db.expire_all()
    assert db.query(Recording).count() == 0
    assert db.query(AnalysisResult).count() == 0
    assert db.query(TuningRun).count() == 0
    assert db.query(PianoSession).count() == 1


# ---- item 6
def test_session_validation(client):
    post = lambda **kw: client.post("/api/sessions/", json=kw).status_code
    assert post(name="  ") == 422
    assert post(name="a", key_min=20) == 422
    assert post(name="a", key_max=109) == 422
    assert post(name="a", key_min=50, key_max=50) == 422
    assert post(name="a", key_min=50, key_max=51) == 200
    r = client.post("/api/sessions/", json={"name": "  Foo "})
    assert r.json()["name"] == "Foo"
    # the strings per note: not told is not known, and the same borders are refused as when they are saved later
    assert (r.json()["single_string_max"], r.json()["double_string_max"]) == (None, None)
    keys = {"name": "CP70", "key_min": 28, "key_max": 100}
    assert post(**keys, single_string_max=26, double_string_max=100) == 422
    assert post(**keys, single_string_max=40, double_string_max=39) == 422
    assert post(**keys, single_string_max=40, double_string_max=101) == 422
    made = client.post("/api/sessions/", json={**keys, "single_string_max": 40, "double_string_max": 100}).json()
    assert (made["single_string_max"], made["double_string_max"]) == (40, 100)


def test_session_patch(client):
    sid = client.post("/api/sessions/", json={"name": "a", "piano_make": "Yamaha",
                                              "key_min": 30, "key_max": 90}).json()["id"]
    url = f"/api/sessions/{sid}"
    r = client.patch(url, json={"piano_make": None})
    assert r.status_code == 200 and r.json()["piano_make"] is None
    assert r.json()["name"] == "a"
    for body in ({"name": None}, {"key_min": None}, {"key_max": None}, {"name": " "},
                 {"key_min": 95}, {"key_max": 29}, {"key_min": 20}):
        assert client.patch(url, json=body).status_code == 422, body
    assert client.patch(url, json={"key_min": 40}).json()["key_min"] == 40
    assert client.patch(url, json={}).status_code == 200
    # the pitch of A4: 440 until chosen, whole Hz from 425 to 445
    assert client.get(url).json()["a4_hz"] == 440
    assert client.patch(url, json={"a4_hz": 435}).json()["a4_hz"] == 435
    for a4 in (None, 424, 446, 435.5):
        assert client.patch(url, json={"a4_hz": a4}).status_code == 422, a4
    assert client.get(f"{url}/download").json()["piano"]["a4_hz"] == 435
    assert client.post("/api/sessions/", json={"name": "b", "a4_hz": 432}).json()["a4_hz"] == 432
    assert client.post("/api/sessions/", json={"name": "b", "a4_hz": 424}).status_code == 422


def test_tuning_choice_is_kept_with_the_piano(client, db, session_id):
    url = f"/api/sessions/{session_id}"
    choice = lambda p: (p["tune_to"], p["stretch"])  # noqa: E731
    assert choice(client.get(url).json()) == (None, None)        # never chosen: no default in disguise
    for tune_to in ("modelled_b", "railsback_reference", "equal_temperament"):
        assert client.patch(url, json={"tune_to": tune_to}).json()["tune_to"] == tune_to
    assert client.patch(url, json={"stretch": "wide_even"}).status_code == 200
    assert client.patch(url, json={"name": "z"}).status_code == 200          # left out: untouched
    for body in ({"tune_to": "cri"}, {"tune_to": "nope"}, {"tune_to": ""}, {"stretch": "even_bass"},
                 {"stretch": "example_high_bass_B"}, {"stretch": "../default"}):
        assert client.patch(url, json=body).status_code == 422, body
    assert choice(client.get(url).json()) == ("equal_temperament", "wide_even")
    assert choice(client.get(f"{url}/download").json()["piano"]) == ("equal_temperament", "wide_even")
    assert choice(client.patch(url, json={"tune_to": None, "stretch": None}).json()) == (None, None)
    # a method or preset that no longer exists does not break reading
    db.query(PianoSession).filter(PianoSession.id == session_id).update({"tune_to": "gone", "stretch": "gone"})
    db.commit()
    assert choice(client.get(url).json()) == ("gone", "gone")
    assert client.get("/api/sessions/").status_code == 200


# ---- item 7
def test_upload_validation(client, session_id, mock_analysis):
    assert upload(client, session_id, 60, b"").status_code == 400
    assert upload(client, session_id, 60, b"not a wav at all").status_code == 400
    assert upload(client, session_id, 20).status_code == 400
    assert not wav_exists(session_id, 60)
    assert client.get(f"/api/{session_id}/recordings").json() == []


def _disk_full_halfway(fd, mode, _open=os.fdopen):
    f = _open(fd, mode)
    write = f.write

    def half(data):
        write(data[:len(data) // 2])
        raise OSError("disk full")
    f.write = half
    return f


def test_bad_upload_keeps_previous_take(client, session_id, db, mock_analysis):
    def state():
        db.expire_all()
        rec, res = db.query(Recording).one(), db.query(AnalysisResult).one()
        return rec.status, rec.created_at, rec.snr_db, res.id, res.f0_hz

    good = make_wav(0.5)
    assert upload(client, session_id, 60, good).status_code == 200
    before = state()
    assert upload(client, session_id, 60, b"garbage").status_code == 400
    # a write that fails: halfway through the data, or when the new file takes the old one's place
    for name, fault in (("fdopen", _disk_full_halfway), ("replace", OSError("disk full"))):
        with mock.patch(f"app.storage.os.{name}", side_effect=fault), pytest.raises(OSError):
            upload(client, session_id, 60, make_wav(0.8))
    assert state() == before
    assert take_path(session_id, 60).read_bytes() == stored(good)
    assert take_files(session_id, 60) == [take_path(session_id, 60)]

    # the database fails at the first, or a second, commit of an upload: all of the old take, or all of the new one
    real = Session.commit
    for failing in (1, 2):
        old_take, old_state, new = take_path(session_id, 60).read_bytes(), state(), make_wav(0.5 + failing / 10)
        commits = []

        def commit(self):
            commits.append(1)
            if len(commits) == failing:
                raise OSError("database gone")
            real(self)
        with mock.patch.object(Session, "commit", commit), mock.patch.object(worker, "analyze_recording") as job:
            try:
                upload(client, session_id, 60, new)
            except OSError:
                pass
        db.expire_all()
        if take_path(session_id, 60).read_bytes() == old_take:
            assert state() == old_state and not job.called, failing
        else:
            rec = db.query(Recording).one()
            assert take_path(session_id, 60).read_bytes() == stored(new), failing
            assert rec.status == "analyzing" and rec.analysis_result is None, failing
            assert job.call_args.args[1] == str(take_path(session_id, 60)), failing


def test_a_commit_that_reports_failure_after_saving_still_queues_the_analysis(client, session_id, db, mock_analysis):
    upload(client, session_id, 60, make_wav(0.5))
    real, new = Session.commit, make_wav(0.8)

    def lost(self):
        real(self)
        raise OSError("connection lost")
    with mock.patch.object(Session, "commit", lost), mock.patch.object(worker, "analyze_recording") as job:
        assert upload(client, session_id, 60, new).status_code == 200
    assert job.call_args.args[1] == str(take_path(session_id, 60))
    assert take_path(session_id, 60).read_bytes() == stored(new)


def test_a_start_removes_leftover_takes_but_never_the_only_audio(client, session_id, db, mock_analysis):
    upload(client, session_id, 60)
    upload(client, session_id, 61)
    kept, lone = take_path(session_id, 60), take_path(session_id, 61)
    # a stopped server: a take whose row was never committed, half a file, and a row whose own file is missing
    for name in (storage.new_take_path(session_id, 60).name, "note_060-x.tmp"):
        (kept.parent / name).write_bytes(b"left")
    other = lone.rename(storage.new_take_path(session_id, 61))
    drop_leftover_takes(db)
    assert take_files(session_id, 60) == [kept] and take_files(session_id, 61) == [other]


def test_reupload_replaces(client, session_id, mock_analysis):
    upload(client, session_id, 60, make_wav(0.5))
    new = make_wav(0.8)
    r = upload(client, session_id, 60, new)
    assert r.status_code == 200
    assert take_files(session_id, 60) == [take_path(session_id, 60)]     # the old file is gone
    assert take_path(session_id, 60).read_bytes() == stored(new)
    assert len(client.get(f"/api/{session_id}/recordings").json()) == 1


# ---- item 8
def test_session_progress(client, session_id, db, mock_analysis):
    s = client.get(f"/api/sessions/{session_id}").json()
    assert (s["recorded_count"], s["suspect_count"], s["last_activity_at"]) == (0, 0, None)
    upload(client, session_id, 60)
    mock_analysis.return_value = fake_analysis(snr_db=1.0, suspect=True, suspect_reasons="Low quality")
    upload(client, session_id, 61)
    empty = client.post("/api/sessions/", json={"name": "e"}).json()
    assert empty["recorded_count"] == 0 and empty["last_activity_at"] is None
    lst = {x["id"]: x for x in client.get("/api/sessions/").json()}
    assert lst[session_id]["recorded_count"] == 2
    assert lst[session_id]["suspect_count"] == 1
    # the day of the newest take: analysing it again later does not move it
    db.query(Recording).filter(Recording.session_id == session_id).update({"created_at": datetime(2024, 1, 1)})
    db.commit()
    assert client.post(f"/api/{session_id}/recordings/61/analyze").status_code == 200
    assert client.get(f"/api/sessions/{session_id}").json()["last_activity_at"].startswith("2024-01-01")
    assert lst[empty["id"]]["recorded_count"] == 0
    assert lst[empty["id"]]["overview"] == {"statuses": {}, "no_pitch": [], "curves": [], "marks": []}
    # what else the home page says: analyzed without a pitch, methods with a finished curve, strings marked
    mock_analysis.return_value = fake_analysis(f0_hz=None, suspect=True, suspect_reasons="No pitch")
    upload(client, session_id, 62)
    db.add_all([TuningRun(session_id=session_id, algorithm=a, status=s, deviations_json={"60": 1.0})
                for a, s in (("cri", "done"), ("cri", "done"), ("entropy", "failed"), ("modelled_b", "running"))])
    db.commit()
    assert client.put(f"/api/{session_id}/tuning-progress/60/left", json={"cents": 0.5}).status_code == 200
    client.cookies.clear()      # the same for anyone
    item = next(x for x in client.get("/api/sessions/").json() if x["id"] == session_id)
    assert item["overview"] == {"statuses": {"60": "done", "61": "suspect", "62": "suspect"}, "no_pitch": [62],
                                "curves": ["cri"], "marks": [{"midi_note": 60, "string": "left"}]}
    assert item["overview"]["statuses"] == client.get(f"/api/{session_id}/analysis/status").json()
    sign_in(client)
    p = client.patch(f"/api/sessions/{session_id}", json={"name": "z"}).json()
    assert p["recorded_count"] == 3 and p["suspect_count"] == 2


# ---- item 9
def test_wav_path_not_exposed(client, session_id, mock_analysis):
    upload(client, session_id, 60)
    rec = client.get(f"/api/{session_id}/recordings").json()[0]
    assert "wav_path" not in rec
    assert "wav_path" not in upload(client, session_id, 60).json()


# ---- real end-to-end analysis (item 10)
def test_real_analysis_end_to_end(client, session_id):
    """The tone's f0 and B are known (conftest.make_piano_tone): what comes out of the API is that."""
    assert upload(client, session_id, 60, make_piano_tone()).status_code == 200
    assert client.get(f"/api/{session_id}/recordings").json()[0]["status"] == "done"
    res = client.get(f"/api/{session_id}/analysis").json()[0]
    assert 1200 * math.log2(res["f0_hz"] / 261.63) == pytest.approx(0.0, abs=0.5)
    assert res["cents_deviation"] == pytest.approx(1200 * math.log2(261.63 / (440 * 2 ** (-9 / 12))), abs=0.5)
    assert res["B"] == pytest.approx(4e-4, rel=0.02)


def test_wav_endpoint_revalidates_and_changes_after_reupload(client, session_id, mock_analysis):
    import time
    upload(client, session_id, 60, make_wav(0.5))
    url = f"/api/{session_id}/recordings/wav/60"
    r1 = client.get(url)
    assert r1.status_code == 200 and r1.headers["cache-control"] == "private, no-cache"
    etag1 = r1.headers["etag"]
    time.sleep(0.01)
    new = make_wav(0.5, freq=300.0)          # same length, different content
    upload(client, session_id, 60, new)
    r2 = client.get(url)
    assert r2.content == stored(new) and r2.headers["etag"] != etag1
    assert client.get(url, headers={"If-None-Match": etag1}).status_code == 200   # old validator no longer matches



# ---- presets: latest run per (method, profile), companion runs, reuse
def _post(client, sid, **kw):
    return client.post(f"/api/{sid}/analysis/tuning-run", json={"algorithm": "modelled_b", **kw})


def _finish(db, ids):
    """Done, with an account of every key, as the worker leaves a Zweving curve."""
    for r in db.query(TuningRun).filter(TuningRun.id.in_(ids)).all():
        r.status = "done"
        r.per_note_analysis_json = {NOTES_KEY: {str(m): {} for m in range(21, 109)}}
    db.commit()


def test_list_returns_the_latest_run_per_method_and_profile(client, session_id, db):
    with mock.patch("app.routers.analysis.run_tuning_optimization_queued"):
        for prof in ("mild", "default", "mild"):
            _post(client, session_id, profile=prof, force=True)
            db.query(TuningRun).update({"status": "done"}); db.commit()
    runs = client.get(f"/api/{session_id}/analysis/tuning-runs").json()
    keys = sorted((r["algorithm"], r["profile"]) for r in runs)
    assert keys == [("modelled_b", "default"), ("modelled_b", "even"), ("modelled_b", "mild"), ("modelled_b", "mild_even"),
                    ("modelled_b", "wide"), ("modelled_b", "wide_even")]      # the others: companions of the first post
    mild = [r for r in runs if r["profile"] == "mild"]
    assert len(mild) == 1 and mild[0]["id"] == max(r.id for r in db.query(TuningRun).filter_by(profile="mild"))


def test_modelled_b_also_runs_the_other_stretch_presets_in_one_job(client, session_id, db):
    with mock.patch("app.routers.analysis.run_tuning_optimization_queued") as q:
        r = _post(client, session_id).json()
    assert r["profile"] == "default"
    rows = db.query(TuningRun).filter_by(session_id=session_id).all()
    assert sorted(x.profile for x in rows) == ["default", "even", "mild", "mild_even", "wide", "wide_even"] and all(x.status == "pending" for x in rows)
    assert len({x.settings_hash for x in rows}) == 6                       # separate runs, own provenance
    main_id, sid, then, _client = q.call_args[0]
    assert main_id == r["id"] and sorted(then) == sorted(x.id for x in rows if x.id != main_id)


def test_methods_that_do_not_differ_between_presets_get_no_companions(client, session_id, db):
    with mock.patch("app.routers.analysis.run_tuning_optimization_queued"):
        client.post(f"/api/{session_id}/analysis/tuning-run", json={"algorithm": "railsback_best"})
    assert db.query(TuningRun).filter_by(session_id=session_id).count() == 1


def test_a_current_run_is_reused_unless_forced_and_history_is_kept(client, session_id, db):
    with mock.patch("app.routers.analysis.run_tuning_optimization_queued"):
        first = _post(client, session_id).json()
        _finish(db, [r.id for r in db.query(TuningRun).all()])
        n = db.query(TuningRun).count()
        again = _post(client, session_id).json()
        assert again["id"] == first["id"] and db.query(TuningRun).count() == n     # nothing created
        assert _post(client, session_id, profile="mild").json()["profile"] == "mild" and db.query(TuningRun).count() == n
        forced = _post(client, session_id, force=True).json()
        assert forced["id"] != first["id"] and db.query(TuningRun).count() == n + 6   # force: new runs for the method and the five other presets; the old ones stay
        assert db.query(TuningRun).filter_by(id=first["id"]).count() == 1
        assert client.post(f"/api/{session_id}/analysis/tuning-run?force=true", json={"algorithm": "railsback_best"}).status_code == 200


def test_a_curve_without_the_unrecorded_keys_is_out_of_date_and_not_reused(client, session_id, db):
    with mock.patch("app.routers.analysis.run_tuning_optimization_queued"):
        first = _post(client, session_id).json()
        run = db.query(TuningRun).filter_by(id=first["id"]).one()
        _finish(db, [run.id])
        listed = lambda: next(r for r in client.get(f"/api/{session_id}/analysis/tuning-runs").json() if r["id"] == first["id"])
        assert listed()["out_of_date"] is False
        run.per_note_analysis_json = {NOTES_KEY: {"60": {}}}                 # made before MB-13
        db.commit()
        assert listed()["out_of_date"] is True
        assert _post(client, session_id).json()["id"] != first["id"]


def test_reuse_stops_when_settings_or_recordings_change(client, session_id, db, mock_analysis):
    with mock.patch("app.routers.analysis.run_tuning_optimization_queued"):
        first = _post(client, session_id, profile="mild").json()
        _finish(db, [first["id"]])
        run = db.query(TuningRun).filter_by(id=first["id"]).one()
        run.settings_json = {**run.settings_json, "modelled_b": {**run.settings_json["modelled_b"], "stretch": 0.5}}
        db.commit()                                                          # the stored run no longer matches profile "mild"
        assert _post(client, session_id, profile="mild").json()["id"] != first["id"]
        latest = db.query(TuningRun).filter_by(profile="mild").order_by(TuningRun.id.desc()).first()
        _finish(db, [latest.id])
        before = db.query(TuningRun).count()
        assert _post(client, session_id, profile="mild").json()["id"] == latest.id and db.query(TuningRun).count() == before
        upload(client, session_id, 60)                                       # a recording arrives after the run
        assert _post(client, session_id, profile="mild").json()["id"] != latest.id


def test_a_running_preset_does_not_block_another_preset(client, session_id, db):
    with mock.patch("app.routers.analysis.run_tuning_optimization_queued"):
        assert _post(client, session_id, profile="mild", force=True).status_code == 200
        assert _post(client, session_id, profile="mild", force=True).status_code == 409      # same method and profile still active
        db.query(TuningRun).filter_by(profile="default").update({"status": "done"}); db.commit()
        assert _post(client, session_id, profile="default", force=True).status_code == 200
