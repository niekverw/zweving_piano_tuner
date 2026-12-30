"""settings.tuning.exclude_doubtful: notes whose recording is 'suspect' feed no curve; every run says what happened."""
from collections import Counter
import pytest

from engine.core import AnalysisEngine
from engine.settings import DEFAULT_SETTINGS
from engine.tuning_report import note_provenance, reason

B = {m: 5e-4 * 1.05 ** (m - 60) for m in range(48, 85)}
PATHS = {m: "x.wav" for m in B}
DOUBT = {70: "pitch_agreement 63 cents vs pYIN", 71: "level -80 dBFS"}
eng = AnalysisEngine()


def rb(settings=DEFAULT_SETTINGS, doubtful=DOUBT, b=B):
    return eng.optimize_tuning_from_paths_railsback(PATHS, "railsback_pfd", b, {}, settings=settings, doubtful=doubtful)


def test_default_is_on_and_in_the_hash():
    assert DEFAULT_SETTINGS.tuning.exclude_doubtful is True
    off = DEFAULT_SETTINGS.with_overrides({"tuning.exclude_doubtful": False})
    assert off.method_hash("railsback_best") != DEFAULT_SETTINGS.method_hash("railsback_best")
    assert off.measurement_hash() == DEFAULT_SETTINGS.measurement_hash()      # measurement cache unaffected


def test_railsback_excluded_notes_feed_nothing():
    wild = dict(B)
    wild[70] = wild[70] * 20               # a doubtful note with an absurd B
    r_on = rb(b=wild)
    clean = dict(B)
    r_clean = rb(b=clean)
    # with the doubtful notes excluded, their B has no influence at all
    assert {m: r_on.deviations[m] for m in B if m not in DOUBT} == pytest.approx(
        {m: r_clean.deviations[m] for m in B if m not in DOUBT})
    assert r_on.excluded == [70, 71] and 70 not in r_on.used and 70 in r_on.filled
    assert r_on.notes[70] == [reason("doubtful_recording")]
    off = DEFAULT_SETTINGS.with_overrides({"tuning.exclude_doubtful": False})
    r_off = rb(settings=off, b=wild)
    assert r_off.excluded == [] and 70 in r_off.used
    assert abs(r_off.deviations[58] - r_clean.deviations[58]) > 0.1          # the wild B bends the curve when kept


def test_provenance_statuses_and_shape():
    B2 = dict(B)
    for m in range(80, 85):
        B2[m] = None                                   # no B above 79: no octave equation, RB-02 gives no value
    r = rb(b=B2)
    prov = note_provenance(r, sorted(PATHS), DOUBT)
    assert prov[70]["status"] == "excluded" and prov[70]["doubtful"].startswith("pitch_agreement")
    assert prov[60]["status"] == "used" and "doubtful" not in prov[60]
    assert all(prov[m]["status"] == "not_measured" and not prov[m]["has_deviation"] for m in range(82, 85))
    assert all(set(d) >= {"status", "reasons", "has_deviation"} for d in prov.values())
    s = Counter(d["status"] for d in prov.values())
    assert sum(s.values()) == len(PATHS) and s["excluded"] == 2 and s["not_measured"] >= 3


def test_cri_only_reports_doubtful():
    r = type("R", (), dict(deviations={60: 0.0, 61: 1.0}, excluded=[], filled=[], at_limit=[], notes={}, info={}))()
    prov = note_provenance(r, [60, 61], {61: "flagged"})
    assert prov[61]["status"] == "used" and prov[61]["doubtful"] == "flagged"


def test_worker_stores_the_per_note_account(client, db):
    from app import worker
    from app.models import AnalysisResult, PianoSession, Recording, TuningRun
    sess = PianoSession(name="t"); db.add(sess); db.commit()
    for m in range(60, 80):
        rec = Recording(session_id=sess.id, midi_note=m, wav_path=f"/nonexistent/{m}.wav",
                        status="suspect" if m == 66 else "done")
        db.add(rec); db.commit()
        db.add(AnalysisResult(recording_id=rec.id, B=5e-4 * 1.06 ** (m - 60), cents_deviation=0.0, algorithm_f0="partial_series_fit",
                              algorithm_B="pfd+joint_nmf", error_message="strongest partial 12 dB" if m == 66 else None))
    run = TuningRun(session_id=sess.id, algorithm="railsback_pfd", status="pending"); db.add(run); db.commit()
    worker.run_tuning_optimization(run.id, sess.id)
    db.expire_all()
    run = db.query(TuningRun).one()
    assert run.status == "done", run.error_message
    notes = run.per_note_analysis_json["_notes"]
    assert notes["66"]["status"] == "excluded" and "strongest partial" in notes["66"]["doubtful"]
    assert notes["60"]["status"] == "used" and notes["79"]["status"] in ("used", "extrapolated")
    assert "66" in run.deviations_json                    # Railsback still gives the key a (smooth) value


def test_a_curve_with_only_its_starting_point_fails(client, db):
    """A whole piano that was doubted left railsback with A4 = 0 as its "curve"."""
    from app import worker
    from app.models import AnalysisResult, PianoSession, Recording
    sess = PianoSession(name="t"); db.add(sess); db.flush()
    for m in range(60, 90):
        db.add(Recording(session_id=sess.id, midi_note=m, wav_path=f"/nonexistent/{m}.wav", status="suspect",
                         analysis_result=AnalysisResult(B=5e-4, error_message="odd")))
    db.commit()
    out = worker.compute_curve(sess.id, "railsback_pfd", None)
    assert out["status"] == "failed" and "Not enough notes yet" in out["error_message"]
