"""Pitch measurement (engine/pitch.py) and analyze_note on synthetic notes with known truth."""
import numpy as np
import pytest
import soundfile as sf

from engine import pitch as P
from engine.core import AnalysisEngine
from engine.pitch import measure_pitch, octave_heard
from evaluation import synth

eng = AnalysisEngine()
SR = 44100


def note(midi, offset=0.0, **kw):
    B = float(synth.true_B_curve([midi])[0])
    y, tr = synth.synth_note(midi, offset, B, noise_dbfs=-90.0, **kw)
    return y, tr


def fit_of(y, midi):
    seg = eng.extract_analysis_segment(y, SR)
    return measure_pitch(seg, SR, eng.midi_to_et_freq(midi))


@pytest.mark.parametrize("midi", [21, 33, 60, 80, 100])
def test_f0_error_below_half_cent_per_register(midi):
    y, tr = note(midi)
    p = fit_of(y, midi)
    assert p.status == "ok"
    err = abs(1200 * np.log2(p.f0_hz / tr["f0_true_hz"]))
    if p.B_assumed is not None:
        # treble with too few partials: B is assumed (PIT-06); the error must lie inside the stated uncertainty
        assert err < 2 * p.f0_sigma_cents
    else:
        assert err < 0.5


@pytest.mark.parametrize("midi", [25])          # 21 is in the test above
def test_lowest_bass_notes_are_measured(midi):
    """Bass notes 21-25 had pYIN voiced ratio 0 and no pitch at all."""
    y, tr = note(midi)
    p = fit_of(y, midi)
    assert p.f0_hz is not None
    assert abs(1200 * np.log2(p.f0_hz / tr["f0_true_hz"])) < 0.5


@pytest.mark.parametrize("midi,offset", [(33, -100.0), (85, -100.0), (50, 40.0)])
def test_works_for_pianos_up_to_100_cents_flat(midi, offset):
    y, tr = note(midi, offset)
    p = fit_of(y, midi)
    assert p.status == "ok"
    assert abs(p.cents_deviation - offset) < 0.5
    assert abs(1200 * np.log2(p.f0_hz / tr["f0_true_hz"])) < 0.5


@pytest.mark.parametrize("midi", [40, 75])
def test_unison_strings(midi):
    y, tr = note(midi, 0.0, n_strs=3, unison_spread_cents=1.0)
    p = fit_of(y, midi)
    assert abs(1200 * np.log2(p.f0_hz / tr["f0_true_hz"])) < 1.5


def test_convention_f0_is_model_fundamental_not_first_partial():
    y, tr = note(84)                      # B ~ 5e-3 -> f1 is ~4 cents above f0
    p = fit_of(y, 84)
    assert tr["f1_minus_f0_cents"] > 1.0
    assert abs(1200 * np.log2(p.f0_hz / tr["f0_true_hz"])) < 0.5
    assert p.f1_hz == pytest.approx(p.f0_hz * np.sqrt(1 + p.B))
    assert abs(1200 * np.log2(p.f1_hz / tr["f1_true_hz"])) < 0.5
    assert p.cents_deviation == pytest.approx(1200 * np.log2(p.f0_hz / eng.midi_to_et_freq(84)))


@pytest.mark.parametrize("midi", [30, 60])
def test_B_estimate(midi):
    y, tr = note(midi)
    p = fit_of(y, midi)
    assert abs(p.B / tr["B_true"] - 1) < 0.05


def test_noise_is_not_measured_and_never_replaced_by_et():
    rng = np.random.default_rng(0)
    p = measure_pitch(rng.standard_normal(2 * SR) * 0.1, SR, 220.0)
    assert p.status == "not_measured" and p.f0_hz is None and p.cents_deviation is None and p.B is None
    assert p.reason


def test_analyze_note_returns_none_not_placeholders(tmp_path):
    rng = np.random.default_rng(1)
    x = rng.standard_normal(3 * SR) * 0.05
    x[: SR // 5] *= 0.01
    path = tmp_path / "noise.wav"
    sf.write(path, x, SR)
    a = eng.analyze_note(str(path), 45)
    assert a.f0_hz is None and a.cents_deviation is None and a.stretch_factor is None
    assert a.B is None                        # not the 1e-12 / 1e-4 placeholder
    assert a.suspect and a.suspect_reasons


def test_analyze_note_on_a_good_note(tmp_path):
    y, tr = note(57, -20.0)
    path = tmp_path / "n.wav"
    sf.write(path, y, SR)
    a = eng.analyze_note(str(path), 57)
    assert abs(a.cents_deviation + 20.0) < 0.5
    assert a.B is not None and a.b_pfd_converged
    assert abs(a.B / tr["B_true"] - 1) < 0.1
    assert not a.suspect
    assert a.partials_hz[0] == pytest.approx(a.f0_hz * np.sqrt(1 + a.B_fit))


def test_pfd_convergence_flag_is_not_set_by_the_balance_stop():
    """The flag used to be False for 53% of accurate notes because stopping at the balance point (trend 0) counted
    as 'not converged'.  Accurate notes must now be flagged ok."""
    n_ok = 0
    for midi in (40, 50, 60, 70, 80):
        y, tr = note(midi)
        seg = eng.extract_analysis_segment(y, SR)
        from engine.inharmonicity import estimate_inharmonicity
        f0e = eng.midi_to_et_freq(midi)
        B, f1, D, ok = estimate_inharmonicity(seg, SR, f_min=0.8 * f0e, f_max=1.2 * f0e, k_max=max(6, min(30, int(4000 / f0e))), refine=False)
        n_ok += ok
        assert abs(B / tr["B_true"] - 1) < 0.05
    assert n_ok >= 4


def test_a_first_partial_off_the_series_does_not_decide_B():
    """PIT-15: C#2 of the Iowa Steinway.  Partial 1 is 15 cents flat of a series that all the others fit."""
    t, f0, B = np.arange(2 * SR) / SR, 69.4, 1.1e-4
    n = np.arange(1, 41)
    hz = n * f0 * np.sqrt(1 + B * n * n) * np.where(n == 1, 2 ** (-15 / 1200), 1.0)
    y = sum(np.sin(2 * np.pi * f * t + k) / k for k, f in zip(n, hz)) + 1e-4 * np.random.default_rng(1).standard_normal(len(t))
    p = measure_pitch(y, SR, 69.296)
    assert abs(1200 * np.log2(p.f0_hz / f0)) < 1 and p.B == pytest.approx(B, rel=0.05) and p.n_partials > 30


def test_a_partial_that_no_possible_B_fits_is_left_out(monkeypatch):
    """PIT-15: it was kept in the list while the fit was that of the partials before it, and the measurement stopped with an error."""
    et = 523.25
    peaks = et * np.arange(1, 5) * 2 ** (np.array([0, 23, 65, 79]) / 1200)
    monkeypatch.setattr(P, "find_spectral_peaks", lambda *a, **k: (peaks, np.full(4, 50.0)))
    p = P._measure_once(np.ones(SR), SR, et, (-150.0, 80.0))
    assert p.status == "ok" and p.n_partials < 4


@pytest.mark.parametrize("halfway,heard", [([(1, 0.6)], None), ([(1, 0.6), (3, 0.3)], "below"), ([(1, 1.5)], "below")])
def test_one_peak_halfway_is_the_octave_below_only_when_it_is_the_loudest(halfway, heard):
    """PIT-16: hammer noise of the top octave (Iowa G#7) puts one strong peak at half the pitch."""
    f0 = eng.midi_to_et_freq(100)
    t = np.arange(2 * SR) / SR
    x = sum(a * np.sin(2 * np.pi * f * t) for f, a in [(f0, 1.0), (2 * f0, 0.3), *((n * f0 / 2, a) for n, a in halfway)])
    x = 0.2 * x * np.exp(-t / 0.5) + 1e-5 * np.random.default_rng(0).standard_normal(len(t))
    assert octave_heard(x, SR, f0, measure_pitch(x, SR, f0)) == heard
