import numpy as np
import pytest

from evaluation import synth


def _spectrum_peak(y, f_lo, f_hi, sr=synth.SR):
    seg = y[int(0.3 * sr): int(1.3 * sr)]
    n = 1 << 20
    s = np.abs(np.fft.rfft(seg * np.blackman(len(seg)), n))
    fr = np.fft.rfftfreq(n, 1 / sr)
    m = (fr > f_lo) & (fr < f_hi)
    i = np.argmax(np.where(m, s, 0))
    # parabolic interpolation on log magnitude
    a, b, c = np.log(s[i - 1: i + 2] + 1e-30)
    return fr[i] + 0.5 * (a - c) / (a - 2 * b + c) * (fr[1] - fr[0])


def test_partial_formula_and_f1_offset():
    f = synth.partial_freqs(100.0, 0.01, 3)
    assert f[0] == pytest.approx(100 * np.sqrt(1.01))
    assert f[2] == pytest.approx(300 * np.sqrt(1 + 0.09))
    assert synth.first_partial_offset_cents(0.01) == pytest.approx(1200 * np.log2(np.sqrt(1.01)))
    assert 8.0 < synth.first_partial_offset_cents(0.01) < 9.0


def test_b_curve_shape_and_reproducible():
    m = np.arange(21, 109)
    B = synth.true_B_curve(m)
    assert np.all(B > 0) and np.all(B < 0.1)
    assert B[m == 108][0] > 20 * np.median(B[(m > 40) & (m < 60)])      # treble far more inharmonic than the mid
    assert B[m == 21][0] > 2 * B[m == 45][0]                           # bass rises again
    assert np.array_equal(B, synth.true_B_curve(m))
    assert synth.true_B_curve([60])[0] == pytest.approx(B[m == 60][0])  # same value whatever the subset


def test_note_peaks_at_true_partials():
    B = 0.003
    y, tr = synth.synth_note(60, offset_cents=-12.0, B=B, duration_s=1.6)
    f0 = 261.6256 * 2 ** (-12 / 1200)
    assert tr["f0_true_hz"] == pytest.approx(f0, rel=1e-5)
    for n in (1, 2, 5):
        want = n * f0 * np.sqrt(1 + B * n * n)
        got = _spectrum_peak(y, want * 0.99, want * 1.01)
        assert abs(1200 * np.log2(got / want)) < 0.3, n
    assert tr["f1_minus_f0_cents"] == pytest.approx(synth.first_partial_offset_cents(B))


def test_no_aliasing_and_deterministic():
    y1, _ = synth.synth_note(100, 0.0, 0.01, duration_s=0.6)   # treble: partials would exceed Nyquist if not cut
    y2, _ = synth.synth_note(100, 0.0, 0.01, duration_s=0.6)
    assert np.array_equal(y1, y2)
    spec = np.abs(np.fft.rfft(y1[int(0.15 * synth.SR):]))
    fr = np.fft.rfftfreq(len(y1) - int(0.15 * synth.SR), 1 / synth.SR)
    assert spec[fr > 17000].max() < 1e-3 * spec.max()
    y3, _ = synth.synth_note(100, 0.0, 0.01, duration_s=0.6, seed=2)
    assert not np.array_equal(y1, y3)


def test_snr_control():
    for snr in (10.0, 30.0):
        y, _ = synth.synth_note(60, 0.0, 3e-4, snr_db=snr, duration_s=2.5)
        lead = y[: int(0.08 * synth.SR)]          # before the hammer: noise only
        body = y[int(0.3 * synth.SR): int(2.3 * synth.SR)]
        est = 20 * np.log10(np.sqrt(np.mean(body ** 2)) / np.sqrt(np.mean(lead ** 2)))
        assert est == pytest.approx(snr, abs=3.0)


def test_offsets_variants():
    assert set(synth.offsets_cents("clean").values()) == {0.0}
    d = np.array(list(synth.offsets_cents("detuned").values()))
    assert d.min() >= -15 and d.max() <= 15 and d.std() > 5
    dr = np.array(list(synth.offsets_cents("drop").values()))
    assert -41 < dr.min() and dr.max() < -19 and dr.mean() == pytest.approx(-30, abs=1.0)
    assert np.all(np.abs(np.diff(dr)) < 1.5)                                    # smooth


def test_unison_strings_zero_mean_and_truth():
    y, tr = synth.synth_note(70, 3.0, 5e-4, variant="unison", unison_spread_cents=1.0, n_strs=3, duration_s=0.8)
    assert len(tr["string_offsets_cents"]) == 3
    assert sum(tr["string_offsets_cents"]) == pytest.approx(0.0, abs=1e-9)
    assert max(abs(v) for v in tr["string_offsets_cents"]) > 0.05
    assert tr["offset_cents"] == 3.0
