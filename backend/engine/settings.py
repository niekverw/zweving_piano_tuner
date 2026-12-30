"""Every tunable number of the engine, in one place.

One group is written elsewhere: `modelled_b` is CurveSettings of engine/zweving_curve.py, a file that must work on its own
outside this app.  It is imported here, with Young's line (YOUNG), so no number exists twice.

Frozen dataclasses grouped by stage.  The DEFAULTS reproduce the behaviour of the code before this module existed
(bit for bit); a profile (engine/profiles.py, backend/profiles/*.json) lists only overrides of these defaults.

Source comments, one per field:
  "<paper> sec/eq"   the number comes from that paper (docs/literature/)
  "our choice, ID"   our own number; ID is the entry in docs/deviations.md that explains it
  "our choice"       our own number with no deviations.md entry yet (a gap, not an endorsement)
Pure physics (string model, A-weighting formula, 12-tone ET, FFT/sample-rate units) stays in the code.

Stages and the cache logic of the benchmark:
  measurement + quality   decide what is measured from a WAV (f0, B, partials, suspect flag)   -> measurement_hash()
  railsback / cri / entropy / entropy_ept         decide how a tuning curve is made             -> method_hash(alg)
"""
from __future__ import annotations

import functools
import hashlib
import json
import math
import os
import subprocess
import typing
from dataclasses import dataclass, field, replace, asdict
from pathlib import Path

from .zweving_curve import YOUNG, CurveSettings, young_b

ENGINE_VERSION_FALLBACK = "settings-1"     # used when git is not available


class SettingsError(ValueError):
    """Unknown key, wrong type or bad value in settings / a profile."""


# --------------------------------------------------------------------------------------------- measurement
@dataclass(frozen=True)
class MeasurementSettings:
    # segment and windows
    onset_skip_ms: float = 80.0               # our choice: skip the attack transient
    analysis_window_s: float = 2.0            # our choice: quasi-steady-state length analysed (also the SNR signal window)
    noise_reference_s: float = 0.5            # our choice, PIT-03: pre-onset noise reference length for SNR / noise floor
    min_pre_onset_s: float = 0.1              # our choice, PIT-03: no SNR when the onset is earlier than this
    # number of partials
    partials_max: int = 30                    # our choice, PFD-03 (Rauhala 2007 uses 50, we use <= 30)
    partials_min: int = 6                     # our choice: lower limit of the partial count k_max
    partials_ceiling_hz: float = 4000.0       # our choice: k_max = ceiling / f0_ET, clipped to [partials_min, partials_max]
    # pitch measurement (engine/pitch.py)
    pitch_search_cents: tuple[float, float] = (-150.0, 80.0)   # our choice, PIT-01: coarse search range around ET
    coarse_tol_cents: float = 12.0            # our choice, PIT-01: a peak counts as a partial hit within this
    min_prominence_db: float = 14.0           # our choice, PIT-01: spectral peak prominence over the local floor
    pitch_f_max_hz: float = 12000.0           # our choice, PIT-01: highest frequency used (also capped at 0.45 sr)
    min_coarse_score: float = 0.25            # our choice, PIT-01: below this no consistent partial series exists
    assign_tol_first_cents: float = 20.0      # our choice, PIT-01: partial assignment tolerance for the first 3 partials
    assign_tol_cents: float = 12.0            # our choice, PIT-01: tolerance while extending the series
    assign_tol_final_cents: float = 8.0       # our choice, PIT-01: tolerance in the final re-assignment passes
    assign_prominence_below_median_db: float = 45.0   # our choice, PIT-01: a partial may be this far below the median prominence
    assign_max_misses: int = 5                # our choice, PIT-01: stop extending after this many missing partials in a row
    # treble f0 / B (PIT-06): from treble_midi on B is bounded by a prior and, with few partials, ASSUMED not measured
    treble_midi: int = 76                     # our choice, PIT-06: treble handling starts at this key (from 0.999 x its ET frequency)
    b_prior_midi60: float = YOUNG[0]          # Young 1952, PIT-06: 1.2 cents for mode 2 of middle C, by their formula cents = 865.6 B n^2
    b_prior_octave_factor: float = YOUNG[1]   # Young 1952 (above middle C "every eight semitones it is doubled"), PIT-06: prior B(m) = B60 * factor^((m-60)/12)
    b_range_factor: float = 3.0               # our choice, PIT-06: plausible B = prior/3 .. prior*3
    b_prior_band_sigmas: float = 2.0          # our choice, PIT-06: that band is +- this many sigma, so sigma of ln B = ln(range_factor)/2 (= ln3/2)
    partial_scatter_cents: float = 3.0        # our choice, PIT-06 (real notes: 2-3.5 cents rms): scatter of one partial about the model
    treble_min_partials_for_b: int = 4        # our choice, PIT-06: fewer partials -> B is assumed (B_assumed), not measured
    sole_partial_prominence_db: float = 25.0  # our choice, PIT-06: a lone treble partial 1 must stand this far over its local floor ...
    sole_partial_margin_db: float = 12.0      # our choice, PIT-06: ... and this far over every other peak
    unexplained_peak_db: float = 6.0          # our choice, PIT-06: strongest peak this far over all matched partials and unmatched = not measured
    window_s: float = 1.0                     # our choice, PIT-05: length of the sub-windows whose median is f0/B
    window_hop_s: float = 0.25                # our choice, PIT-05: hop of those sub-windows
    min_windows: int = 3                      # our choice, PIT-05: fewer usable windows -> whole-segment fit
    window_min_support: float = 0.5           # our choice, PIT-07, PIT-15: below the treble a fit counts only with this share of the best fit's partial count
    b_max_prior_factor: float = 10.0          # our choice, PIT-12: below the treble no series with B over this x the Young prior (of middle C for lower keys); consistent real notes reach 4.8 x (CP70 bass)
    window_max_gap_cents: float = 10.0        # our choice, PIT-12: the median of the windows must lie this close to one of them (real notes: at most 1.6; two notes: about 50)
    coverage_partials: int = 12               # our choice, PIT-01: partial numbers (from the lowest found) in the coverage figure
    coverage_f_max_hz: float = 5000.0         # our choice, PIT-01: ... that lie below this frequency
    explained_tol_cents: float = 15.0         # our choice, PIT-01: a peak is "explained" within this of a model partial
    # the note an octave away that sounds instead (engine/pitch.py::octave_heard and the live meter, PIT-14, PIT-16)
    octave_above_odd_db: float = -30.0        # our choice, PIT-16 (-25 in PIT-14): the strongest odd partial this far under the strongest even one = the octave above sounds
    octave_below_half_db: float = -15.0       # our choice, PIT-16 (-12 in PIT-14): a peak halfway between partials this close to the loudest peak may be the octave below ...
    octave_below_second_db: float = -20.0     # our choice, PIT-16: ... and is, when a second one is this close, or when it is the loudest peak itself
    octave_below_max_partial: int = 15        # our choice, PIT-16: partials of the lower note looked at; higher ones lie so close together that any peak hits one
    octave_max_partial: int = 40              # our choice, PIT-14: partials of the measured note looked at
    octave_tol_cents: float = 35.0            # our choice, PIT-14: a peak this close to a partial is that partial, also of a unison's other string
    # PFD (Rauhala 2007)
    pfd_f_min_factor: float = 0.5             # our choice, PFD-03: lower limit of the f1 search = factor * f0_ET
    pfd_f_max_factor: float = 2.0             # our choice, PFD-03: upper limit of the f1 search = factor * f0_ET
    pfd_min_partials: int = 4                 # our choice, PFD-02: PFD is "converged" only with this many matched partials
    pfd_max_residual_cents: float = 10.0      # our choice, PFD-02: ... and a residual rms at most this
    pfd_fit_agreement_ratio: float = 2.0      # our choice, PFD-02: PFD B is rejected if it differs from the partial-fit B by more than this factor
    # B validity and confidence
    b_floor: float = 1e-9                     # our choice: B at or below this is the algorithm floor, not a measurement
    b_ceiling: float = 0.5                    # Hinrichsen 2012 Fig. 4 (B up to about 0.4 in the treble); B >= this is rejected
    fit_b_min_partials: int = 4               # our choice, PIT-04: partial-fit B needs at least this many partials
    fit_b_high_confidence_partials: int = 6   # our choice, PIT-04: "high" confidence from this many partials, else "low"
    fit_b_max_residual_cents: float = 5.0     # our choice, PIT-04: partial-fit B needs a residual rms at most this
    # joint NMF (Rigaud 2013)
    nmf_iterations: int = 150                 # Rigaud, David, Daudet 2013, Algorithm 1
    nmf_start_factor: float = 1.1             # our choice, NMF-05: it starts from the partial-fit B times this, and again from that B divided by this ...
    nmf_agreement: float = 0.05               # ... and counts only when the two results are this close in ln B; else B stayed near its start
    # partial amplitudes and pYIN cross-check
    amplitude_search_fraction: float = 0.02   # our choice: amplitude = FFT max within +-2% of the partial frequency
    amplitude_search_f0_fraction: float = 0.4 # our choice: ... and within +-0.4 f0 (bass notes)
    pyin_fmin_factor: float = 0.7             # our choice: pYIN cross-check search range, lower = factor * f0_ET
    pyin_fmax_factor: float = 1.4             # our choice: pYIN cross-check search range, upper = factor * f0_ET

    @property
    def young(self) -> tuple[float, float]:
        """Young's line as engine/zweving_curve.py takes it."""
        return self.b_prior_midi60, self.b_prior_octave_factor


# --------------------------------------------------------------------------------------------- quality
@dataclass(frozen=True)
class QualitySettings:
    """Thresholds of engine/quality.py (our own, Q-01: chosen on Keys Sustain only, tested on Iowa)."""
    min_partials: int = 3                     # our choice, Q-01
    min_partials_treble: int = 2              # our choice, Q-01
    treble_from_midi: int = 81                # our choice, Q-01: from here few partials survive
    min_strongest_prominence_db: float = 20.0 # our choice, Q-01
    min_coverage: float = 0.40                # our choice, Q-01
    min_explained: float = 0.50               # our choice, Q-01
    max_abs_cents: float = 90.0               # our choice, Q-01, Q-07: farthest from the pitch of the piano as a whole (from the key itself until that is known)
    min_cents: float = -140.0                 # our choice, Q-07: lower than this, the pitch is too near the end of the search (-150) to be sure
    piano_min_notes: int = 6                  # our choice, Q-07: the pitch of the piano is known from this many notes ...
    piano_min_share: float = 0.75             # our choice, Q-07: ... of which this share lies within half of max_abs_cents of their median
    max_pyin_disagreement_cents: float = 50.0 # our choice, Q-01
    pyin_min_voiced_ratio: float = 0.5        # our choice, Q-01: pYIN is only compared when voiced at least this much
    pyin_dip_margin: float = 0.1              # Mauch and Dixon 2014 (mean of pYIN's threshold, beta(2, 18)), Q-03: pYIN may stop at a period that fits the partials this much worse than the best one
    min_pre_onset_snr_db: float = 6.0         # our choice, Q-01
    min_level_dbfs: float = -75.0             # our choice, Q-01
    # out-of-tune unison (engine/unison.py): a remark, never a reason to doubt a note whose pitch was measured well
    unison_min_gap_cents: float = 5.0         # our choice, Q-02: smaller gaps are ordinary on pianos and not reported
    unison_window_cents: float = 25.0         # our choice, Q-02: both strings lie within this of the fitted partial
    unison_max_level_diff_db: float = 12.0    # our choice, Q-02: the weaker string is at most this far below the stronger
    unison_max_partial: int = 16              # our choice, Q-02: partials 1 .. this are looked at ...
    unison_f_max_hz: float = 4000.0           # our choice, Q-02: ... below this frequency
    unison_min_partials: int = 4              # our choice, Q-02: fewer testable partials give no verdict
    unison_min_share: float = 0.6             # our choice, Q-02: share of the tested partials that must be double with a similar gap
    unison_gap_tolerance: float = 0.5         # our choice, Q-02: "similar" = within this fraction of the median gap; the gap at partial 1 may also be at most this much smaller (one string: about nothing)


# --------------------------------------------------------------------------------------------- tuning methods
@dataclass(frozen=True)
class RailsbackSettings:
    w_oct: float = 1.0                        # our choice, RB-02: weight of the octave equations
    w_smooth: float = 0.01                    # our choice, RB-02: weight of the curvature penalty
    anchor_midi: int = 69                     # our choice: A4 = 440 Hz is the zero point (nearest recorded note if missing)
    anchor_weight: float = 1e3                # our choice, RB-02: how hard the anchor is pinned
    ridge: float = 1e-9                       # our choice, RB-02: numerical ridge so the system is defined for few notes
    max_hole_keys: int = 18                   # our choice, RB-05: from A4 outward, no value more than this many keys past the last note with an octave equation
    # Which partial pair is matched in an octave, per register: (from_midi, p, q) = from this LOWER note upward,
    # partial p of the lower note is matched to partial q of the note an octave above.  The last entry whose
    # from_midi <= the lower note applies.  (0, 2, 1) everywhere = the 2:1 octave.
    octave_pairs: tuple[tuple[int, int, int], ...] = ((0, 2, 1),)   # Tuovinen 2019 sec. 5.2 (rule of electronic tuners), RB-01, RB-03


@dataclass(frozen=True)
class CriSettings:
    """`cri`: MAT (Hodgkinson et al. 2009) + CRI (Tuovinen et al. 2019), engine/cri.py, CRI-05."""
    mat_n_fft: int = 65536                    # Hodgkinson 2009, Sec. 2.3: 2^15 or 2^16 samples for the piano
    mat_band_f0: float = 1.0 / 32.0           # Hodgkinson 2009, Sec. 2.4: the search band spans a 16th of f0
    mat_min_band_bins: float = 2.0            # same: the band spans 4 bins
    b_start: float = 1e-3                     # Tuovinen 2019 (thesis, Fig. 18): first estimate of B; later keys start from a tuned neighbour
    max_interval_spread_cents: float = 40.0   # our choice, CRI-05, chosen on four pianos: a key whose intervals' own targets differ by more gets no value


@dataclass(frozen=True)
class EptSettings:
    """`entropy_ept`: the Entropy Piano Tuner (engine/ept.py), values and file names from its source (ENT-18).  Only what a
    calibration might vary is a setting; the rest of its constants are in the code next to the formula they belong to."""
    seed: int = 42                            # our choice, ENT-04 (the program draws a random seed)
    max_trials: int = 500_000                 # our choice, ENT-04: safety cap, the program has none (its progress rule ends a run after thousands)
    steps_to_finish: int = 100                # entropyminimizer.cpp: accuracy "standard"
    bin_fmin_hz: float = 20.601722            # key.cpp: frequency of the lowest 1-cent bin
    n_bins: int = 10800                       # key.cpp: 9 octaves
    hearing_threshold: float = 1e-7           # auditorypreprocessing.cpp convertToSPLA: I0, for spectra with sum 1
    mollifier_a: float = 55.0                 # auditorypreprocessing.cpp applyMollifier: df = a/f + f/b (Hz)
    mollifier_b: float = 2000.0
    b_extrap_first_offset: int = 8            # auditorypreprocessing.cpp extrapolateInharmonicity: from A4 - 8 keys up
    b_extrap_outlier_ln: float = 0.2          # same: a B further than this (in ln) from the line counts as missing


@dataclass(frozen=True)
class Szwajcowski2020Settings:
    """`entropy`: Szwajcowski and Pilch (2020), section 4 (engine/szwajcowski2020.py, ENT-20)."""
    seed: int = 42                            # our choice, ENT-04
    octave_limits: tuple[tuple[int, int], ...] = ((-100, -20), (-60, -10), (-40, 0), (-20, 10), (0, 0), (-10, 20), (0, 40), (10, 60))
    #   ^ Table 1, one (low, high) pair in cents per scientific octave 0..7
    top_midi: int = 105                       # sec. 4.5-4.6: A7 and C8 are not searched
    bin_fmin_hz: float = 25.0                 # sec. 4.2
    n_bins: int = 10166                       # sec. 4.2: m = 0..10165
    pad_bins: int = 100                       # sec. 4.2
    gauss_width_cents: int = 35               # sec. 4.2
    gauss_sigma_cents: float = 5.0            # sec. 4.2
    reference_level: float = 1e-12            # Eq. 6, for samples within +-1 and the spectrum divided by its length (ENT-20)
    reference_peak: float = 0.11              # measured: median peak of the paper's recordings (K18, mf, mono); louder or softer pianos shift the level as much (ENT-20)
    particles: int = 30                       # sec. 4.4
    stall_iterations: int = 30                # sec. 4.4
    agree_cents: int = 2                      # sec. 4.6: three results within this at every note
    max_runs: int = 60                        # our choice: safety cap on the repeats (the paper has none)
    inertia: float = 1.0                      # this and the next four: defaults of the Yarpiz script (YPEA102) the paper cites, from memory, not checked
    inertia_damping: float = 0.99
    personal_weight: float = 1.5
    social_weight: float = 2.0
    velocity_share: float = 0.1               # velocity limit as a share of the search range


@dataclass(frozen=True)
class TuningSettings:
    """Shared by every tuning method."""
    # B plausibility band applied by every tuning method (b_plausible), on top of the measurement-stage b_is_valid, BV-01:
    b_min_abs: float = 1e-6                   # our choice, BV-01: no piano string has B below this (bass B is about 1e-5 and up)
    b_max_abs: float = 5e-2                   # our choice, BV-01: highest treble B seen is about 1e-2; Hinrichsen 2012 Fig. 4 shows up to 0.4 only for the extreme treble
    b_low_factor: float = 30.0                # our choice, BV-01: B below (Young 1952 trend for the key) / this is rejected (PIT-06 prior, extended down the keyboard)
    # "Best B per note" (engine/b_select.py), shared by railsback_best, modelled_b and the entropy methods:
    b_agree_ratio: float = 1.5                # our choice, RB-04: geometric mean of PFD and NMF B when they agree within this factor, else PFD
    b_neighbour_check: bool = True            # our choice, ENT-15 / B-01: drop a B that disagrees with its neighbours (not for railsback_pfd / _nmf)
    b_neighbour_keys: int = 6                 # our choice: neighbours are the other notes within +-this many keys ...
    b_neighbour_keys_max: int = 12            # ... the window grows by 2 up to this when fewer than b_neighbour_min have a B (sparse treble)
    b_neighbour_min: int = 3                  # our choice: fewest neighbours for a verdict
    b_neighbour_factor: float = 2.0           # our choice: outlier when further than this factor from the neighbours' trend-free median (Iowa 27: PFD 11x; genuine scatter about 1.3x)
    exclude_doubtful: bool = True             # our choice, TUN-01: notes whose recording is "suspect" feed no curve, except in entropy_ept (ENT-18)


# --------------------------------------------------------------------------------------------- the whole set
GROUPS: dict[str, type] = {"measurement": MeasurementSettings, "quality": QualitySettings,
                           "railsback": RailsbackSettings, "cri_intervals": CriSettings,
                           "ept": EptSettings,
                           "szwajcowski2020": Szwajcowski2020Settings, "tuning": TuningSettings, "modelled_b": CurveSettings}
# which groups decide a tuning method's output (the measurement stage is a separate cache key)
METHOD_GROUPS = {"entropy": ("szwajcowski2020", "tuning"),
                 "entropy_ept": ("ept", "tuning"),
                 "cri": ("cri_intervals", "tuning"), "railsback_pfd": ("railsback", "tuning"),
                 "railsback_nmf": ("railsback", "tuning"), "railsback_best": ("railsback", "tuning"),
                 "modelled_b": ("modelled_b", "tuning")}
MEASUREMENT_GROUPS = ("measurement", "quality")
# Groups of methods that were rewritten under a new group name.  Stored runs may still carry them; they are ignored, and a run
# whose method now has a group its settings lack is out of date (`lacks_method_group`), while runs of other methods are not.
RETIRED_GROUPS = ("entropy", "entropy_unbounded", "entropy_ept", "cri", "cri_tuovinen2019")
# Groups of methods that were taken out.  Runs of OTHER methods stored before carry them too: ignored, and nothing is out of date.
REMOVED_GROUPS = ("hinrichsen2012",)


def _hash(obj) -> str:
    text = json.dumps(obj, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return hashlib.sha256(text.encode()).hexdigest()[:12]


@dataclass(frozen=True)
class Settings:
    measurement: MeasurementSettings = field(default_factory=MeasurementSettings)
    quality: QualitySettings = field(default_factory=QualitySettings)
    railsback: RailsbackSettings = field(default_factory=RailsbackSettings)
    cri_intervals: CriSettings = field(default_factory=CriSettings)
    ept: EptSettings = field(default_factory=EptSettings)
    szwajcowski2020: Szwajcowski2020Settings = field(default_factory=Szwajcowski2020Settings)
    tuning: TuningSettings = field(default_factory=TuningSettings)
    modelled_b: CurveSettings = field(default_factory=CurveSettings)

    def to_dict(self) -> dict:
        return json.loads(json.dumps(asdict(self)))        # tuples -> lists, plain JSON types

    @functools.cached_property
    def _dict(self) -> dict:
        """to_dict() once, for the hashes: they are asked for on every request, and settings never change.  Read only."""
        return self.to_dict()

    def hash(self) -> str:
        """sha256 of the canonical JSON of the fully resolved settings, first 12 hex characters."""
        return _hash(self._dict)

    def measurement_hash(self) -> str:
        """Hash of the settings that decide what is MEASURED from a WAV (groups measurement and quality)."""
        return _hash({g: self._dict[g] for g in MEASUREMENT_GROUPS})

    def method_hash(self, algorithm: str) -> str:
        """Hash of the settings that decide how tuning method `algorithm` turns measurements into a curve."""
        if algorithm not in METHOD_GROUPS:
            raise SettingsError(f"unknown tuning method {algorithm!r}")
        return _hash({g: self._dict[g] for g in METHOD_GROUPS[algorithm]})

    def with_overrides(self, overrides: dict[str, object]) -> "Settings":
        """overrides: {"group.field": value}.  Values are type-checked; unknown keys raise SettingsError."""
        groups = {g: getattr(self, g) for g in GROUPS}
        for key, value in overrides.items():
            g, _, name = key.partition(".")
            if g not in GROUPS or not name:
                raise SettingsError(f"unknown settings group in {key!r} (groups: {', '.join(GROUPS)})")
            hints = _hints(GROUPS[g])
            if name not in hints:
                raise SettingsError(f"unknown setting {key!r} (settings of {g}: {', '.join(hints)})")
            groups[g] = replace(groups[g], **{name: _coerce(value, hints[name], key)})
        return Settings(**groups)

    @staticmethod
    def from_dict(d: dict) -> "Settings":
        """Inverse of to_dict (for stored resolved settings).  Missing groups/fields = defaults; unknown = error."""
        if not isinstance(d, dict):
            raise SettingsError("settings must be an object")
        d = {g: v for g, v in d.items() if g not in RETIRED_GROUPS + REMOVED_GROUPS}
        bad = [k for k in d if k not in GROUPS]
        if bad:
            raise SettingsError(f"unknown settings group(s): {', '.join(bad)}")
        flat = {}
        for g, values in d.items():
            if not isinstance(values, dict):
                raise SettingsError(f"settings group {g!r} must be an object")
            for name, v in values.items():
                flat[f"{g}.{name}"] = v
        return Settings().with_overrides(flat)


DEFAULT_SETTINGS = Settings()


def lacks_method_group(stored: dict, algorithm: str) -> bool:
    """True when stored settings carry a retired group and miss a group the method uses today: it was rewritten since."""
    return any(g in stored for g in RETIRED_GROUPS) and any(g not in stored for g in METHOD_GROUPS.get(algorithm, ()))


@functools.cache          # resolving the annotations is slow, and a settings class never changes while running
def _hints(cls) -> dict:
    return typing.get_type_hints(cls)


def _coerce(v, tp, path):
    """Check `v` against the declared type and return it in canonical form (float for float, tuple for tuple)."""
    origin = typing.get_origin(tp)
    if origin is None:
        if tp is bool:
            if not isinstance(v, bool):
                raise SettingsError(f"{path}: expected true/false, got {v!r}")
            return v
        if tp is int:
            if isinstance(v, bool) or not isinstance(v, int):
                raise SettingsError(f"{path}: expected an integer, got {v!r}")
            return v
        if tp is float:
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
                raise SettingsError(f"{path}: expected a number, got {v!r}")
            return float(v)
        if tp is str:
            if not isinstance(v, str):
                raise SettingsError(f"{path}: expected a string, got {v!r}")
            return v
        raise SettingsError(f"{path}: unsupported setting type {tp}")
    if origin is tuple:
        if not isinstance(v, (list, tuple)):
            raise SettingsError(f"{path}: expected a list, got {v!r}")
        args = typing.get_args(tp)
        if len(args) == 2 and args[1] is Ellipsis:
            return tuple(_coerce(x, args[0], f"{path}[{i}]") for i, x in enumerate(v))
        if len(v) != len(args):
            raise SettingsError(f"{path}: expected {len(args)} values, got {len(v)}")
        return tuple(_coerce(x, a, f"{path}[{i}]") for i, (x, a) in enumerate(zip(v, args)))
    raise SettingsError(f"{path}: unsupported setting type {tp}")


# --------------------------------------------------------------------------------------------- one rule for "is this B usable"
def b_is_valid(b, m: MeasurementSettings | None = None) -> bool:
    """False for B values that are algorithm failures: missing, at or below the floor (PFD/NMF floor value, not a
    measurement) or at/above the ceiling (physically unreasonable).  The one rule used by the engine AND by Railsback."""
    m = m or MeasurementSettings()
    if b is None or b <= m.b_floor:
        return False
    if b >= m.b_ceiling:
        return False
    return True


def b_prior(midi: float, m: MeasurementSettings | None = None) -> float:
    """Young (1952) trend used as the B prior since PIT-06: B(MIDI 60) = b_prior_midi60, doubling every eight semitones."""
    m = m or MeasurementSettings()
    return young_b(midi, m.young)


def b_plausible(b, midi: int | None, m: MeasurementSettings | None = None, t: "TuningSettings | None" = None) -> bool:
    """The rule the TUNING METHODS use (engine, Railsback, modelled_b): b_is_valid, and in addition B inside a band:
    at least max(b_min_abs, trend(key) / b_low_factor) and at most b_max_abs.  The upper limit is global because the
    B of wound bass strings runs ABOVE the plain-string trend (CP70 E1: 1.9e-3 against a trend of 7e-5).  Stored
    analysis rows are not changed by this: only what the methods accept."""
    m, t = m or MeasurementSettings(), t or TuningSettings()
    if not b_is_valid(b, m):
        return False
    lo = t.b_min_abs if midi is None else max(t.b_min_abs, b_prior(midi, m) / t.b_low_factor)
    return lo <= b <= t.b_max_abs


# --------------------------------------------------------------------------------------------- engine version
_version_cache: list[str] = []


def engine_version() -> str:
    """$ENGINE_VERSION (set in the Docker image, which has no git), else the git short sha of the code (with '+dirty'
    when the engine has uncommitted changes), else a version constant."""
    if not _version_cache and os.environ.get("ENGINE_VERSION"):
        _version_cache.append(os.environ["ENGINE_VERSION"])
    if not _version_cache:
        v = ENGINE_VERSION_FALLBACK
        try:
            here = Path(__file__).resolve().parent
            sha = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=here, capture_output=True, text=True,
                                 timeout=5)
            if sha.returncode == 0 and sha.stdout.strip():
                v = sha.stdout.strip()
                dirty = subprocess.run(["git", "status", "--porcelain", "--", "."], cwd=here, capture_output=True,
                                       text=True, timeout=5)
                if dirty.returncode == 0 and dirty.stdout.strip():
                    v += "+dirty"
        except Exception:  # noqa: BLE001 -- no git: the constant is the version
            pass
        _version_cache.append(v)
    return _version_cache[0]
