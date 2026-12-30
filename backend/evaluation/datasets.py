"""Dataset registry + Part 3 (known-cents shifts of real Iowa notes by high-quality resampling)."""
from __future__ import annotations

import json
from fractions import Fraction
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

from .paths import IOWA_WAV, SHIFTED, SYNTH
from . import synth
from .iowa import unusable_notes


def shift_audio(x: np.ndarray, cents: float) -> tuple[np.ndarray, float]:
    """Raise pitch by `cents` by resampling (playback-rate change; all partials scale by r, so f0 moves by exactly
    the same cents and B is unchanged; duration changes by 1/r and the spectral envelope moves with the pitch --
    a known artefact of this method).  r is approximated by a rational up/down with limit_denominator(4000)
    (achieved shift differs from the request by < 1e-3 cent; the ACHIEVED value is the truth); the achieved shift 1200*log2(down/up) is returned.
    Polyphase FIR (Kaiser, scipy resample_poly default) => anti-aliased."""
    r = 2.0 ** (cents / 1200.0)
    fr = Fraction(r).limit_denominator(4000)
    up, down = fr.denominator, fr.numerator       # output = input resampled by up/down -> pitch factor down/up
    y = resample_poly(x, up, down, window=("kaiser", 12.0))
    achieved = 1200.0 * np.log2(down / up)
    return y, float(achieved)


def make_shifted(shifts_cents=(-25.0, 25.0), midis=range(21, 109), force=False) -> dict:
    """Write data/samples/shifted/{tag}/note_*.wav + truth.json ({midi: achieved_shift_cents})."""
    res = {}
    for c in shifts_cents:
        tag = f"iowa_{c:+.0f}c"
        d = SHIFTED / tag
        d.mkdir(parents=True, exist_ok=True)
        tp = d / "truth.json"
        truth = json.loads(tp.read_text()) if tp.exists() and not force else {}
        for m in midis:
            src = IOWA_WAV / f"note_{m:03d}.wav"
            dst = d / f"note_{m:03d}.wav"
            if not src.exists() or (dst.exists() and str(m) in truth and not force):
                continue
            x, sr = sf.read(str(src))
            y, ach = shift_audio(x, c)
            sf.write(str(dst), y, sr, subtype="PCM_16")
            truth[str(m)] = {"shift_cents": ach, "requested": c}
        tp.write_text(json.dumps(truth, indent=1))
        res[tag] = d
    return res


def wav_map(d: Path, skip_unusable: bool = False) -> dict[int, str]:
    skip = set(unusable_notes()) if skip_unusable else set()
    return {int(p.stem.split("_")[1]): str(p) for p in sorted([*d.glob("note_*.wav"), *d.glob("note_*.flac")])
            if int(p.stem.split("_")[1]) not in skip}


def registry(include_shifted=True) -> dict[str, dict]:
    """name -> {wavs, truth_kind, dir}"""
    ds = {}
    for v in synth.VARIANTS:
        d = SYNTH / v
        if d.exists():
            ds[f"synth_{v}"] = {"wavs": wav_map(d), "kind": "synth", "dir": d}
    if IOWA_WAV.exists():
        ds["iowa"] = {"wavs": wav_map(IOWA_WAV, True), "kind": "iowa", "dir": IOWA_WAV}
    if include_shifted and SHIFTED.exists():
        for d in sorted(SHIFTED.iterdir()):
            if d.is_dir():
                ds[d.name] = {"wavs": wav_map(d, True), "kind": "shifted", "dir": d}
    return ds
