"""Numbers that come from a paper, written as the paper states them: never computed from the setting they check.

A test that says `b_prior(72) / b_prior(60) == factor` agrees with any misreading of the source; this is what happened with
the treble prior (PIT-11)."""
import numpy as np
import pytest

from engine.settings import b_prior

MIDDLE_C = 60


def test_young_1952_middle_c():
    """"about 1.2 cents for the second mode of vibration of the middle C string", by their formula for the cents of mode n
    against the ideal flexible string (the stiff string's sqrt(1 + B n^2))."""
    assert 1200 * np.log2(np.sqrt(1 + b_prior(MIDDLE_C) * 2 ** 2)) == pytest.approx(1.2, abs=0.02)


@pytest.mark.parametrize("midi", [60, 72, 88, 100])
def test_young_1952_doubles_every_eight_semitones(midi):
    """"Above this point every eight semitones it is doubled." """
    assert b_prior(midi + 8) / b_prior(midi) == pytest.approx(2.0, rel=0.005)


def test_fletcher_1964_top_note():
    """"The largest experimental value of B was found to be 0.024 for the highest note on the piano."  One upright: the
    trend for all pianos need only be near it."""
    assert b_prior(108) == pytest.approx(0.024, rel=0.25)
