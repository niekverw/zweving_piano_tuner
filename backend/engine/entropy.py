"""What the two entropy methods share, and the one entry point that runs them.

Each method is its own module and borrows nothing from the others:
    entropy_ept        ept.py              the Entropy Piano Tuner program (Hinrichsen and Wick)
    entropy            szwajcowski2020.py  Szwajcowski and Pilch (2020)
Both tune the FIRST PARTIAL f1 of a note; this program reports the model fundamental f0 (f1 = f0 sqrt(1+B)), A4 = 0.
`run_entropy_method` converts at the end, in one place."""
from __future__ import annotations

import math

import librosa
import numpy as np
import soundfile as sf

from .models import TuningResult
from .settings import Settings, b_prior
from .tuning_report import reason

SAMPLE_RATE = 44100


def a_weight_db(f) -> np.ndarray:
    """2.0 + 20 log10 R_A(f)   (Hinrichsen 2012 Eq. 8-9; the Entropy Piano Tuner uses the same constants)."""
    f2 = np.asarray(f, dtype=float) ** 2
    ra = 12200.0 ** 2 * f2 * f2 / ((f2 + 20.6 ** 2) * (f2 + 12200.0 ** 2) * np.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)))
    return 2.0 + 20.0 * np.log10(ra)


def load_mono(path: str) -> tuple[np.ndarray, int]:
    """Mono samples within +-1 at 44.1 kHz."""
    y, sr = sf.read(path)
    if y.ndim > 1:
        y = y.mean(axis=1)
    if sr != SAMPLE_RATE:
        y = librosa.resample(y, orig_sr=sr, target_sr=SAMPLE_RATE)
    return y.astype(float), SAMPLE_RATE


def log_bins(power: np.ndarray, seconds: float, shift_cents: float, fmin: float, n_bins: int) -> np.ndarray:
    """Every FFT component q (frequency q/T) added to the 1-cent bin nearest to it, the note first lowered by shift_cents."""
    q = np.arange(1, len(power))
    i = np.rint(1200.0 * np.log2(q / seconds / fmin) - shift_cents).astype(int)
    ok = (i >= 0) & (i < n_bins)
    return np.bincount(i[ok], weights=power[1:][ok], minlength=n_bins).astype(float)


def f1_offset_cents(B: float) -> float:
    """How far the first partial lies above the model fundamental."""
    return 600.0 * math.log2(1.0 + B)


def run_entropy_method(algorithm: str, wav_paths: dict[int, str], f0_cents: dict[int, float | None], b_values: dict[int, float | None],
                       doubtful: dict[int, str], seed: int, max_trials: int | None, st: Settings) -> TuningResult:
    """f0_cents / b_values: this program's own measurements.  The 2020 paper measures the first partial another way; its method
    here takes ours and leaves doubtful notes out (TUN-01).  The Entropy Piano Tuner measures every recording itself."""
    from . import ept, szwajcowski2020
    notes: dict[int, list[dict]] = {}
    excluded: list[int] = []
    B = {m: (b_values.get(m) or b_prior(m, st.measurement)) for m in range(21, 109)}
    if algorithm == "entropy_ept":
        f1_dev, info, notes = ept.tune(wav_paths, seed, st.ept, max_trials=max_trials)
        B.update({m: b for m, b in info["B"].items() if not b_values.get(m)})
        at_limit = info["at_limit"]
        for m in at_limit:
            notes[m] = [reason("tolerance_edge")]
    else:
        f1 = {}
        for m in sorted(wav_paths):
            if st.tuning.exclude_doubtful and m in doubtful:
                notes[m] = [reason("doubtful_recording")]
                excluded.append(m)
            elif f0_cents.get(m) is None:
                notes[m] = [reason("pitch_not_measured")]
            else:
                f1[m] = float(f0_cents[m]) + f1_offset_cents(B[m])
        if len(f1) < 2:
            raise ValueError("Fewer than 2 notes with a measured pitch: nothing to optimise")
        if algorithm == "entropy":
            f1_dev, info = szwajcowski2020.tune(wav_paths, f1, B, seed, st.szwajcowski2020)
            at_limit = info["at_limit"]
            for code, midis in (("no_octave_partner", info["no_octave_partner"]), ("not_agreed", info["not_agreed"]),
                                ("search_limit", at_limit), ("from_partials", info["from_partials"])):
                notes.update({m: [reason(code)] for m in midis})
        else:
            raise ValueError(f"Unknown algorithm: {algorithm}")
    a4 = f1_offset_cents(B[69])
    deviations = {m: v if m == 69 else v - f1_offset_cents(B[m]) + a4 for m, v in sorted(f1_dev.items())}
    return TuningResult(algorithm=algorithm, deviations=deviations, used=sorted(f1_dev), at_limit=at_limit, excluded=excluded,
                        notes=notes, info={"seed": seed, **info})
