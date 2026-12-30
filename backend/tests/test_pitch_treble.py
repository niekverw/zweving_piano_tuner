"""Treble notes with 1-3 usable partials plus stray inharmonic peaks (soundboard/sympathetic resonances, other strings).

Why the benchmark missed the real-piano fault: its synthetic treble notes contain only the partials of the note
(plus faint noise), so a free-B fit that happens to explain a few stray peaks never competed with a clear partial 1;
and B in the benchmark treble (<= 8e-3 at MIDI 100) was never fitted outside a plausible range."""
import numpy as np
import pytest
import soundfile as sf

from engine import core
from engine.pitch import b_prior, measure_pitch

SR = 44100
ET = lambda m: 440.0 * 2 ** ((m - 69) / 12)


def make(midi, B, partial_db, strays_db, offset_cents=0.0, seed=0, noise_db=-75, dur=2.0, partial_tau_s=None):
    """partial_db: {n: level dB}; strays_db: {ratio to f1: level dB} (frequencies NOT in the series);
    partial_tau_s: {n: decay time} for partials that die faster than the 3 s of the others."""
    rng = np.random.default_rng(seed)
    t = np.arange(int(dur * SR)) / SR
    f0 = ET(midi) * 2 ** (offset_cents / 1200)
    f1 = f0 * np.sqrt(1 + B)
    y = np.zeros_like(t)
    for n, db in partial_db.items():
        y += 10 ** (db / 20) * np.sin(2 * np.pi * f0 * n * np.sqrt(1 + B * n * n) * t + rng.uniform(0, 6.28)) * np.exp(-t / (partial_tau_s or {}).get(n, 3.0))
    for r, db in strays_db.items():
        y += 10 ** (db / 20) * np.sin(2 * np.pi * f1 * r * t + rng.uniform(0, 6.28)) * np.exp(-t / 3.0)
    y += 10 ** (noise_db / 20) * rng.standard_normal(len(t))
    return y, f0


CASES = [   # midi, true B / prior, partials, strays (ratio to partial 1); PIT-11: B relative to the prior, not absolute
    (90, 1.15, {1: 0, 2: -30}, {1.43: -22, 2.31: -20, 3.07: -24}),
    (92, 1.15, {1: 0, 2: -26, 3: -34}, {1.61: -20, 2.52: -21}),
    (95, 1.15, {1: 0}, {1.77: -28, 2.9: -27, 3.6: -30}),
    (98, 1.10, {1: 0, 2: -32}, {1.37: -26, 2.45: -25}),
]


@pytest.mark.parametrize("midi,B_over_prior,partials,strays", CASES)
def test_partial_1_is_matched_and_b_is_assumed_not_measured(midi, B_over_prior, partials, strays):
    B = b_prior(ET(midi)) * B_over_prior
    y, f0 = make(midi, B, partials, strays, offset_cents=-8.0)
    p = measure_pitch(y[int(0.08 * SR):], SR, ET(midi))
    assert p.status == "ok", p.reason
    assert abs(1200 * np.log2(p.f0_hz / f0)) < 4.0           # the old free-B fit missed by 20-50 cents
    assert p.B is None and p.B_assumed is not None            # never reported as measured
    assert b_prior(ET(midi)) / 3 <= p.B_assumed <= b_prior(ET(midi)) * 3
    assert p.f0_sigma_cents > 1.0                             # includes the uncertainty of the assumed B
    assert p.f1_hz > p.f0_hz                                   # partial 1 of the assumed-B model


def test_four_clear_partials_give_measured_b_inside_the_register_bound():
    y, f0 = make(80, 1.2e-3, {1: 0, 2: -6, 3: -9, 4: -12, 5: -16}, {1.5: -35})
    p = measure_pitch(y, SR, ET(80))
    assert p.status == "ok" and p.B is not None and p.B_assumed is None
    assert p.B == pytest.approx(1.2e-3, rel=0.15)


def test_implausible_b_is_not_reported_as_measured():
    """A 4-partial series with B = 1.3e-2 at MIDI 90 (prior 4.6e-3) is outside prior/3..prior*3: B is replaced."""
    y, f0 = make(90, 1.3e-2, {1: 0, 2: -8, 3: -12, 4: -16}, {})
    p = measure_pitch(y, SR, ET(90))
    if p.status == "ok":
        assert p.B is None or p.B <= 3 * b_prior(ET(90))


def test_loud_unexplained_peak_means_not_measured():
    """A stray peak 10 dB above partial 1 that the model cannot explain: the fit is rejected, not forced."""
    y, f0 = make(90, 3e-3, {1: 0, 2: -20}, {1.6: 10})
    p = measure_pitch(y, SR, ET(90))
    assert p.status == "not_measured"


def test_noise_only_treble_note_is_not_measured():
    rng = np.random.default_rng(5)
    y = 0.05 * rng.standard_normal(2 * SR)
    for m in (84, 95, 105):
        assert measure_pitch(y, SR, ET(m)).status == "not_measured"


@pytest.mark.parametrize("midi", [80, 96])
def test_shift_moves_assumed_b_fit_by_the_shift(midi):
    a, f0a = make(midi, 3e-3, {1: 0, 2: -30}, {1.43: -22}, offset_cents=0.0, seed=1)
    b, f0b = make(midi, 3e-3, {1: 0, 2: -30}, {1.43: -22}, offset_cents=7.0, seed=1)
    pa, pb = (measure_pitch(x, SR, ET(midi)) for x in (a, b))
    assert (pb.cents_deviation - pa.cents_deviation) == pytest.approx(7.0, abs=0.1)


@pytest.mark.parametrize("shift_cents", [-45, -120])
def test_decoy_series_with_high_b_does_not_capture_the_fit(shift_cents):
    """Reproduces the real fault: besides the true partial 1 (and a weak partial 2) the note carries a 4-peak
    decoy series (shifted down, B = 1.3e-2) that is individually weaker than partial 1 but together outweighs it.
    The former free-B fit locked onto the decoy (f0 45-120 cents flat, B 1.3e-2 'measured'); partial 1 stayed
    unmatched.  Now partial 1 is matched (or the note is rejected), and B is never the decoy's."""
    y, f0 = make(90, 3e-3, {1: 0, 2: -28}, {}, offset_cents=-8.0)
    t = np.arange(len(y)) / SR
    f0s = f0 * 2 ** (shift_cents / 1200)
    for n, db in ((1, -8), (2, -6), (3, -7), (4, -8)):
        y = y + 10 ** (db / 20) * np.sin(2 * np.pi * f0s * n * np.sqrt(1 + 1.3e-2 * n * n) * t) * np.exp(-t / 3)
    p = measure_pitch(y[int(0.08 * SR):], SR, ET(90))
    if p.status == "ok":
        assert abs(1200 * np.log2(p.f0_hz / f0)) < 4.0
        assert p.B is None or p.B < 6e-3


def cents(a, b):
    return 1200 * np.log2(a / b)


@pytest.mark.parametrize("windows", [True, False])
@pytest.mark.parametrize("midi,B_over_prior", [(96, 1.3), (100, 0.75), (104, 1.4)])
def test_first_partial_is_the_measured_one_when_b_is_assumed(midi, B_over_prior, windows):
    """PIT-08: with 2 partials B is assumed; the error of that assumption must not reach f1."""
    B = b_prior(ET(midi)) * B_over_prior
    y, f0 = make(midi, B, {1: 0, 2: -12}, {}, offset_cents=-3.0)
    p = measure_pitch(y, SR, ET(midi), windows=windows)
    f1 = f0 * np.sqrt(1 + B)
    assert p.B is None and p.B_assumed is not None
    assert abs(cents(p.f1_hz, f1)) < 0.1


def test_pfd_starts_from_the_fitted_partial_1_not_the_measured_one(tmp_path, monkeypatch):
    """PIT-08: stored B depends on PFD's start value, which is the model's f0*sqrt(1+B), not the f1 that is reported."""
    y, _ = make(100, 0.75 * b_prior(ET(100)), {1: 0, 2: -12}, {})
    sf.write(tmp_path / "note.wav", np.concatenate([np.zeros(SR // 2), 0.5 * y]), SR)
    seen = {}

    def spy(*args, **kwargs):
        seen.update(kwargs)
        return 1e-4, kwargs["f1_hint"], 0.0, False

    monkeypatch.setattr(core, "estimate_inharmonicity", spy)
    engine = core.AnalysisEngine()
    a = engine.analyze_note(str(tmp_path / "note.wav"), 100)
    audio, sr = engine.load_audio(str(tmp_path / "note.wav"))
    p = measure_pitch(engine.extract_analysis_segment(audio, sr, onset=engine.detect_onset(audio, sr)), sr, ET(100),
                      settings=engine.settings.measurement)
    assert p.B_assumed is not None
    assert seen["f1_hint"] == pytest.approx(a.f0_hz * np.sqrt(1 + p.B_assumed), rel=1e-12)
    assert abs(1200 * np.log2(seen["f1_hint"] / a.f1_hz)) > 0.2      # the two differ here, so the test can tell them apart


@pytest.mark.parametrize("midi,B_over_prior", [(93, 1.4), (96, 0.7), (99, 1.4), (106, 2.5), (107, 2.5), (106, 0.4)])
def test_two_sigma_holds_f0_when_b_is_assumed(midi, B_over_prior):
    """PIT-09: the margin covers what the unmeasured B can do, for any B inside prior/3 .. prior*3: also when the
    windows that assume B agree exactly (spread 0) and when one partial is all there is."""
    y, f0 = make(midi, b_prior(ET(midi)) * B_over_prior, {1: 0, 2: -12, 3: -22}, {}, partial_tau_s={2: 0.25, 3: 0.2})
    p = measure_pitch(y, SR, ET(midi))
    assert p.status == "ok", p.reason
    assert p.f0_estimated
    assert abs(cents(p.f0_hz, f0)) <= 2 * p.f0_sigma_cents
    assert p.f0_sigma_cents > 1.0


def test_measured_b_is_not_marked_estimated():
    y, f0 = make(86, b_prior(ET(86)), {1: 0, 2: -10, 3: -16, 4: -22, 5: -28, 6: -34}, {})
    p = measure_pitch(y, SR, ET(86))
    assert p.B is not None and not p.f0_estimated
    assert abs(cents(p.f0_hz, f0)) <= 2 * p.f0_sigma_cents + 0.05


@pytest.mark.parametrize("midi,B_over_prior", [(93, 1.4), (96, 0.7), (99, 1.4)])
def test_b_measured_on_the_segment_but_assumed_in_most_windows(midi, B_over_prior):
    """The upper partials die within the segment, so only the first 1-s windows can measure B; the others have a
    prior-weighted f0, which wins the median.
    PIT-08: f1 = f0*sqrt(1+B) carried that error (0.4 to 1.1 cents on clean synthetic notes).  f0 itself still does,
    so of the frequencies only f1 is asserted to be accurate.
    PIT-09: the whole segment measures B (exact fit, sigma 0) while those windows agree exactly (spread 0): f0 is the
    assumed value, more than half a cent off, and was reported as +-0.00."""
    B = b_prior(ET(midi)) * B_over_prior
    y, f0 = make(midi, B, {1: 0, 2: -10, 3: -20, 4: -24}, {}, offset_cents=-3.0, partial_tau_s={3: 0.25, 4: 0.25})
    p = measure_pitch(y, SR, ET(midi))
    assert p.B == pytest.approx(B, rel=0.02)
    assert abs(cents(p.f1_hz, f0 * np.sqrt(1 + B))) < 0.1
    assert p.f0_estimated
    assert 0.5 < abs(cents(p.f0_hz, f0)) <= 2 * p.f0_sigma_cents
