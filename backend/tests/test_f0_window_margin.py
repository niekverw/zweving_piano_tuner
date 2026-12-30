"""PIT-10: the margin of f0 reaches to every counting window's f0, and is unknown with too few windows."""
import numpy as np
import pytest

from engine.pitch import PitchFit, _combine_windows, measure_pitch
from engine.settings import MeasurementSettings

from .test_pitch_treble import ET, SR, b_prior, make

CFG = MeasurementSettings()


def window(midi, cents, half=0.0):
    """A window fit at `cents` from ET whose own interval reaches +-`half` cents."""
    hz = lambda c: ET(midi) * 2 ** (c / 1200)
    return PitchFit(status="ok", n_partials=8, f0_hz=hz(cents), B=4e-4, partial_numbers=[1], partials_hz=[hz(cents)],
                    f0_low_hz=hz(cents - half), f0_high_hz=hz(cents + half))


@pytest.mark.parametrize("midi", [45, 86])
def test_one_window_that_differs_is_inside_the_margin(midi):
    """The median absolute deviation was 0 when most windows agreed, whatever the others said."""
    wf = [window(midi, c) for c in (0.0, 0.0, 0.0, 0.0, 3.0)]
    fit = window(midi, 0.0)
    _combine_windows(fit, wf, ET(midi), CFG)
    assert 2 * fit.f0_sigma_cents == pytest.approx(3.0, abs=1e-6)


@pytest.mark.parametrize("midi", [45, 86])
def test_the_windows_range_and_their_own_intervals_both_widen_the_margin(midi):
    wf = [window(midi, c, half=4.0) for c in (0.0, 0.0, 3.0)]
    fit = window(midi, 0.0)
    _combine_windows(fit, wf, ET(midi), CFG)
    assert 2 * fit.f0_sigma_cents == pytest.approx(5.0, abs=1e-6)       # hypot(4, 3)


@pytest.mark.parametrize("midi", [45, 96])
@pytest.mark.parametrize("seconds,windows,known", [(2.0, True, True), (1.2, True, False), (2.0, False, False)])
def test_too_few_windows_leave_the_margin_unknown(midi, seconds, windows, known):
    B = b_prior(ET(midi))
    y, _ = make(midi, B, {1: 0, 2: -8, 3: -14, 4: -20, 5: -26}, {}, dur=seconds, noise_db=-50)
    p = measure_pitch(y, SR, ET(midi), windows=windows)
    assert p.status == "ok", p.reason
    assert (p.f0_sigma_cents is not None) is known
