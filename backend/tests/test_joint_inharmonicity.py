"""Joint estimate of f0 and B (Rigaud, David, Daudet 2013): it finds the values from a start nearby, and gives none when the result
would only be the value it started from."""
import numpy as np
import pytest

from engine.joint_inharmonicity import _main_lobe, estimate_joint, measure_joint
from engine.settings import MeasurementSettings


def tone(f0, B, partials):
    t = np.arange(44100) / 44100
    return sum(np.sin(2 * np.pi * n * f0 * np.sqrt(1 + B * n * n) * t) / n for n in range(1, partials + 1))


@pytest.mark.parametrize("f0, B", [(262.4, 3.26e-4), (41.3, 4e-4)])
def test_finds_f0_and_b_from_a_start_nearby(f0, B):
    f, b, partials, amplitudes = measure_joint(tone(f0, B, 15), 44100, f0, B * 1.05, 15, MeasurementSettings())
    assert 1200 * np.log2(f / f0) == pytest.approx(0, abs=0.5) and b == pytest.approx(B, rel=0.02)
    assert partials[0] == pytest.approx(f0 * np.sqrt(1 + B), rel=1e-3) and amplitudes.max() == pytest.approx(1)


def test_none_when_b_stays_near_its_start():
    y = tone(2093.0, 8e-3, 1)                                             # one partial says nothing about B
    assert estimate_joint(y, 44100, 2093.0, 8.8e-3)[1] > 8.4e-3
    assert measure_joint(y, 44100, 2093.0, 8e-3, 30, MeasurementSettings()) is None


def test_peak_is_the_hann_main_lobe():
    g, slope = _main_lobe(np.array([0.0, 1.0, -1.0, 2.0, 5.0]))
    assert g == pytest.approx([1, 0.5, 0.5, 0, 0], abs=1e-3) and slope[1] == pytest.approx(0.75, abs=1e-3)
    x, h = np.array([0.3, 1.4, 1.9]), 1e-5
    assert _main_lobe(x)[1] * x == pytest.approx((_main_lobe(x - h)[0] - _main_lobe(x + h)[0]) / (2 * h), rel=1e-4)
