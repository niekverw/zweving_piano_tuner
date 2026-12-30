"""A private piano does not exist for anyone but its user (app/access.py)."""
import pytest
from fastapi.routing import APIRoute

from app import trials
from app.main import app
from app.models import AnalysisResult, PianoSession, Recording, TuningRun
from .conftest import make_wav, sign_in, upload
from .test_accounts import browser

MISSING = 999_999
# Routes without a piano in their path.  Before adding one here: if its answer says anything about pianos, it must
# leave out those the person may not know of (access.visible), with a test below.
NO_PIANO = {"/api/health", "/api/me", "/api/account", "/api/account/password", "/api/login", "/api/methods",
            "/api/profiles", "/api/profiles/{name}", "/api/try/{midi_note}", "/api/sessions/"}


def routes():
    """Every route but FastAPI's own /openapi.json."""
    found = [r for r in app.routes if getattr(r, "path", None) != "/openapi.json"]
    assert all(isinstance(r, APIRoute) for r in found)      # nothing mounted that the guard would not see
    return [(m, r.path) for r in found for m in r.methods]


@pytest.fixture
def private(client, db, session_id, monkeypatch):
    """A piano with one of everything, private since.  Gives its id and its runs: a stored one, and one that somebody
    else tried while it was public."""
    async def nothing(*args, **kwargs):
        pass
    monkeypatch.setattr("app.routers.recordings.analyze_recording_queued", nothing)
    monkeypatch.setattr("app.routers.analysis.run_tuning_optimization_queued", nothing)
    monkeypatch.setattr(trials, "compute_curve", lambda *a: {"status": "done", "deviations_json": {"60": 1.5}})
    assert upload(client, session_id, 60).status_code == 200
    rec = db.query(Recording).one()
    rec.status = "done"
    db.add(AnalysisResult(recording_id=rec.id, f0_hz=261.6))
    tried = browser().post(f"/api/{session_id}/analysis/tuning-run", json={"algorithm": "entropy"}).json()["id"]
    assert tried < 0
    run = TuningRun(session_id=session_id, algorithm="cri", status="done", deviations_json={"60": 1.0})
    db.add(run)
    db.commit()
    assert client.put(f"/api/{session_id}/tuning-progress/60/centre", json={"cents": 0.0}).status_code == 200
    assert client.patch(f"/api/sessions/{session_id}", json={"private": True}).json()["private"] is True
    return session_id, (run.id, tried)


def asked(method, path, sid, run_id, good):
    """A request as the app sends it, or one with everything but the piano wrong."""
    url = path.format(session_id=sid, midi_note=60 if good else "x", string="centre" if good else "x", run_id=run_id)
    if method == "GET":
        return url, {}
    if "upload" in path:
        return url, {"files": {"file": ("a.wav", make_wav() if good else b"junk", "audio/wav")}}
    return url, {"json": {"name": "taken", "cents": 1.0, "algorithm": "entropy"} if good else {"name": None, "cents": "x"}}


def test_every_route_answers_as_if_a_private_piano_is_not_there(client, db, private):
    sid, runs = private
    other = browser()
    sign_in(other, "other")
    # a route as somebody could add it, that checks nothing itself
    app.add_api_route("/api/{session_id}/new", lambda session_id: {"id": session_id}, methods=["GET"])
    try:
        about_a_piano = {(m, p) for m, p in routes() if "{session_id}" in p}
        assert {p for _, p in routes()} - {p for _, p in about_a_piano} == NO_PIANO
        assert len(about_a_piano) > 15

        def answer(who, method, path, run_id, piano, good):
            url, kwargs = asked(method, path, piano, run_id, good)
            r = who.request(method, url, **kwargs)
            assert "private" in r.headers["cache-control"], (method, url)
            return r.status_code, r.content, dict(r.headers)

        for method, path in sorted(about_a_piano):
            for run_id in runs if "{run_id}" in path else (0,):
                for who in (browser(), other):
                    for good in (True, False):
                        missing = answer(who, method, path, run_id, MISSING, good)
                        assert missing[0] in (401, 404), (method, path)
                        for written in (sid, f"0{sid}", f"{sid}.0", f"+{sid}", f"%20{sid}"):
                            assert answer(who, method, path, run_id, written, good) == missing, (method, path, written)
                if method == "GET":     # there was something to hide
                    assert answer(client, method, path, run_id, sid, True)[0] == 200, path
    finally:
        app.router.routes.pop()
    assert other.patch(f"/api/sessions/{sid}", json={"name": "x"}).status_code == 404      # on a public one: 403
    db.expire_all()
    assert db.query(PianoSession).one().name == "Test piano" and db.query(Recording).count() == 1


def test_the_list_has_a_private_piano_only_for_its_user(client, db, private):
    public = client.post("/api/sessions/", json={"name": "for all"}).json()
    assert public["private"] is False
    db.add(PianoSession(name="nobody's", private=True))     # its account was deleted
    db.commit()
    other = browser()
    sign_in(other, "other")
    for who, names in ((client, {"Test piano": True, "for all": False}), (other, {"for all": False}),
                       (browser(), {"for all": False})):
        r = who.get("/api/sessions/")
        assert {p["name"]: p["private"] for p in r.json()} == names
        assert r.headers["cache-control"] == "private, no-store"


def test_private_goes_on_and_off(client):
    made = client.post("/api/sessions/", json={"name": "p", "private": True}).json()
    url = f"/api/sessions/{made['id']}"
    assert made["private"] is True and client.get(url).json()["name"] == "p"
    assert browser().get(url).status_code == 404
    assert client.patch(url, json={"name": "q"}).json()["private"] is True      # stays when it is not named
    assert client.patch(url, json={"private": None}).status_code == 422
    assert client.patch(url, json={"private": False}).status_code == 200
    assert browser().get(url).json()["name"] == "q"
