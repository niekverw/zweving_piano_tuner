import functools
import io
import os
import shutil
import sys
import tempfile
from pathlib import Path

# Must happen BEFORE importing app: never touch the real database or recordings.
_TMP = tempfile.mkdtemp(prefix="pianotuner_test_")
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP}/test.db"
os.environ["STORAGE_PATH"] = f"{_TMP}/storage"
os.environ["PUBLIC_ORIGIN"] = "https://piano.example.com"
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import numpy as np  # noqa: E402
import pytest  # noqa: E402
import soundfile as sf  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import event  # noqa: E402

from app.database import engine, Base, SessionLocal  # noqa: E402
from app import storage  # noqa: E402
from app.main import app  # noqa: E402
from app import accounts, limits, trials  # noqa: E402
from app.models import Recording, User  # noqa: E402

assert engine.dialect.name == "sqlite", "tests must run on SQLite"
# a throwaway database: not waiting for the disk makes the fresh schema of every test four times as quick
event.listen(engine, "connect", lambda connection, _: connection.execute("PRAGMA synchronous=OFF"))
assert storage.STORAGE_PATH == f"{_TMP}/storage"


def pytest_sessionfinish(session, exitstatus):
    shutil.rmtree(_TMP, ignore_errors=True)


@pytest.fixture(autouse=True)
def clean():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    shutil.rmtree(storage.STORAGE_PATH, ignore_errors=True)
    limits.reset()
    trials.reset()
    yield


def sign_in(client, name="maker"):
    """An account and a signed-in browser without the cost of hashing: tests/test_accounts.py takes the real way."""
    with SessionLocal() as db:
        user = db.query(User).filter(User.username == name).first()
        if user is None:
            user = User(username=name, password_hash="scrypt$2$1$1$$")
            db.add(user)
            db.flush()
        token = accounts.start_session(db, user.id, None)
        db.commit()
    client.cookies.set("piano-session", token)


@pytest.fixture
def client():
    """Signed in: what this client makes is its own."""
    with TestClient(app) as c:
        sign_in(c)
        yield c


@pytest.fixture
def db():
    d = SessionLocal()
    yield d
    d.close()


def take_path(sid, note) -> Path:
    """The file the row of a note names as its take."""
    with SessionLocal() as db:
        return Path(db.query(Recording.wav_path).filter_by(session_id=sid, midi_note=note).one()[0])


def take_files(sid, note) -> list:
    """Every file of a note on disk, whatever any row says."""
    return sorted((Path(storage.STORAGE_PATH) / "sessions" / str(sid)).glob(f"note_{note:03d}*"))


def make_wav(duration=0.5, sr=44100, freq=261.63) -> bytes:
    t = np.arange(int(duration * sr)) / sr
    buf = io.BytesIO()
    sf.write(buf, 0.3 * np.sin(2 * np.pi * freq * t), sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()


@functools.cache                                    # pure, and the same tones are asked for over and over
def make_piano_tone(f0=261.63, B=0.0004, duration=4.0, sr=44100) -> bytes:
    """Decaying harmonic tone with slight inharmonic stretch, with a short silent lead-in."""
    rng = np.random.default_rng(0)
    t = np.arange(int(duration * sr)) / sr
    y = np.zeros_like(t)
    for n in range(1, 31):
        fn = n * f0 * np.sqrt(1 + B * n * n)
        if fn > sr / 2 * 0.9:
            break
        y += (1.0 / n) * np.exp(-t * (1.0 + 0.3 * n)) * np.sin(2 * np.pi * fn * t)
    y = y / np.max(np.abs(y)) * 0.5
    y += rng.normal(0, 1e-4, y.shape)
    lead = np.zeros(int(0.3 * sr))
    buf = io.BytesIO()
    sf.write(buf, np.concatenate([lead, y]), sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()


@pytest.fixture
def session_id(client):
    r = client.post("/api/sessions/", json={"name": "Test piano"})
    assert r.status_code == 200
    return r.json()["id"]


def upload(client, sid, note, data=None):
    return client.post(
        f"/api/{sid}/recordings/upload/{note}",
        files={"file": ("a.wav", data if data is not None else make_wav(), "audio/wav")},
    )
