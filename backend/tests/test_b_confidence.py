"""b_confidence: B from the partial fit is 'high' with >=6 partials, 'low' with 4-5, absent with <=3; Railsback carries it."""
import dataclasses

import pytest
import soundfile as sf

import engine.core as core
from engine.core import AnalysisEngine
from engine.railsback import railsback_solve
from evaluation import synth


@pytest.fixture(scope="module")
def wav(tmp_path_factory):
    y, _ = synth.synth_note(60, 0.0, 6e-4, noise_dbfs=-90.0)
    p = tmp_path_factory.mktemp("w") / "n.wav"
    sf.write(p, y, 44100, subtype="PCM_16")
    return str(p)


@pytest.mark.parametrize("n,conf,has_b", [(3, None, False), (4, "low", True), (5, "low", True), (6, "high", True), (12, "high", True)])
def test_partial_fit_b_confidence_follows_partial_count(monkeypatch, wav, n, conf, has_b):
    real = core.measure_pitch
    monkeypatch.setattr(core, "measure_pitch", lambda *a, **k: dataclasses.replace(real(*a, **k), n_partials=n))
    monkeypatch.setattr(core, "estimate_inharmonicity", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("PFD off")))
    monkeypatch.setattr(core, "measure_joint", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("NMF off")))
    na = AnalysisEngine().analyze_note(wav, 60)
    assert (na.B is not None) == has_b
    assert na.b_confidence == conf
    assert na.B_source == ("partial_fit" if has_b else None)
    assert na.B_fit is not None          # the raw fit value stays available for inspection


def test_railsback_carries_low_confidence_to_both_notes_of_an_octave_equation():
    B = {m: 5e-4 * 1.06 ** (m - 60) for m in range(48, 85)}
    conf = {m: "high" for m in B}
    conf[72] = "low"
    r = railsback_solve(B, b_confidence=conf)
    assert r.b_confidence[72] == "low" and r.b_confidence[60] == "high"
    assert set(r.low_confidence) == {60, 72, 84}       # equations 60-72 and 72-84 both use B(72)
    assert r.notes[72] == [{"code": "low_confidence_b", "min_partials": 4, "max_partials": 5}]
    # without confidence nothing changes in the numbers
    assert railsback_solve(B).deviations == pytest.approx(r.deviations)


def test_notes_without_b_are_extrapolated_and_marked():
    B = {m: 5e-4 * 1.06 ** (m - 60) for m in range(48, 85)}
    B.update({m: None for m in range(85, 97)})       # treble notes with <=3 partials -> no B
    r = railsback_solve(B)
    assert all(m in r.extrapolated for m in range(85, 97))
    assert all(r.notes[m] == [{"code": "beyond_data"}] for m in range(85, 97)) and all(m not in r.deviations for m in range(85, 97))


def test_engine_railsback_entry_reports_confidence():
    eng = AnalysisEngine()
    B = {m: 5e-4 * 1.06 ** (m - 60) for m in range(48, 85)}
    paths = {m: "unused.wav" for m in B}
    conf = {m: "high" for m in B}
    conf[60] = "low"
    res = eng.optimize_tuning_from_paths_railsback(paths, "railsback_pfd", B, {}, b_confidence=conf)
    assert res.info["b_confidence"][60] == "low"
    assert 60 in res.info["low_confidence"] and 48 in res.info["low_confidence"] and 72 in res.info["low_confidence"]
    nmf = eng.optimize_tuning_from_paths_railsback(paths, "railsback_nmf", {}, B, b_confidence=conf)
    assert nmf.info["b_confidence"] == {}        # NMF B has no partial count: confidence unknown, not claimed
