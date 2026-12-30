from dataclasses import dataclass, field
from typing import Any, Optional

# CONVENTION (whole code base): `f0` is the MODEL FUNDAMENTAL of f_n = n*f0*sqrt(1+B*n^2) (see engine/pitch.py).
# Every value named f0_hz / cents_deviation and every TuningResult.deviations entry refers to f0, never to the
# first partial f1 = f0*sqrt(1+B).  None always means "not measured"; no value is ever substituted by the
# expected pitch, 0.0, 999 or 1e-12.


@dataclass
class NoteAnalysis:
    midi_note: int
    f0_et_hz: float
    f0_hz: Optional[float] = None               # model fundamental, None = not measured
    cents_deviation: Optional[float] = None     # 1200*log2(f0/f0_et)
    f1_hz: Optional[float] = None               # first partial f0*sqrt(1+B) (None if B unknown)
    f0_sigma_cents: Optional[float] = None      # sigma of f0 (PIT-09: engine.pitch.f0_margin_cents makes the +-); None = unknown
    f0_estimated: Optional[bool] = None         # f0 rests on an assumed B (PIT-09); None = no f0
    B: Optional[float] = None                   # PFD inharmonicity (None = not valid)
    B_source: Optional[str] = None              # "pfd" | "partial_fit" | None: where `B` comes from
    b_confidence: Optional[str] = None          # "high" (PFD, or partial fit with >=6 partials) | "low" (partial fit, 4-5 partials) | None (no B)
    b_pfd_converged: bool = False               # PFD stopped by itself with >=4 partials and rms <= 10 cents
    pfd_info: dict = field(default_factory=dict)
    B_fit: Optional[float] = None               # B from the partial least-squares fit of engine.pitch
    B_assumed: Optional[float] = None           # treble, too few partials: B assumed for the f0 fit (Young prior); NOT a measurement
    B_joint: Optional[float] = None             # Joint NMF B (None = not valid)
    b_joint_valid: bool = False
    f0_hz_joint: Optional[float] = None
    partials_hz: list = field(default_factory=list)
    partials_amplitude: list = field(default_factory=list)
    partials_hz_joint: list = field(default_factory=list)
    partials_amplitude_joint: list = field(default_factory=list)
    snr_db: Optional[float] = None              # None if there is no pre-onset noise reference
    onset_s: float = 0.0
    duration_s: float = 0.0
    pyin_voiced_ratio: float = 0.0
    pyin_f0_hz: Optional[float] = None          # cross-check only
    f0_confidence: Optional[float] = None       # = pyin_voiced_ratio (kept for the stored column)
    fft_peak_hz: Optional[float] = None
    noise_floor_db: Optional[float] = None
    decay_tau_s: Optional[float] = None         # None = no measurable decay
    spectral_centroid_hz: Optional[float] = None
    stretch_factor: Optional[float] = None
    pitch: Any = None                           # engine.pitch.PitchFit
    checks: list = field(default_factory=list)  # engine.quality checks (dicts)
    suspect: bool = False
    suspect_reasons: str = ""
    unison_split_cents: float | None = None   # gap between two strings of this note when it is an out-of-tune unison (engine/unison.py)
    seconds: float = 0.0


@dataclass
class TuningResult:
    algorithm: str
    deviations: dict[int, float]    # midi_note -> cents deviation of the model fundamental f0 from 12-ET (A4=440)
    # per-note provenance (engine-level; persisting it comes later):
    #   used:      note's own measurement entered the result
    #   filled:    value interpolated / extrapolated (not measured); reasons in `notes`
    #   at_limit:  optimiser ended on a search limit
    used: list = field(default_factory=list)
    filled: list = field(default_factory=list)
    at_limit: list = field(default_factory=list)
    excluded: list = field(default_factory=list)       # doubtful notes (recording "suspect") left out by settings.tuning.exclude_doubtful
    notes: dict = field(default_factory=dict)          # {midi: [reason]}, engine/tuning_report.py
    info: dict = field(default_factory=dict)
