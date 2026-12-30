"""The typed per-note account of a tuning run (`notes`, `cri_results`) built from the stored JSON."""
import pytest

from app.models import TuningRun
from .conftest import make_piano_tone, upload
from engine import tuning_report as tr
from engine.methods import METHODS
from engine.tuning_report import reason, reason_text


def stored_run(client, db, sid, per_note, algorithm="cri"):
    run = TuningRun(session_id=sid, algorithm=algorithm, status="done", deviations_json={"60": 0.0},
                    per_note_analysis_json=per_note)
    db.add(run)
    db.commit()
    r = client.get(f"/api/{sid}/analysis/tuning-runs/{run.id}")
    assert r.status_code == 200, r.text
    listed = next(x for x in client.get(f"/api/{sid}/analysis/tuning-runs").json() if x["id"] == run.id)
    assert listed["notes"] == r.json()["notes"] and not {"cri_results", "settings_json"} & set(listed)     # those with the one run
    return r.json()


@pytest.mark.parametrize("per_note", [
    None, {}, {"_notes": {}}, {"_notes": None}, {"_notes": [1]},
    {"_notes": {"x": {"status": "used"}, "60": "used", "61": {"status": "gone"}, "62": {}}, "63": 5, "seed": {"f0_mat": 1.0}},
])
def test_rows_without_a_usable_account_give_empty_not_an_error(client, db, session_id, per_note):
    body = stored_run(client, db, session_id, per_note)
    assert body["notes"] == {} and body["cri_results"] == {}
    assert "per_note_analysis_json" not in body                # read from the row, not sent


def test_an_old_cri_row_without_notes_or_settings_keeps_its_measurements(client, db, session_id):
    body = stored_run(client, db, session_id, {"60": {"f0_mat": 261.5, "B_mat": 4e-4}})
    assert body["notes"] == {} and body["settings_json"] is None
    assert body["cri_results"] == {"60": {"f0_mat": 261.5, "B_mat": 4e-4, "B_stored": None, "partials": None}}


def test_cri_results_show_a_stored_B_as_stored_and_nothing_unmeasured_as_zero(client, db, session_id):
    body = stored_run(client, db, session_id, {
        "60": {"f0_mat": 261.5, "B_mat": 4e-4, "partials": 9},
        "61": {"f0_mat": None, "B_mat": 3e-4, "partials": 0},
        "62": {"f0_mat": None, "B_mat": None, "partials": 0},
    })
    assert body["cri_results"] == {
        "60": {"f0_mat": 261.5, "B_mat": 4e-4, "B_stored": None, "partials": 9},
        "61": {"f0_mat": None, "B_mat": None, "B_stored": 3e-4, "partials": None},
        "62": {"f0_mat": None, "B_mat": None, "B_stored": None, "partials": None},
    }


def test_a_stored_entry_becomes_a_typed_account(client, db, session_id):
    body = stored_run(client, db, session_id, {"_notes": {
        "60": {"status": "used", "reasons": [], "has_deviation": True, "B": 3.1e-4, "model_B": 2.9e-4, "b_resid_ln": 0.07,
               "b_anomaly": False, "at_limit": True, "low_confidence": True},
        "61": {"status": "excluded", "reasons": [reason("mat_b_implausible", B=0.02), reason("no_b_available")], "has_deviation": False},
    }}, "modelled_b")
    assert body["notes"]["60"] == {"status": "used", "has_deviation": True, "reasons": [], "doubtful": None, "at_limit": True,
                                   "low_confidence": True, "B": 3.1e-4, "model_B": 2.9e-4, "b_resid_ln": 0.07, "b_anomaly": False}
    assert body["notes"]["61"] == {
        "status": "excluded", "has_deviation": False, "doubtful": None, "at_limit": False, "low_confidence": False,
        "reasons": [{"code": "mat_b_implausible", "text": "measured stiffness (B) hardly possible (0.0200)"}, {"code": "no_b_available", "text": "no stiffness measured earlier"}],
        "B": None, "model_B": None, "b_resid_ln": None, "b_anomaly": None}


def test_a_stored_text_without_a_code_is_shown_as_it_is(client, db, session_id):
    body = stored_run(client, db, session_id, {"_notes": {
        "60": {"status": "excluded", "reason": "words from an older engine", "has_deviation": False},
        "61": {"status": "used", "reason": "", "has_deviation": True}}})
    assert body["notes"]["60"]["reasons"] == [{"code": "other", "text": "words from an older engine"}]
    assert body["notes"]["61"]["reasons"] == []


VALUES = {
    "below_stiffness": dict(keys=6),
    "after_hole": dict(keys=18),
    "low_confidence_b": dict(min_partials=4, max_partials=5),
    "own_b_implausible": dict(values={"pfd": 0.031, "nmf": 0.04}),
    "own_b_outlier": dict(B=0.0021, neighbours_B=0.00088, ratio=2.39),
    "b_anomaly": dict(ratio=1.8, limit=1.5),
    "mat_b_implausible": dict(B=-1.2e-4),
    "intervals_disagree": dict(cents=57.4),
}


def test_every_code_has_words_with_its_values():
    texts = {c: reason_text(reason(c, **VALUES.get(c, {}))) for c in tr.REASON_CODES if c != "other"}
    assert all(texts.values()) and not any("{" in t for t in texts.values())
    assert texts["low_confidence_b"] == "based on an uncertain stiffness (4-5 partials)"
    assert texts["own_b_implausible"] == "stiffness (B) hardly possible, so not used (PFD 0.0310, NMF 0.0400)"
    assert texts["own_b_outlier"] == "stiffness (B) 0.00210 not used: 2.4 times what its neighbors suggest (0.000880)"
    assert texts["b_anomaly"] == "measured well, but its stiffness is 1.80 times this piano's line (limit 1.50 times apart): the string may really differ"
    assert texts["mat_b_implausible"] == "measured stiffness (B) hardly possible (-0.000120)"
    assert texts["intervals_disagree"] == "its intervals disagree by 57 cents"
    with pytest.raises(KeyError):
        reason("no such code")


def test_every_method_gives_accounts_with_known_reasons(client, session_id):
    """The API can put every reason the methods store into words, and a flagged note says so."""
    for i, m in enumerate((45, 57, 69, 76, 81, 93)):
        f0 = 440 * 2 ** ((m - 69) / 12)
        assert upload(client, session_id, m, make_piano_tone(f0=f0, B=2e-4 * 2 ** ((m - 60) / 12), duration=2.0)).status_code == 200
    from app.database import SessionLocal
    from app.models import Recording
    d = SessionLocal()
    rec = d.query(Recording).filter_by(session_id=session_id, midi_note=76).one()
    rec.status, rec.analysis_result.error_message = "suspect", "noisy"
    d.commit()
    d.close()
    for alg in METHODS:
        if alg == "modelled_b":                          # needs more notes: test_modelled_b.py
            continue
        run = client.post(f"/api/{session_id}/analysis/tuning-run", json={"algorithm": alg}).json()
        body = client.get(f"/api/{session_id}/analysis/tuning-runs/{run['id']}").json()
        assert body["status"] == "done", (alg, body["error_message"])
        notes = body["notes"]
        assert set(notes) == {"45", "57", "69", "76", "81", "93"}, alg
        codes = [r["code"] for n in notes.values() for r in n["reasons"]]
        assert "other" not in codes, (alg, notes)
        assert notes["76"]["doubtful"] == "noisy"
        for n in notes.values():
            assert "doubtful_recording" not in [r["code"] for r in n["reasons"]] or n["doubtful"]
        assert bool(body["cri_results"]) == (alg == "cri")
