"""The pitch estimator depends on the signal, not on its level: scaling by -20 and +6 dB (floating point, no new
quantisation) must give the same f0 and B within 0.1 cent / 1 %.  (A 16-bit re-quantisation of a quiet copy adds real
noise and can move a bass f0 by a few tenths of a cent; that is the signal changing, not the estimator.)"""

import pytest
import soundfile as sf

from engine.core import AnalysisEngine
from engine.pitch import measure_pitch
from engine.settings import DEFAULT_SETTINGS
from evaluation import golden, synth

GAINS_DB = (-20, 6)                       # the two extremes; the reference is 0 dB
MS = DEFAULT_SETTINGS.measurement


ENDS = [golden.SIGNALS[0], golden.SIGNALS[-1]]          # the low bass and the noisy treble


@pytest.mark.parametrize("sig", ENDS, ids=[s[0] for s in ENDS])
def test_measure_pitch_is_level_invariant_on_the_golden_signals(sig):
    name, midi, *_ = sig
    x, sr = sf.read(golden.GOLDEN_DIR / "audio" / f"{name}.wav", dtype="float64")
    ref = measure_pitch(x, sr, golden.f_et(midi), settings=MS)
    assert ref.status == "ok"
    for db in GAINS_DB:
        r = measure_pitch(x * 10 ** (db / 20), sr, golden.f_et(midi), settings=MS)
        assert r.status == "ok" and abs(r.cents_deviation - ref.cents_deviation) < 0.1, (name, db)
        assert abs(r.B / ref.B - 1) < 0.01, (name, db)
        assert r.partial_numbers == ref.partial_numbers


def test_whole_analysis_chain_is_level_invariant_with_onset_detection():
    """onset detection -> segment -> pitch on a synthetic note with a silent lead-in (what analyze_note does)."""
    eng = AnalysisEngine()
    y, _ = synth.synth_note(45, 5.0, 8e-4, variant="level", seed=3, duration_s=3.0)
    out = []
    for db in (0, *GAINS_DB):
        x = y * 10 ** (db / 20)
        on = eng.detect_onset(x, synth.SR)
        seg = eng.extract_analysis_segment(x, synth.SR, onset=on)
        out.append((on, measure_pitch(seg, synth.SR, golden.f_et(45), settings=MS).cents_deviation))
    assert len({o for o, _ in out}) == 1                                    # the same onset at every level
    assert max(c for _, c in out) - min(c for _, c in out) < 0.1
