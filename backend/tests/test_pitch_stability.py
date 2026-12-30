"""f0 = median of overlapping 1-s window fits; fit weights follow a constant-cents error model."""
import numpy as np
import pytest
from scipy.signal import resample_poly
from fractions import Fraction

from engine.core import AnalysisEngine
from engine.pitch import measure_pitch, _lsq
from evaluation import synth

eng = AnalysisEngine()
SR = 44100


def note(midi, **kw):
    B = float(synth.true_B_curve([midi])[0])
    y, tr = synth.synth_note(midi, 0.0, B, noise_dbfs=-90.0, **kw)
    return y, tr


def seg_of(y):
    return eng.extract_analysis_segment(y, SR)


def test_f0_is_the_median_of_the_window_fits():
    y, _ = note(60)
    seg = seg_of(y)
    p = measure_pitch(seg, SR, eng.midi_to_et_freq(60))
    wins = [measure_pitch(seg[a:a + SR], SR, eng.midi_to_et_freq(60), windows=False) for a in range(0, len(seg) - SR + 1, SR // 4)]
    assert p.n_windows == len(wins) == 5
    assert p.f0_hz == pytest.approx(float(np.median([w.f0_hz for w in wins])), rel=1e-12)
    assert p.f0_window_spread_cents is not None and p.f0_window_spread_cents < 0.05


def test_short_segment_falls_back_to_the_single_fit():
    y, _ = note(60)
    seg = seg_of(y)[: int(1.2 * SR)]
    p = measure_pitch(seg, SR, eng.midi_to_et_freq(60))
    assert p.status == "ok" and p.n_windows == 0


@pytest.mark.parametrize("midi", [36, 84])
def test_resampled_note_moves_by_exactly_the_applied_shift(midi):
    """A shifted real or synthetic note must move by exactly the shift (the 'resampling trick')."""
    y, _ = note(midi)
    fr = Fraction(2 ** (7.0 / 1200)).limit_denominator(4000)
    applied = 1200 * np.log2(fr.numerator / fr.denominator)
    a = measure_pitch(seg_of(y), SR, eng.midi_to_et_freq(midi))
    b = measure_pitch(seg_of(resample_poly(y, fr.denominator, fr.numerator)), SR, eng.midi_to_et_freq(midi))
    assert a.status == b.status == "ok"
    assert (b.cents_deviation - a.cents_deviation) == pytest.approx(applied, abs=0.05)


def _lsq_const_hz(n, f):
    y = (f / n) ** 2
    w = n ** 4 / f ** 2          # former weights
    X = np.stack([np.ones_like(n), n * n], 1)
    a, _b = np.linalg.solve(X.T @ (w[:, None] * X), X.T @ (w * y))
    return np.sqrt(a)


def test_cents_scatter_of_partials_moves_f0_less_with_cents_constant_weights():
    """Partials 1-12 of f0=200 Hz, B=5e-4, each scattered by 4 cents rms (the error model of real notes):
    the f0 error is smaller with w = n^4/f^4 than with the former constant-Hz weights (1.8 vs 2.8 cents here)."""
    rng = np.random.default_rng(3)
    n = np.arange(1, 13, dtype=float)
    f_true = n * 200.0 * np.sqrt(1 + 5e-4 * n * n)
    new, old = [], []
    for _ in range(1000):
        f = f_true * 2 ** (rng.normal(0, 4.0, n.size) / 1200)
        new.append(1200 * np.log2(_lsq(n, f)["f0"] / 200.0))
        old.append(1200 * np.log2(_lsq_const_hz(n, f) / 200.0))
    assert np.std(new) < 0.75 * np.std(old)
