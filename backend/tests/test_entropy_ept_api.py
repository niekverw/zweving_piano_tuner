"""API path of the entropy methods through the worker with real (synthetic) WAV files."""

import pytest

from .conftest import make_piano_tone


def _session_with_tones(db, tmp_path, notes, suspect=()):
    from app.models import AnalysisResult, PianoSession, Recording
    sess = PianoSession(name="ept"); db.add(sess); db.commit()
    for m in notes:
        f0 = 440.0 * 2 ** ((m - 69) / 12)
        B = 4e-4 * 2 ** ((m - 60) / 12)
        p = tmp_path / f"n{m}.wav"
        p.write_bytes(make_piano_tone(f0=f0, B=B, duration=2.0))
        rec = Recording(session_id=sess.id, midi_note=m, wav_path=str(p), status="suspect" if m in suspect else "done")
        db.add(rec); db.commit()
        db.add(AnalysisResult(recording_id=rec.id, B=B, B_joint=None, cents_deviation=0.0, algorithm_f0="partial_series_fit",
                              algorithm_B="pfd", error_message="odd" if m in suspect else None))
    db.commit()
    return sess


@pytest.mark.parametrize("algorithm", ["entropy_ept", "entropy"])
def test_entropy_methods_through_the_worker(client, db, tmp_path, algorithm):
    from app import worker
    from app.models import TuningRun
    sess = _session_with_tones(db, tmp_path, range(57, 73), suspect=(70,))
    run = TuningRun(session_id=sess.id, algorithm=algorithm, status="pending"); db.add(run); db.commit()
    worker.run_tuning_optimization(run.id, sess.id)
    db.expire_all()
    run = db.query(TuningRun).one()
    assert run.status == "done", run.error_message
    dev = run.per_note_analysis_json["_notes"]
    assert run.deviations_json["69"] == 0 and dev["60"]["status"] == "used"
    if algorithm == "entropy_ept":                       # the program measures every recording itself
        assert "70" in run.deviations_json and dev["70"]["doubtful"] == "odd"
    else:                                                # the paper's method rests on our pitch: the doubtful note is left out
        assert "70" not in run.deviations_json and dev["70"]["status"] == "excluded"
        assert dev["70"]["reasons"] == [{"code": "doubtful_recording"}]
    assert all(abs(v) <= 100 for v in run.deviations_json.values())
