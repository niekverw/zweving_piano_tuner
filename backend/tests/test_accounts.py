"""Accounts, and the one rule: only a piano's user saves to it (app/access.py).  Limits on guessing: app/limits.py."""
import io
import os
import sys
import tempfile

import pytest
from fastapi.testclient import TestClient

from app import access, accounts, limits, storage, worker
from app.main import app
from app.models import AnalysisResult, LoginSession, PianoSession, Recording, StringTuning, TuningRun, User
from app.origin import PUBLIC_ORIGIN
from .conftest import make_wav, sign_in, take_path, upload

PASSWORD = "plum-7"


@pytest.fixture(autouse=True)
def no_jobs(monkeypatch):
    async def nothing(*args, **kwargs):
        pass
    monkeypatch.setattr("app.routers.recordings.analyze_recording_queued", nothing)
    monkeypatch.setattr("app.routers.analysis.run_tuning_optimization_queued", nothing)


@pytest.fixture
def cheap_hashing(monkeypatch):
    """For tests that are about who gets in, not about the work a try costs."""
    nobody = accounts._NOBODY.replace(f"${accounts.N}$", "$2$")
    monkeypatch.setattr(accounts, "_NOBODY", nobody)
    monkeypatch.setattr(accounts, "N", 2)


def browser(address="local", https=False):
    """A browser that is not signed in; `address` as nginx names it."""
    return TestClient(app, base_url=PUBLIC_ORIGIN if https else "http://testserver", headers={"X-Piano-Client": address})


def credentials(name="anna", password=PASSWORD):
    return {"username": name, "password": password}


def writes(rule):
    fill = {"session_id": "{sid}", "midi_note": 60, "string": "centre"}
    return [(m, path.format(**fill)) for (m, path), r in access.WRITES.items() if r == rule]


def test_every_writing_route_has_a_rule():
    """A new route that writes fails here until app/access.py says who may use it."""
    writing = {(m, r.path) for r in app.routes for m in (getattr(r, "methods", None) or ())
               if m not in ("GET", "HEAD", "OPTIONS")}
    assert writing == set(access.WRITES)


def test_only_the_user_of_a_piano_saves_to_it(client, db, session_id):
    assert upload(client, session_id, 60).status_code == 200
    assert client.put(f"/api/{session_id}/tuning-progress/60/centre", json={"cents": 0.0}).status_code == 200
    db.add(TuningRun(session_id=session_id, algorithm="entropy", status="done"))
    db.add(PianoSession(name="nobody's", key_min=21, key_max=108))
    db.commit()
    nobodys = db.query(PianoSession).filter(PianoSession.user_id.is_(None)).one().id

    def state():
        db.expire_all()
        rows = [(r.__tablename__, {c.name: getattr(r, c.name) for c in r.__table__.columns})
                for model in (PianoSession, Recording, AnalysisResult, TuningRun, StringTuning)
                for r in db.query(model).order_by(*model.__table__.primary_key)]
        return rows, take_path(session_id, 60).read_bytes()

    other, stranger = browser(), browser()
    sign_in(other, "other")
    before = state()
    assert len(writes("owner")) == 8
    for who, expected in ((stranger, 401), (other, 403)):
        for method, path in writes("owner"):
            for sid in (session_id, f"0{session_id}", nobodys):
                url = path.replace("{sid}", str(sid))
                kwargs = ({"files": {"file": ("a.wav", make_wav(), "audio/wav")}} if "upload" in url
                          else {"json": {"name": "taken over", "cents": 1.0, "tune_to": "equal_temperament", "stretch": "wide"}})
                r = who.request(method, url, **kwargs)
                assert r.status_code == expected, (method, url, r.text)
        for sid in (f"{session_id}.0", f"%20{session_id}", f"+{session_id}", "1_0"):
            assert who.patch(f"/api/sessions/{sid}", json={"name": "x"}).status_code in (401, 404), sid
        # asking for a curve is open to everyone and stores nothing (test_trying.py)
        assert who.post(f"/api/{session_id}/analysis/tuning-run", json={"algorithm": "entropy"}).status_code == 200
    assert state() == before
    assert stranger.post("/api/sessions/", json={"name": "p"}).status_code == 401
    assert client.patch(f"/api/sessions/{nobodys}", json={"name": "x"}).status_code == 403    # nobody's: not even yours

    for who, mine in ((client, True), (other, False), (stranger, False)):
        shown = who.get(f"/api/sessions/{session_id}").json()
        assert (shown["mine"], shown["username"]) == (mine, "maker")
        assert [(p["mine"], p["username"]) for p in who.get("/api/sessions/").json()] == [(False, None), (mine, "maker")]
        assert who.get(f"/api/{session_id}/recordings/wav/60").status_code == 200    # look and listen


def test_sign_up_in_out_and_the_cookie(db, cheap_hashing):
    for https, name in ((False, "piano-session"), (True, "__Host-piano-session")):
        c = browser(https=https)
        who = credentials(f"anna{int(https)}")
        r = c.post("/api/account", json=who)
        assert r.status_code == 200, r.text
        cookie = next(h for h in r.headers.get_list("set-cookie") if h.startswith(name + "="))
        for flag in ("HttpOnly", "SameSite=lax", "Path=/"):
            assert flag in cookie
        assert ("Secure" in cookie) == https and "Domain" not in cookie
        assert c.get("/api/me").json() == {"username": who["username"]}
        token = c.cookies[name]
        assert token not in [t for (t,) in db.query(LoginSession.token_hash)]      # only its hash is kept

        # a new session at every sign-in, and the one the browser came with ends
        assert c.post("/api/login", json={**who, "username": who["username"].upper()}).status_code == 200
        assert c.cookies[name] != token
        assert browser(https=https).get("/api/me", headers={"Cookie": f"{name}={token}"}).json() == {"username": None}

        token = c.cookies[name]
        assert c.delete("/api/login").status_code == 200
        assert c.get("/api/me", headers={"Cookie": f"{name}={token}"}).json() == {"username": None}
    assert PASSWORD not in db.query(User).first().password_hash
    assert browser().post("/api/account", json=credentials("Anna0")).status_code == 409
    for bad in (credentials("a b"), credentials("ab"), credentials("carl", "five5"), credentials("carl", "x" * 129)):
        assert browser().post("/api/account", json=bad).status_code == 422, bad


def test_a_cookie_another_subdomain_set_is_not_read(cheap_hashing):
    """example.com can set `piano-session` for all its subdomains, never a __Host- cookie."""
    c = browser()
    assert c.post("/api/account", json=credentials()).status_code == 200
    token = c.cookies["piano-session"]
    at_https = browser(https=True)
    assert at_https.get("/api/me", headers={"Cookie": f"piano-session={token}"}).json() == {"username": None}
    assert at_https.get("/api/me", headers={"Cookie": f"__Host-piano-session={token}"}).json() == {"username": "anna"}


def test_password_change(cheap_hashing):
    anna, elsewhere = browser(), browser()
    assert anna.post("/api/account", json=credentials()).status_code == 200
    assert elsewhere.post("/api/login", json=credentials()).status_code == 200
    change = {"current_password": PASSWORD, "new_password": "another one"}
    assert anna.put("/api/account/password", json={**change, "current_password": "wrong1"}).status_code == 403
    assert anna.put("/api/account/password", json=change).status_code == 200
    assert elsewhere.get("/api/me").json() == {"username": None}
    assert anna.get("/api/me").json() == {"username": "anna"}
    assert browser().post("/api/login", json=credentials()).status_code == 401


def test_an_unknown_user_answers_like_a_wrong_password(monkeypatch):
    assert browser().post("/api/account", json=credentials()).status_code == 200
    hashed, real = [], accounts._scrypt
    monkeypatch.setattr(accounts, "_scrypt", lambda *a: hashed.append(a[2:]) or real(*a))
    wrong = browser().post("/api/login", json=credentials(password="wrong1"))
    unknown = browser().post("/api/login", json=credentials("nobody", "wrong1"))
    assert (wrong.status_code, wrong.json()) == (unknown.status_code, unknown.json()) == (401, wrong.json())
    assert hashed == [(accounts.N, accounts.R, accounts.P)] * 2     # the same work


def test_guessing_a_short_password_is_not_practical_and_its_user_still_gets_in(monkeypatch, cheap_hashing):
    """Common passwords of 6 letters against one account, each from an address of its own."""
    at_home = browser("198.51.100.7")
    assert at_home.post("/api/account", json=credentials(password="qwerty")).status_code == 200
    common = [f"pass{i:02d}" for i in range(39)] + ["qwerty"]
    answers = [browser(f"203.0.{i // 250}.{i % 250 + 1}").post("/api/login", json=credentials(password=p)).status_code
               for i, p in enumerate(common)]
    assert answers.count(401) == 10 and answers.count(429) == 30        # the right one, last, was not looked at
    # the browser that signed in before, and the local port
    assert at_home.post("/api/login", json=credentials(password="qwerty")).status_code == 200
    assert browser().post("/api/login", json=credentials(password="qwerty")).status_code == 200
    assert browser("192.0.2.1").post("/api/login", json=credentials(password="qwerty")).status_code == 429

    # 10 an hour and 30 a day: a list of 1000 takes over a month
    now = limits.time.monotonic()
    looked_at = 0
    for hour in range(1, 24):
        monkeypatch.setattr(limits.time, "monotonic", lambda: now + hour * 3601)
        looked_at += sum(browser(f"203.0.9.{hour * 11 + i}").post(
            "/api/login", json=credentials(password="nope00")).status_code == 401 for i in range(11))
    assert looked_at == 20      # with the first hour's 10: 30 that day


def test_one_address_is_stopped_whatever_the_name(cheap_hashing):
    one = browser("2001:db8:1:2::1")
    assert [one.post("/api/login", json=credentials(f"user{i}", "wrong1")).status_code for i in range(11)] == [401] * 10 + [429]
    # the same /64 is the same client; another is not
    assert browser("2001:db8:1:2:ffff::9").post("/api/login", json=credentials()).status_code == 429
    assert browser("2001:db8:9:2::1").post("/api/login", json=credentials()).status_code == 401
    # right passwords are not counted
    good = browser("192.0.2.3")
    assert good.post("/api/account", json=credentials()).status_code == 200
    assert {good.post("/api/login", json=credentials()).status_code for _ in range(15)} == {200}


def test_sign_ups_and_pianos_are_limited(monkeypatch, client, cheap_hashing):
    one = browser("192.0.2.9")
    assert [one.post("/api/account", json=credentials(f"user{i}")).status_code for i in range(6)] == [200] * 5 + [429]
    monkeypatch.setattr(limits, "MAX_PIANOS_PER_USER", 1)
    assert client.post("/api/sessions/", json={"name": "a"}).status_code == 200
    assert client.post("/api/sessions/", json={"name": "b"}).status_code == 507


def test_the_command_line(db, client, monkeypatch, capsys, cheap_hashing):
    monkeypatch.setattr(sys, "stdin", io.StringIO("abc def\n"))
    accounts.main(["add-user", "Bert"])
    db.add(PianoSession(name="old"))
    db.commit()
    accounts.main(["give-pianos", "bert"])
    assert "1 pianos given" in capsys.readouterr().out
    c = browser()
    assert c.post("/api/login", json=credentials("bert", "abc def")).status_code == 200
    assert c.get("/api/sessions/").json()[0]["mine"]
    accounts.main(["reset-password", "bert"])
    new = capsys.readouterr().out.split()[-1]
    assert c.get("/api/me").json() == {"username": None}
    assert c.post("/api/login", json=credentials("bert", new)).status_code == 200
    for bad in (["add-user", "bert"], ["reset-password", "nobody"], ["nonsense", "bert"]):
        with pytest.raises(SystemExit):
            accounts.main(bad)
