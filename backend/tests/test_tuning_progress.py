"""Guided tuning storage: the four endpoints, the string borders and what keeps or removes a mark."""
import pytest
import sqlalchemy as sa

from app.models import StringTuning
from .conftest import upload
from .test_api import mock_analysis  # noqa: F401  (a fixture: these tests are about marks, not analysis)

READING = {"cents": -0.4, "target_cents": 1.25, "target_method": "cri", "target_profile": "default",
           "one_estimate": False}


def url(sid, note=None, string=None):
    return f"/api/{sid}/tuning-progress" + (f"/{note}/{string}" if note is not None else "")


def marks(client, sid):
    r = client.get(url(sid))
    assert r.status_code == 200
    return r.json()


def test_mark_list_remark_unmark(client, session_id):
    assert marks(client, session_id) == []
    r = client.put(url(session_id, 53, "left"), json={**READING, "beat_hz": 0.3})    # an older page still sends it
    assert r.status_code == 200
    first = r.json()
    assert "beat_hz" not in first
    assert {k: first[k] for k in READING} == READING
    assert (first["session_id"], first["midi_note"], first["string"]) == (session_id, 53, "left")
    client.put(url(session_id, 53, "right"), json={"cents": 1.5})
    client.put(url(session_id, 40, "centre"), json={"cents": 2})
    assert [(m["midi_note"], m["string"]) for m in marks(client, session_id)] == [(40, "centre"), (53, "left"), (53, "right")]

    again = client.put(url(session_id, 53, "left"), json={"cents": None}).json()      # replaces the whole mark
    assert {k: again[k] for k in READING} == dict.fromkeys(READING)
    assert again["tuned_at"] >= first["tuned_at"] and len(marks(client, session_id)) == 3

    assert client.delete(url(session_id, 53, "left")).status_code == 200
    assert client.delete(url(session_id, 53, "left")).status_code == 404
    assert len(marks(client, session_id)) == 2
    assert client.delete(url(session_id)).status_code == 200
    assert marks(client, session_id) == []
    assert client.delete(url(session_id)).status_code == 200                           # nothing left is fine


def test_zero_cents_is_not_null(client, session_id):
    client.put(url(session_id, 53, "left"), json={"cents": 0.0, "target_cents": 0.0})
    client.put(url(session_id, 53, "right"), json={"cents": None})
    text = client.get(url(session_id)).text
    assert '"cents":0.0' in text and '"cents":null' in text
    zero, unread = marks(client, session_id)
    assert zero["cents"] == 0.0 and zero["cents"] is not None and unread["cents"] is None


@pytest.mark.parametrize("body", [
    "{}", '{"target_cents": 1}', '{"cents": NaN}', '{"cents": Infinity}', '{"cents": "flat"}',
    '{"cents": 1, "target_method": "%s"}' % ("x" * 65),
])
def test_bad_bodies(client, session_id, body):
    r = client.put(url(session_id, 53, "left"), content=body, headers={"content-type": "application/json"})
    assert r.status_code == 422
    assert marks(client, session_id) == []


def test_bad_paths(client, session_id):
    body = {"cents": 1.0}
    assert client.put(url(session_id, 53, "middle"), json=body).status_code == 422
    assert client.put(url(session_id, 20, "left"), json=body).status_code == 422
    assert client.put(url(999, 53, "left"), json=body).status_code == 404
    assert client.get(url(999)).status_code == 404
    assert client.delete(url(999)).status_code == 404
    assert client.delete(url(999, 53, "left")).status_code == 404
    client.patch(f"/api/sessions/{session_id}", json={"key_min": 40, "key_max": 90})
    assert client.put(url(session_id, 39, "centre"), json=body).status_code == 422
    assert client.put(url(session_id, 91, "centre"), json=body).status_code == 422


def test_recordings_borders_and_range_changes_keep_marks(client, session_id, mock_analysis):
    upload(client, session_id, 60)
    client.put(url(session_id, 60, "left"), json=READING)
    before = marks(client, session_id)
    upload(client, session_id, 60)                                                     # recorded again
    client.patch(f"/api/sessions/{session_id}", json={"single_string_max": 70, "double_string_max": 70, "key_min": 65})
    assert marks(client, session_id) == before
    assert [r["midi_note"] for r in client.get(f"/api/{session_id}/recordings").json()] == [60]     # outside the keys: kept
    assert client.delete(f"/api/sessions/{session_id}/recordings").status_code == 200
    assert marks(client, session_id) == before
    assert client.delete(url(session_id, 60, "left")).status_code == 200              # outside the keys: still removable


def test_deleting_a_piano_removes_its_marks(client, session_id, db):
    other = client.post("/api/sessions/", json={"name": "Other"}).json()["id"]
    for sid in (session_id, other):
        client.put(url(sid, 53, "left"), json=READING)
    assert client.delete(f"/api/sessions/{session_id}").status_code == 200
    assert [m.session_id for m in db.query(StringTuning).all()] == [other]
    db.execute(sa.text("DELETE FROM pianotuner_sessions"))                             # the database cascades too
    db.commit()
    assert db.query(StringTuning).count() == 0


def borders(client, sid):
    s = client.get(f"/api/sessions/{sid}").json()
    return s["single_string_max"], s["double_string_max"]


@pytest.mark.parametrize("single,double", [
    (28, 44),       # usual
    (20, 44),       # no single strings
    (28, 28),       # no two-string notes
    (28, 108),      # no three-string notes
    (20, 20), (108, 108), (20, 108),     # one string count throughout: three, one, two
    (None, 44), (28, None), (None, None),
])
def test_borders_that_fit(client, session_id, single, double):
    r = client.patch(f"/api/sessions/{session_id}", json={"single_string_max": single, "double_string_max": double})
    assert r.status_code == 200, r.text
    assert borders(client, session_id) == (single, double)


@pytest.mark.parametrize("change", [
    {"single_string_max": 19}, {"single_string_max": 109}, {"double_string_max": 109}, {"double_string_max": 19},
    {"single_string_max": 45, "double_string_max": 44}, {"single_string_max": 28.5},
])
def test_borders_that_do_not_fit(client, session_id, change):
    assert client.patch(f"/api/sessions/{session_id}", json=change).status_code == 422
    assert borders(client, session_id) == (None, None)


def test_borders_against_the_range_and_each_other(client, session_id):
    patch = lambda body: client.patch(f"/api/sessions/{session_id}", json=body).status_code
    assert patch({"single_string_max": 30}) == 200
    assert patch({"double_string_max": 29}) == 422                  # below the stored single border
    assert patch({"key_min": 40, "key_max": 90, "single_string_max": 39, "double_string_max": 90}) == 200
    assert patch({"double_string_max": 91}) == 422                  # the piano's range, not the 88 keys
    # the range alone changes: stored borders stay, fitting or not, and other edits still work
    assert patch({"key_min": 50, "key_max": 80}) == 200
    assert borders(client, session_id) == (39, 90)
    assert patch({"name": "Renamed"}) == 200
    assert patch({"single_string_max": 49}) == 422                  # the other stored border no longer fits
    assert patch({"single_string_max": 49, "double_string_max": 60}) == 200
