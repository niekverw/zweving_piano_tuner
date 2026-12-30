"""How takes are stored and played (app/storage.py), and what a download holds: data, no sound (app/download.py)."""
import io
import json

import numpy as np
import soundfile as sf

from app import storage
from app.models import AnalysisResult, Recording, TuningRun
from .conftest import take_files, take_path, upload
from .test_protection import no_analysis  # noqa: F401  (fixture)

def tone(seed: int, channels=1, subtype="PCM_16") -> bytes:
    y = np.random.default_rng(seed).uniform(-0.5, 0.5, (800, channels))
    out = io.BytesIO()
    sf.write(out, y, 8000, format="WAV", subtype=subtype)
    return out.getvalue()


def samples(source):
    with sf.SoundFile(source) as snd:
        return snd.samplerate, snd.channels, snd.read(dtype="int32", always_2d=True)


def assert_same_audio(stored: bytes, sent: bytes):
    (rate, channels, got), (rate2, channels2, want) = samples(io.BytesIO(stored)), samples(io.BytesIO(sent))
    assert (rate, channels) == (rate2, channels2) and np.array_equal(got, want)


def test_a_take_is_stored_as_flac_without_losing_a_bit(client, session_id):
    takes = {60: (tone(0), "PCM_16"), 61: (tone(1, channels=2, subtype="PCM_24"), "PCM_24"),
             62: (tone(2, subtype="PCM_U8"), "PCM_S8")}
    for note, (sent, subtype) in takes.items():
        assert upload(client, session_id, note, sent).status_code == 200
        path = take_path(session_id, note)
        assert path.suffix == ".flac" and (sf.info(path).format, sf.info(path).subtype) == ("FLAC", subtype)
        assert_same_audio(path.read_bytes(), sent)
    # what FLAC cannot hold exactly is refused, never rounded
    for subtype, why in (("FLOAT", "plain (PCM)"), ("PCM_32", "exactly")):
        r = upload(client, session_id, 63, tone(3, subtype=subtype))
        assert r.status_code == 400 and why in r.json()["detail"]
    assert not take_files(session_id, 63)

    # playback: the type, and a part of the file on request
    url = f"/api/{session_id}/recordings/wav/60"
    whole = client.get(url)
    assert whole.headers["content-type"] == "audio/flac"
    part = client.get(url, headers={"Range": "bytes=4-19"})
    assert part.status_code == 206 and part.content == whole.content[4:20]
    # playing, not downloading, and not for another website's page
    assert "content-disposition" not in whole.headers
    for site, status in (("same-origin", 200), ("none", 200), ("cross-site", 403)):
        assert client.get(url, headers={"Sec-Fetch-Site": site}).status_code == status, site


def test_a_download_is_the_data_without_sound(client, db):
    sid = client.post("/api/sessions/", json={"name": 'My "upright" ü/..', "mic_notes": "one microphone"}).json()["id"]
    for note in (60, 61):
        assert upload(client, sid, note, tone(note)).status_code == 200
    first = db.query(Recording).filter_by(session_id=sid, midi_note=60).one()
    first.status = "done"
    db.add(AnalysisResult(recording_id=first.id, f0_hz=261.7, B=0.0004, partials_hz_joint=[261.7]))
    db.add(TuningRun(session_id=sid, algorithm="entropy", status="done", deviations_json={"60": 1.5}))
    db.add(TuningRun(session_id=sid, algorithm="cri", status="failed", error_message="x"))
    gone = TuningRun(session_id=sid, algorithm="entropy_unbounded", status="done", deviations_json={"60": 0.0},
                     settings_json={"hinrichsen2012": {"seed": 42}})
    db.add(gone)
    db.commit()
    # a stored run of a method that was taken out is nowhere to be seen
    assert [r["algorithm"] for r in client.get(f"/api/{sid}/analysis/tuning-runs").json()] == ["cri", "entropy"]
    assert client.get(f"/api/{sid}/analysis/tuning-runs/{gone.id}").status_code == 404
    listed = next(p for p in client.get("/api/sessions/").json() if p["id"] == sid)
    assert listed["overview"]["curves"] == ["entropy"]

    client.cookies.clear()                                      # anyone, and before the piano is complete
    r = client.get(f"/api/sessions/{sid}/download")
    assert r.status_code == 200
    assert r.headers["content-disposition"] == f'attachment; filename="piano-{sid}-my-upright.json"'
    data = r.json()
    assert set(data) == {"piano", "notes", "curves"}
    assert (data["piano"]["name"], data["piano"]["mic_notes"]) == ('My "upright" ü/..', "one microphone")
    assert [(n["midi_note"], n["status"]) for n in data["notes"]] == [(60, "done"), (61, "analyzing")]
    assert data["notes"][0]["analysis"]["B"] == 0.0004 and data["notes"][1]["analysis"] is None
    assert [(c["algorithm"], c["deviations_json"]) for c in data["curves"]] == [("entropy", {"60": 1.5})]
    # what the app does not show is in the download only
    assert data["notes"][0]["analysis"]["partials_hz_joint"] == [261.7] and "settings_json" in data["curves"][0]
    assert "partials_hz_joint" not in client.get(f"/api/{sid}/analysis").json()[0]
    text = json.dumps(data)
    for internal in ("user_id", "username", "maker", "session_id", "recording_id", "wav", "flac", storage.STORAGE_PATH):
        assert internal not in text, internal
    assert client.get("/api/sessions/999/download").status_code == 404
