"""What is refused to everyone: writes from other web pages (app/origin.py), bad uploads, a full disk (app/limits.py)."""
import io
import time

import numpy as np
import pytest
import soundfile as sf

from app import limits, origin, storage, worker
from app.main import app
from app.models import PianoSession, Recording
from app.origin import PUBLIC_ORIGIN
from .conftest import take_files, take_path, upload


@pytest.fixture(autouse=True)
def no_analysis(monkeypatch):
    async def nothing(*args, **kwargs):
        pass
    monkeypatch.setattr("app.routers.recordings.analyze_recording_queued", nothing)
    monkeypatch.setattr("app.routers.analysis.run_tuning_optimization_queued", nothing)


def test_no_other_web_page_can_write(client, db, session_id):
    """Every writing route, so a new one is covered."""
    assert upload(client, session_id, 60).status_code == 200
    fill = {"session_id": session_id, "midi_note": 60, "string": "centre"}
    writes = [(m, r.path.format(**fill)) for r in app.routes for m in (getattr(r, "methods", None) or ())
              if m not in ("GET", "HEAD", "OPTIONS")]
    assert len(writes) >= 10
    strangers = [{"Origin": "https://example.com"}, {"Origin": "http://localhost:3001", "Host": "localhost:5180"},
                 {"Origin": "null"}, {"Sec-Fetch-Site": "same-site"},
                 {"Origin": "http://evil.example", "Host": "evil.example"}]      # resolves its name to 127.0.0.1
    for headers in strangers:
        for method, url in writes:
            r = client.request(method, url, headers=headers)
            assert r.status_code == 403, (method, url, headers, r.text)
    assert db.query(PianoSession).count() == 1 and take_path(session_id, 60).exists()


def test_everyone_may_do_everything_from_our_own_pages(client):
    for headers in ({}, {"Origin": PUBLIC_ORIGIN}, {"Origin": "http://localhost:5180", "Host": "localhost:5180"},
                    {"Origin": "http://127.0.0.1:5183", "Host": "127.0.0.1:5183"}, {"Origin": "http://localhost:5182"}):
        r = client.post("/api/sessions/", json={"name": "p", "key_min": 60, "key_max": 61}, headers=headers)
        assert r.status_code == 200, headers
        sid = r.json()["id"]
        assert upload(client, sid, 60).status_code == 200
        assert client.patch(f"/api/sessions/{sid}", json={"key_min": 59}, headers=headers).status_code == 200
        assert client.delete(f"/api/sessions/{sid}/recordings", headers=headers).status_code == 200
        assert client.delete(f"/api/sessions/{sid}", headers=headers).status_code == 200


def test_without_a_public_address_only_local_pages_can_write(client, monkeypatch):
    monkeypatch.setattr(origin, "PUBLIC_ORIGIN", "")
    for headers, code in (({"Origin": PUBLIC_ORIGIN}, 403), ({"Origin": ""}, 403),
                          ({"Origin": "http://localhost:5180", "Host": "localhost:5180"}, 200)):
        assert client.post("/api/sessions/", json={"name": "p"}, headers=headers).status_code == code, headers


def test_uploads_are_checked(client, session_id):
    def wav(samples, rate=8000, **kw):
        buf = io.BytesIO()
        sf.write(buf, samples, rate, **{"format": "WAV", **kw})
        return buf.getvalue()

    bad = {
        "not audio": (b"RIFF\0\0\0\0WAVEjunk", 400),
        "another format": (wav(np.zeros(100), format="FLAC"), 400),
        "not a number": (wav(np.array([0.1, np.nan]), subtype="FLOAT"), 400),
        "too long": (wav(np.zeros(8000 * 16)), 413),
        "too big": (b"RIFF" + bytes(limits.MAX_UPLOAD_BYTES), 413),
        "eight channels": (wav(np.zeros((100, 8))), 400),
    }
    for what, (data, code) in bad.items():
        assert upload(client, session_id, 60, data).status_code == code, what
    assert not take_files(session_id, 60)


def test_a_wav_is_read_as_plain_samples_only(client, session_id, monkeypatch):
    """A WAV can hold ADPCM, GSM, MP3...: libsndfile never opens what was sent, and PCM keeps its samples."""
    opened, real = [], sf.SoundFile
    monkeypatch.setattr("app.storage.sf.SoundFile", lambda f, *a, **k: opened.append(f) or real(f, *a, **k))
    noise = np.random.default_rng(0).integers(-9000, 9000, (4000, 2)).astype(np.int16)
    for subtype in ("IMA_ADPCM", "MS_ADPCM", "ULAW", "FLOAT"):
        buf = io.BytesIO()
        with real(buf, "w", 44100, 2, subtype, format="WAV") as f:
            f.write(noise)
        assert upload(client, session_id, 60, buf.getvalue()).status_code == 400
    assert opened == []
    for subtype, kind in (("PCM_16", "WAV"), ("PCM_24", "WAV"), ("PCM_24", "WAVEX")):
        buf = io.BytesIO()
        sf.write(buf, noise, 44100, format=kind, subtype=subtype)
        assert upload(client, session_id, 60, buf.getvalue()).status_code == 200
        kept, _ = sf.read(take_path(session_id, 60), dtype="int16")
        assert np.array_equal(kept, noise)


def test_the_disk_and_the_list_have_a_ceiling(client, session_id, monkeypatch):
    monkeypatch.setattr(limits, "MAX_PIANOS", 1)
    r = client.post("/api/sessions/", json={"name": "one more"})
    assert r.status_code == 507 and "pianos" in r.json()["detail"]
    monkeypatch.setattr(limits, "MAX_BYTES", 100)
    r = upload(client, session_id, 60)
    assert r.status_code == 507 and "full" in r.json()["detail"]
    assert client.post("/api/sessions/", json={"name": "p", "mic_notes": "x" * 2001}).status_code == 422


def test_errors_everyone_can_read_hold_no_paths():
    e = RuntimeError("Error opening './storage/sessions/3/note_060.wav': System error in /usr/lib/x.so")
    assert worker._public_error(e) == "Error opening the file: System error in the file"
    assert worker._public_error(ValueError("needs 2/3 of the notes")) == "needs 2/3 of the notes"


def test_a_form_cannot_keep_the_server_busy(client):
    """Half a megabyte of separators took five seconds, in which nobody got an answer."""
    start = time.monotonic()
    for body in (b"a;" * 250_000, b"a&" * 250_000):
        r = client.post("/api/1/recordings/upload/60", content=body,
                        headers={"Content-Type": "application/x-www-form-urlencoded"})
        assert r.status_code in (400, 404, 422)
    assert time.monotonic() - start < 2


def test_a_replaced_take_is_not_analysed_for_nothing(client, db, session_id, monkeypatch):
    assert upload(client, session_id, 60).status_code == 200
    path = str(take_path(session_id, 60))
    assert upload(client, session_id, 60).status_code == 200
    rec = db.query(Recording).one()
    asked = []
    monkeypatch.setattr(worker.engine, "analyze_note", lambda *a, **k: asked.append(a) or 1 / 0)
    worker.analyze_recording(rec.id, path, 60)
    assert asked == []
    worker.analyze_recording(rec.id, str(take_path(session_id, 60)), 60)
    assert len(asked) == 1


def test_the_list_of_pianos_takes_the_same_number_of_queries_however_many(client):
    from sqlalchemy import event
    from app.database import engine

    def queries():
        seen = []
        event.listen(engine, "before_cursor_execute", count := lambda *a: seen.append(a[2]))
        try:
            assert client.get("/api/sessions/").status_code == 200
        finally:
            event.remove(engine, "before_cursor_execute", count)
        return len(seen)

    client.post("/api/sessions/", json={"name": "p"})
    few = queries()
    for _ in range(3):
        sid = client.post("/api/sessions/", json={"name": "p"}).json()["id"]
        upload(client, sid, 60)
        assert client.put(f"/api/{sid}/tuning-progress/60/left", json={"cents": 0.5}).status_code == 200
    assert queries() == few <= 6


def test_text_that_cannot_be_stored_is_refused(client, session_id):
    for bad in ("a\\u0000b", "a\\ud800b"):          # as written in JSON
        for method, url, body in (("POST", "/api/sessions/", '{"name": "%s"}'),
                                  ("PATCH", f"/api/sessions/{session_id}", '{"mic_notes": "%s"}'),
                                  ("PUT", f"/api/{session_id}/tuning-progress/60/centre",
                                   '{"cents": 0, "target_method": "%s"}'),
                                  ("POST", f"/api/{session_id}/analysis/tuning-run", '{"algorithm": "%s"}')):
            r = client.request(method, url, content=body % bad, headers={"Content-Type": "application/json"})
            assert r.status_code == 422, (method, url, bad, r.text)
