"""Notes whose two strings are at different pitches: measured from a true series (PIT-07) and named (Q-02)."""
import numpy as np
import pytest

from engine import pitch as P
from engine.unison import unison_split_cents

SR = 44100
F0 = 82.407            # E2
B = 3e-4


def string(cents, level=1.0, seconds=2.0, seed=0):
    t = np.arange(int(seconds * SR)) / SR
    rng = np.random.default_rng(seed)
    f0 = F0 * 2 ** (cents / 1200)
    return level * sum(np.sin(2 * np.pi * n * f0 * np.sqrt(1 + B * n * n) * t + rng.uniform(0, 6.28)) / n for n in range(1, 25))


def noise(level=1e-4):
    return level * np.random.default_rng(1).standard_normal(2 * SR)


def test_a_split_unison_is_found_with_its_gap():
    assert unison_split_cents(string(0) + string(-9, 0.8, seed=2) + noise(), SR, F0, B) == pytest.approx(9, abs=1.5)


def test_one_string_or_a_close_unison_is_not_called_split():
    assert unison_split_cents(string(0) + noise(), SR, F0, B) is None
    assert unison_split_cents(string(0) + string(-2, 0.8, seed=2) + noise(), SR, F0, B) is None


def test_one_string_whose_high_partials_split_is_not_two_strings():
    """CP70 E1, F1, A1 (one string each): the gap grows with the partial number and the low partials are single."""
    t = np.arange(2 * SR) / SR
    second = 0.7 * sum(np.sin(2 * np.pi * n * F0 * np.sqrt(1 + B * n * n) * 2 ** (n / 1200) * t + n * n) / n for n in range(6, 25))
    assert unison_split_cents(string(0) + second + noise(), SR, F0, B) is None


def test_too_few_partials_give_no_verdict():
    t = np.arange(2 * SR) / SR
    assert unison_split_cents(np.sin(2 * np.pi * 2000 * t) + np.sin(2 * np.pi * 2015 * t), SR, 2000.0, 0.0) is None


def fit(n, cents, b):
    hz = F0 * 2 ** (cents / 1200)
    return P.PitchFit(status="ok", n_partials=n, f0_hz=hz, B=b, cents_deviation=cents, f0_low_hz=hz, f0_high_hz=hz)


def measure_with(monkeypatch, whole, windows):
    fits = iter([whole, *windows])
    monkeypatch.setattr(P, "_measure_once", lambda *a, **k: next(fits))
    return P.measure_pitch(np.ones(2 * SR), SR, F0)


def test_windows_on_a_false_series_do_not_vote(monkeypatch):
    """The fits of D#2 of a real piano: a good whole-segment fit, windows locked on to a false series."""
    p = measure_with(monkeypatch, fit(41, -28, 2.7e-4), [fit(8, -45, 2.5e-3), fit(19, -40, 7e-4), fit(13, -45, 2.1e-3), fit(10, -48, 1.9e-3), fit(9, -44, 1.2e-3)])
    assert p.cents_deviation == -28 and p.B == 2.7e-4


def test_a_false_whole_segment_fit_is_replaced_by_the_windows(monkeypatch):
    p = measure_with(monkeypatch, fit(11, -47, 6.9e-3), [fit(39, -25, 2.6e-4), fit(33, -27, 2.7e-4), fit(34, -26, 2.61e-4), fit(9, -46, 6.9e-3), fit(5, -50, 6.1e-3)])
    assert p.n_partials == 39 and p.n_windows == 3
    assert p.cents_deviation == pytest.approx(-26) and p.B == 2.61e-4


def test_neighbours_as_loud_do_not_make_one_series_with_the_note():
    """PIT-12: B3 with C4 and D4 ringing was read as one series with B 0.043, 37 cents flat."""
    t = np.arange(2 * SR) / SR
    et = {m: 440 * 2 ** ((m - 69) / 12) for m in (59, 60, 62)}
    x = sum(np.exp(-t / 3 * np.sqrt(n)) / n * np.sin(2 * np.pi * n * f * np.sqrt(1 + 4e-4 * n * n) * t)
            for f in et.values() for n in range(1, 9))
    p = P.measure_pitch(0.25 * x, SR, et[59])
    assert abs(p.cents_deviation) < 2 and p.B < 1e-3


def test_a_median_between_two_pitches_is_not_a_measurement(monkeypatch):
    """PIT-12: two windows each way (the fifth has too little to vote): the pitch halfway is in no part of the recording."""
    p = measure_with(monkeypatch, fit(8, 0, 4e-4), [fit(8, 0, 4e-4), fit(8, 0, 4e-4), fit(8, -100, 4e-4), fit(8, -100, 4e-4), fit(2, -50, 4e-4)])
    assert p.status != "ok" and p.f0_hz is None and "more than one note" in p.reason
