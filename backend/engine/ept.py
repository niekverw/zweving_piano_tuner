# Copyright 2018 Haye Hinrichsen, Christoph Wick (Entropy Piano Tuner, https://gitlab.com/tp3/Entropy-Piano-Tuner)
# Modified: ported from C++ to Python for Zweving, 2026.
#
# This file is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as
# published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
# It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU General Public License (LICENSE) for more details.
"""The Entropy Piano Tuner (Hinrichsen and Wick, GPL v3+, https://gitlab.com/tp3/Entropy-Piano-Tuner, commit f9181865), from
the recording to the curve.  Checked against the program itself: tests/test_ept.py holds values computed by its own C++ code.

File names in the comments are those of the source: signalanalyzer (SA), fftanalyzer (FA), mathtools (MT),
auditorypreprocessing (AP), entropyminimizer (EM), piano/key (KEY), piano/piano (PI).
Pitches are of the FIRST PARTIAL f1 in cents against equal temperament, as in the program.
Where this differs from the program: docs/deviations.md, ENT-18."""
from __future__ import annotations

import math

import numpy as np
import soundfile as sf
import librosa
from scipy.signal import lfilter
from scipy.special import xlogy

from .entropy import SAMPLE_RATE, a_weight_db
from .settings import EptSettings
from .tuning_report import reason

LO, HI, A4 = 21, 108, 69          # the program's standard keyboard: 88 keys, A4 = key 48


def et_freq(midi: int) -> float:
    return 440.0 * 2.0 ** ((midi - A4) / 12.0)


def bin_freq(m, cfg: EptSettings):
    """KEY IndexToFrequency"""
    return cfg.bin_fmin_hz * 2.0 ** (np.asarray(m, dtype=float) / 1200.0)


def bin_index(f, cfg: EptSettings):
    """KEY FrequencyToRealIndex"""
    return 1200.0 * np.log2(np.asarray(f, dtype=float) / cfg.bin_fmin_hz)


def _round(x: float) -> int:
    return int(math.floor(abs(x) + 0.5) * (1 if x >= 0 else -1))          # C lround


# ------------------------------------------------------------------------------------------------ recording -> spectrum
def preprocess_signal(y: np.ndarray, sr: int) -> np.ndarray:
    """SA signalPreprocessing: no DC or subsonic sound, silence before the note cut, the volume made constant over time (so a
    slowly decaying partial counts for its whole duration), faded at both ends."""
    s = y - y.mean()
    a = 10.8828 * 5.0 / sr
    s = s - lfilter([a], [1.0, a - 1.0], s)
    trigger = min(0.2, float(np.abs(s).max()) ** 2 / 100.0)               # AudioRecorder::cutSilence
    w = sr // 40
    n = len(s) // w
    if n >= 2:
        loud = np.nonzero((s[:n * w].reshape(n, w) ** 2).mean(axis=1) >= trigger)[0]
        s = s[(loud[0] if len(loud) else n) * w:]
    if len(s) == 0:
        return s
    e0 = 2.0 * float(np.mean(s[:min(len(s), sr // 5)] ** 2))
    g = 50.0 / sr
    e = s * s
    for _ in range(3):
        e, _z = lfilter([g], [1.0, g - 1.0], e, zi=[(1.0 - g) * e0])
    s = s / (np.sqrt(np.abs(e)) + 0.001)
    b = len(s) // 50
    ramp = np.arange(b) / max(b, 1)
    s[:b] *= ramp
    s[len(s) - b:] *= ramp[::-1]
    return s


def log_spectrum(power: np.ndarray, sr: int, cfg: EptSettings) -> np.ndarray:
    """FA constructLogBinnedSpectrum / MT coarseGrainSpectrum: the area under the FFT power between the edges of each 1-cent
    bin (parts of an FFT line included), times (f_lower f_upper)^(1/4) in FFT units; normalised to sum 1."""
    edges = 2.0 * len(power) / sr * bin_freq(np.arange(cfg.n_bins + 1) - 0.5, cfg)
    area = np.interp(edges + 0.5, np.arange(len(power) + 1), np.concatenate([[0.0], np.cumsum(power)]))
    sp = np.diff(area) * (edges[1:] * edges[:-1]) ** 0.25
    return sp / sp.sum()


# ------------------------------------------------------------------------------------------------ f1 and B of one note
def expected_frequency(midi: int) -> float:
    """FA estimateFrequency: an average stretch curve."""
    d = midi - A4
    c = 0.000019394 + 0.079694594 * d - 0.003718646 * d ** 2 + 0.000450934 * d ** 3 + 0.000003724 * d ** 4
    return 2.0 ** (d / 12.0 + c / 1200.0) * 440.0


def accurate_peak(power: np.ndarray, sr: int, f: float, cents: float = 5.0) -> float:
    """FA findAccuratePeakFrequency: the highest FFT line within +-cents."""
    b = 2.0 * len(power) / sr
    factor = 1.0 + 0.000577623 * cents
    q1, q2 = _round(b * f / factor), _round(b * f * factor)
    if not (q1 > 0 and q2 < len(power)) or q2 <= q1:
        return f
    return (q1 + int(np.argmax(power[q1:q2]))) / b


def estimate_b(power: np.ndarray, sr: int, sp: np.ndarray, f: float, cfg: EptSettings) -> float:
    """FA estimateInharmonicity: the B for which the partials, laid on top of each other, have the lowest Renyi entropy
    (order 0.1).  Scanned from 1/5 to 5 times an average piano's B, so in the bass it cannot exceed 5e-4.  Above 1 kHz from
    partials 1 and 2; above 2250 Hz not measured (0)."""
    if f < 20 or f > 2250:
        return 0.0
    if f > 1000:
        z = (accurate_peak(power, sr, 2.0174 * f, 15.0) / f) ** 2
        return 0.0 if z > 4.4 or z < 4 else (4.0 - z) / (z - 16.0)
    expected = math.exp(-15.45 + 1.354 * math.log(f)) if f > 100 else 0.000099575
    n = np.arange(1, _round(4.0 * (8.0 - math.log(f))) + 1)
    width = 80
    best, h_min = 0.0, math.inf
    b = expected / 5.0
    while b <= expected * 5.0:
        m = bin_index(n * f * np.sqrt((1.0 + b * n * n) / (1.0 + b)), cfg)
        m = m[(m - width // 2 > 0) & (m + width // 2 < cfg.n_bins)]
        parts = sp[(m[:, None] + np.arange(width) - width // 2).astype(int)] ** 2
        total = (parts / parts.sum(axis=1, keepdims=True)).sum(axis=0)
        total = total / total.sum()
        h = abs(math.log(float((total ** 0.1).sum())) / 0.9)
        if h < h_min:
            h_min, best = h, b
        b *= 1.03
    return best


def analyse_note(y: np.ndarray, sr: int, midi: int, cfg: EptSettings):
    """(f1 in Hz, B or 0, log spectrum) as the program measures them (FA analyse), or None when it finds no usable pitch.
    The lowest octaves are measured on partial 4 or 2."""
    s = preprocess_signal(y, sr)
    if len(s) < sr // 10:
        return None
    power = np.abs(np.fft.rfft(s)) ** 2
    if not power.sum() > 0:
        return None
    sp = log_spectrum(power, sr, cfg)
    factor = 4.0 if A4 - midi > 36 else 2.0 if A4 - midi > 24 else 1.0
    m = _round(float(bin_index(factor * expected_frequency(midi), cfg)))
    peak = m - 40 + int(np.argmax(sp[m - 40:m + 40]))
    f = float(bin_freq(peak, cfg)) / factor
    if not 20 < f < 6000:
        return None
    B = estimate_b(power, sr, sp, f, cfg)
    f = accurate_peak(power, sr, factor * f) / factor / math.sqrt((1.0 + B * factor * factor) / (1.0 + B))
    return f, B, sp


# ------------------------------------------------------------------------------------------------ preparation of the spectra
def expected_inharmonicity(f: float) -> float:
    """PI getExpectedInharmonicity"""
    return math.exp(-15.45 + 1.354 * math.log(f)) if f > 100 else math.exp(-2.622 - 1.431 * math.log(f))


def extrapolate_inharmonicity(B: dict[int, float], cfg: EptSettings) -> dict[int, float]:
    """AP extrapolateInharmonicity: from A4 - 8 keys up, a running straight line through ln B; a missing B, or one further than
    outlier_ln from the line, takes the value of the line.  Below that the program uses what it measured.  A key that was not
    recorded (the program refuses to run then) takes ln B from the recorded keys around it."""
    out: dict[int, float] = {}
    first = A4 - cfg.b_extrap_first_offset
    known = [m for m in sorted(B) if B[m] > 0 and m < first]
    for m in range(LO, first):
        if m in B:
            out[m] = B[m]
        elif known:
            out[m] = math.exp(float(np.interp(m, known, [math.log(B[k]) for k in known])))
        else:
            out[m] = expected_inharmonicity(et_freq(m))
    K = Y = KK = KY = N = line = 0.0
    for m in range(first, HI + 1):
        if N > 1:
            a = (N * KY - K * Y) / (N * KK - K * K)
            line = math.exp(a * m + (KK * Y - K * KY) / (N * KK - K * K))
        b = B.get(m, 0.0)
        if b > 0 and not (line > 0 and N > 5 and abs(math.log(b / line)) > cfg.b_extrap_outlier_ln):
            y = math.log(b)
            K += m; Y += y; KK += m * m; KY += m * y; N += 1
            out[m] = b
        else:
            line = line or expected_inharmonicity(et_freq(m))
            out[m] = line
    return out


def partial_number(f, f1: float, B: float):
    """AP getInharmonicPartialIndex: inverse of f_n = f1 n sqrt((1+B n^2)/(1+B))."""
    x = np.asarray(f, dtype=float) / f1
    return x if B == 0 else math.sqrt(0.5) * np.sqrt((np.sqrt(1.0 + 4.0 * B * (1.0 + B) * x * x) - 1.0) / B)


def mollify(spectrum: np.ndarray, cfg: EptSettings) -> np.ndarray:
    """AP applyMollifier: Gaussian exp(-(d/dm)^2) over +-3 dm, dm = the bins in df = 55/f + f/2000 Hz, normalised."""
    M = len(spectrum)
    m = np.arange(M)
    f = bin_freq(m, cfg)
    dm = np.maximum(0, np.floor(bin_index(f + cfg.mollifier_a / f + f / cfg.mollifier_b, cfg) + 0.5).astype(int) - m)
    source, ones = spectrum.copy(), np.ones(M)
    source[0] = ones[0] = 0.0
    out = spectrum.copy()
    for d in np.unique(dm[dm > 0]):
        at = np.nonzero(dm == d)[0]
        lo, hi = at[0], at[-1] + 1
        pad = 3 * d
        a, b = max(lo - pad, 0), min(hi + pad, M)
        left, right = a - (lo - pad), (hi + pad) - b
        kernel = np.exp(-(np.arange(-pad, pad + 1) / d) ** 2)
        num = np.convolve(np.pad(source[a:b], (left, right)), kernel, mode="valid")
        den = np.convolve(np.pad(ones[a:b], (left, right)), kernel, mode="valid")
        out[at] = num[at - lo] / den[at - lo]
    return out


def prepare_spectrum(sp: np.ndarray, f1: float, B: float, B_above_a4: float, midi: int, cfg: EptSettings) -> np.ndarray:
    """AP, in the order of EM performAuditoryPreprocessing: comb around the partials (with the measured B), cut below f1,
    A-weighting with everything under 0 dBA removed, partials 2-6 redrawn above A4 (with the extrapolated B), smoothing."""
    M = len(sp)
    f = bin_freq(np.arange(M), cfg)
    sp = sp * np.abs(np.cos(np.pi * partial_number(f, f1, B))) ** (200.0 / (f / f1) ** 1.5)
    sp[:min(int(5.0 * float(bin_index(f1, cfg))) // 6, M)] = 0.0          # 5/6 of the bin index, as in the code
    sp = sp * 10.0 ** (a_weight_db(f) / 10.0)
    sp[sp < cfg.hearing_threshold] = 0.0
    if midi >= A4:
        base = sp[_round(float(bin_index(f1, cfg)))] * (midi - A4) / (HI + 1 - A4)
        for n in range(2, 7):
            fn = f1 * n * math.sqrt((1.0 + B_above_a4 * n * n) / (1.0 + B_above_a4))
            if 20 <= fn <= 10000:
                c = _round(float(bin_index(fn, cfg)))
                i = np.arange(max(c - 10, 0), min(c + 11, M))
                sp[i] = base * 4.0 ** -n * np.exp(-0.1 * (i - c) ** 2)
    return mollify(sp, cfg)


# ------------------------------------------------------------------------------------------------ start curve and search
def start_curve(B: dict[int, float]) -> dict[int, float]:
    """EM ComputeInitialTuningCurve: straight from A3 to A4 (4:2 octave) and A4 to A5 (2:1); above that 0.3 x 4:2 + 0.7 x 2:1
    from the key an octave lower; below, 6:3 fading into 10:5 towards the lowest key, from the key an octave higher."""
    def cents(k, n):
        return 600.0 * math.log2((1.0 + n * n * B[k]) / (1.0 + B[k]))
    c = {A4: 0.0}
    a3, a5 = cents(A4, 2) - cents(A4 - 12, 4), cents(A4, 2)
    for i in range(1, 13):
        c[A4 - i], c[A4 + i] = a3 * i / 12.0, a5 * i / 12.0
    for k in range(A4 + 13, HI + 1):
        c[k] = 0.3 * (c[k - 12] + cents(k - 12, 4) - cents(k, 2)) + 0.7 * (c[k - 12] + cents(k - 12, 2))
    for k in range(A4 - 13, LO - 1, -1):
        w = (k - LO) / (A4 - 12 - LO)
        c[k] = c[k + 12] + w * (cents(k + 12, 3) - cents(k, 6)) + (1.0 - w) * (cents(k + 12, 5) - cents(k, 10))
    return c


def tolerance(midi: int) -> int:
    """EM getTolerance: 30/15/5/15/30 cents at A0/A2/A4/A6/A7, cubic in between."""
    d = midi - A4
    if d < 0:
        a, b = (-30 + 8 * 15 - 7 * 5) / 2304.0, (-30 + 4 * 15 - 3 * 5) / 55296.0
    else:
        a, b = (-19 * 5 + 27 * 15 - 8 * 30) / 5184.0, (5 * 5 - 9 * 15 + 4 * 30) / 62208.0
    return _round(5 + a * d * d + b * d ** 3)


def stop_progress(state: dict, since_change: int, steps: int) -> float:
    """EM minimizeEntropy: the progress bar that ends the run at 1.  state holds "last" and "vel" between calls."""
    p = max(since_change / steps, state["last"])
    state["vel"] = max(0.0, state["vel"] + max(-1.0, min(1.0, p - state["last"])))
    state["last"] = state["vel"] * 0.001
    return state["last"]


def search(spectra: np.ndarray, midis: list[int], start: np.ndarray, seed: int, cfg: EptSettings,
           max_trials: int | None = None) -> tuple[np.ndarray, dict]:
    """EM minimizeEntropy.  spectra[i] = key i with its first partial on equal temperament; start = unrounded start curve.
    A trial moves one key by binomial(20) - 10 cents, or by 1 cent all keys from a random key to the end of the keyboard; it
    stays only when the entropy of the sum decreases.  At first only sections move; each accepted one makes them 0.5% rarer.
    A4 never moves."""
    rng = np.random.default_rng(seed)
    K, M = spectra.shape
    midi = np.asarray(midis)
    pitch = np.array([_round(float(v)) for v in start])
    tol = np.array([tolerance(m) for m in midis])
    free = np.nonzero(midi != A4)[0]
    support = [(int(n[0]), int(n[-1]) + 1) if len(n) else (0, 0) for n in (np.nonzero(s)[0] for s in spectra)]
    total = np.zeros(M)

    def add(k: int, shift: int, sign: float):
        a, b = support[k]
        a, b = max(a + shift, 0), min(b + shift, M)
        if b > a:
            total[a:b] += sign * spectra[k, a - shift:b - shift]

    def rebuild():
        total[:] = 0.0
        for k in range(K):
            add(k, int(pitch[k]), 1.0)

    def entropy() -> float:
        np.maximum(total, 0.0, out=total)
        p = total / total.sum()
        return float(-xlogy(p, p).sum())

    rebuild()
    H = H_start = entropy()
    ratio, since, trials, acc_key, acc_section = 1.0, 0, 0, 0, 0
    state = {"last": 0.0, "vel": 0.0}
    cap = max_trials or cfg.max_trials
    stopped_by = "max_trials"
    while trials < cap and len(free):
        trials += 1
        since += 1
        if stop_progress(state, since, cfg.steps_to_finish) > 1.0:
            stopped_by = "progress complete"
            break
        k = int(rng.choice(free))
        if rng.random() > ratio:
            old = new = int(pitch[k])
            while new == old or (abs(old - start[k]) < tol[k] < abs(new - start[k])):
                new = old + int(rng.binomial(20, 0.5)) - 10
            add(k, old, -1.0)
            add(k, new, 1.0)
            h = entropy()
            if h < H:
                H, pitch[k], since = h, new, since // 2
                acc_key += 1
            else:
                add(k, new, -1.0)
                add(k, old, 1.0)
        else:
            before = pitch.copy()
            pitch[midi <= midi[k] if midi[k] < A4 else midi >= midi[k]] += 1 if rng.random() < 0.5 else -1
            rebuild()
            h = entropy()
            if h < H:
                H, since = h, since // 2
                ratio *= 0.995
                acc_section += 1
            else:
                pitch = before
                rebuild()
    return pitch, {"H_start": H_start, "H_final": H, "trials": trials, "accepted": acc_key + acc_section,
                   "accepted_key": acc_key, "accepted_section": acc_section, "stopped_by": stopped_by}


def tune(wav_paths: dict[int, str], seed: int, cfg: EptSettings, max_trials: int | None = None) -> tuple[dict[int, float], dict, dict]:
    """{midi: first-partial deviation in cents}, info, {midi: [why it was left out]}."""
    measured, notes = {}, {}
    for m in sorted(wav_paths):
        y, sr = sf.read(wav_paths[m])
        y = y.mean(axis=1) if y.ndim > 1 else y
        if sr != SAMPLE_RATE:
            y = librosa.resample(y, orig_sr=sr, target_sr=SAMPLE_RATE)
        got = analyse_note(y, SAMPLE_RATE, m, cfg)
        if got is None:
            notes[m] = [reason("pitch_not_measured", by_program=True)]
        else:
            measured[m] = got
    if len(measured) < 2:
        raise ValueError("Fewer than 2 notes with a measured pitch: nothing to optimise")
    B = extrapolate_inharmonicity({m: v[1] for m, v in measured.items()}, cfg)
    curve = start_curve(B)
    midis = sorted(measured)
    top = min(cfg.n_bins - 100, _round(float(bin_index(et_freq(HI) * 1.13, cfg))))
    spectra = np.zeros((len(midis), cfg.n_bins))
    for i, m in enumerate(midis):
        f1, b, sp = measured[m]
        sp = prepare_spectrum(sp, f1, b, B[m], m, cfg)
        recorded = _round(1200.0 * math.log2(f1 / et_freq(m)))
        j = np.arange(101, top)                                           # EM getElement: outside this every spectrum is 0
        ok = (j - recorded >= 0) & (j - recorded < cfg.n_bins)
        spectra[i, j[ok] - recorded] = sp[j[ok]]
    start = np.array([curve[m] for m in midis])
    pitch, info = search(spectra, midis, start, seed, cfg, max_trials)
    info.update({"B": B, "f1_hz": {m: measured[m][0] for m in midis}, "start_curve": {m: round(curve[m], 2) for m in midis},
                 "at_limit": [m for i, m in enumerate(midis) if m != A4 and abs(pitch[i] - start[i]) >= tolerance(m)]})
    return {m: float(pitch[i]) for i, m in enumerate(midis)}, info, notes
