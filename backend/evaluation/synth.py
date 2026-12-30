"""Part 2: synthetic piano with known truth.  numpy/scipy only -- deliberately does NOT import anything from
`engine` so the benchmark is not circular.

TRUTH DEFINITION (the important bit)
------------------------------------
Partial n of a string with model parameters (f0, B):

    f_n = n * f0 * sqrt(1 + B n^2)

f0 is the *model fundamental* (what the partial model extrapolates to for n -> 0; the engine calls it f0 and
Railsback/CRI tune it).  The first *partial* is therefore f_1 = f0*sqrt(1+B), which is sharper than f0 by
600*log2(1+B) cents (about 0.9 cent at B=1e-3, 8.7 cents at B=1e-2).  Both are written to the truth file;
estimators must be scored against the one that matches what they claim to return, and the benchmark reports both.

    f0_true = f_ET(midi) * 2**(offset_cents/1200)        (A4 = 440 Hz)

With several unison strings, f0_true is the mean of the strings' offsets in cents (strings are generated with
exactly zero-mean cent offsets), so the *centre* pitch is known exactly; every string has its own phases and
decay.  Random generators are seeded from (seed, variant, midi) so any note is reproducible on its own.

B CURVE (assumption, NOT fitted to a measured piano)
----------------------------------------------------
Shape follows the textbook bass-to-treble behaviour (Young 1952; Fletcher/Blackham/Stratton 1962; Fig. 3 in
Tuovinen et al. 2019 for the orders of magnitude): a minimum of a few 1e-4 around MIDI 40-60, rising towards
the short treble strings and again (wound bass strings, small scale) at the very bottom:

    B(m) = 1.2e-4 + 2.0e-4 * exp(0.0925*(m-60)) + 8e-4 * exp(-0.12*(m-21))     times lognormal(sigma=0.15)

(A0 ~ 1e-3, C4 ~ 3e-4, C6 ~ 2e-3 (before scatter), C8 ~ 1.7e-2).  Treat the absolute values as an assumption.
"""
from __future__ import annotations

import json
import zlib
from pathlib import Path

import numpy as np
import soundfile as sf

SR = 44100
LEAD_S = 0.10          # silence/noise before the hammer, like the trimmed Iowa notes
TOTAL_S = 4.0
MIDI_RANGE = range(21, 109)
VARIANTS = ("clean", "noisy", "detuned", "drop", "unison")


def f_et(midi) -> np.ndarray:
    return 440.0 * 2.0 ** ((np.asarray(midi, float) - 69.0) / 12.0)


def true_B_curve(midi, seed: int = 1234, scatter: float = 0.15) -> np.ndarray:
    """Documented ASSUMED B curve (see module docstring) with per-key lognormal scatter."""
    m = np.atleast_1d(np.asarray(midi, float))
    base = 1.2e-4 + 2.0e-4 * np.exp(0.0925 * (m - 60)) + 8e-4 * np.exp(-0.12 * (m - 21))
    rng = np.random.default_rng(np.random.SeedSequence([seed, 7]))
    sc = np.exp(scatter * rng.standard_normal(109))[m.astype(int)]  # fixed per key regardless of subset
    return base * sc


def partial_freqs(f0: float, B: float, n_max: int) -> np.ndarray:
    n = np.arange(1, n_max + 1, dtype=float)
    return n * f0 * np.sqrt(1.0 + B * n * n)


def first_partial_offset_cents(B: float) -> float:
    """Cents by which f_1 exceeds f0: 1200*log2(sqrt(1+B))."""
    return 600.0 * np.log2(1.0 + B)


def offsets_cents(variant: str, seed: int = 1) -> dict[int, float]:
    """Known f0 offset (cents re ET) per key for a variant."""
    ms = np.array(list(MIDI_RANGE))
    if variant in ("clean", "noisy", "unison"):
        off = np.zeros(len(ms))
    elif variant == "detuned":
        rng = np.random.default_rng(np.random.SeedSequence([seed, 11]))
        off = rng.uniform(-15, 15, len(ms))
    elif variant == "drop":
        # whole piano flat by a smoothly varying amount: -30 c on average, -20..-40 c over the keyboard
        off = -30.0 + 10.0 * np.sin(2 * np.pi * (ms - 21) / 88.0)
    else:
        raise ValueError(variant)
    return {int(m): float(o) for m, o in zip(ms, off)}


def n_strings(midi: int) -> int:
    return 1 if midi <= 32 else (2 if midi <= 44 else 3)


def pink_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    spec = np.fft.rfft(rng.standard_normal(n))
    f = np.maximum(np.arange(len(spec)), 1)
    spec = spec / np.sqrt(f)
    spec[0] = 0
    x = np.fft.irfft(spec, n)
    return x / np.sqrt(np.mean(x ** 2))


def _amp_model(midi: int, f: np.ndarray, n: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Realistic-ish partial amplitudes: hammer strike comb, spectral tilt, soundboard high-pass, 3 dB scatter."""
    strike = 1.0 / 7.5 if midi >= 40 else 1.0 / 8.5
    comb = 0.25 + 0.75 * np.abs(np.sin(np.pi * n * strike))
    tilt = n ** -0.9 * np.exp(-f / (2500.0 + 60.0 * (midi - 21)))
    hp = 1.0 / (1.0 + (90.0 / f) ** 3)          # weak fundamentals/low partials of the bass strings
    jitter = 10 ** (rng.normal(0, 3.0, len(n)) / 20)
    return comb * tilt * hp * jitter


def tau1(midi: int) -> float:
    """Decay time constant (s, 1/e in amplitude) of the lowest partial: ~15 s in the bass to ~1.3 s at C8."""
    return 15.0 * np.exp(-(midi - 21) / 36.0)


def synth_note(midi: int, offset_cents: float, B: float, *, variant: str = "clean", seed: int = 1,
               snr_db: float | None = None, noise_dbfs: float = -90.0,
               unison_spread_cents: float = 0.0, n_strs: int = 1,
               duration_s: float = TOTAL_S, sr: int = SR) -> tuple[np.ndarray, dict]:
    """Return (mono float signal peak-normalised to -6 dBFS, per-note truth dict).

    snr_db: if given, pink background noise is scaled so that RMS(note over 0.2..2.2 s) / RMS(noise) = snr_db;
            otherwise `noise_dbfs` is the (pink) noise RMS in dBFS *before* the -6 dBFS peak normalisation
            relative to unit-peak note (so a tiny floor -90 for 'clean').
    """
    rng = np.random.default_rng(np.random.SeedSequence([seed, zlib.crc32(variant.encode()), midi]))
    n_samp = int(duration_s * sr)
    t = np.arange(n_samp) / sr
    f0 = float(f_et(midi) * 2 ** (offset_cents / 1200.0))
    # zero-mean per-string cent offsets
    if n_strs > 1:
        so = rng.uniform(-1, 1, n_strs) * unison_spread_cents
        so -= so.mean()
    else:
        so = np.zeros(1)
    t_hit = LEAD_S
    tt = np.clip(t - t_hit, 0, None)
    gate = (t >= t_hit).astype(float)
    attack = np.minimum(1.0, tt / 0.003)            # 3 ms ramp
    x = np.zeros(n_samp)
    t1 = tau1(midi)
    for s in range(n_strs):
        f0_s = f0 * 2 ** (so[s] / 1200.0)
        # partial count: up to 80 partials below 0.45*sr (no aliasing; ~19.8 kHz) and below 16 kHz
        n_max = 80
        fn = partial_freqs(f0_s, B, n_max)
        keep = fn < min(0.45 * sr, 16000.0)
        fn = fn[keep]
        n = np.arange(1, len(fn) + 1, dtype=float)
        a = _amp_model(midi, fn, n, rng)
        # frequency dependent decay: rate = 1/tau1 * (1 + (f/1200)^1.5), per-string spread +-10 %
        rate = (1.0 / t1) * (1.0 + (fn / 1200.0) ** 1.5) * (1 + 0.1 * rng.uniform(-1, 1))
        ph = rng.uniform(0, 2 * np.pi, len(fn))
        for k in range(len(fn)):
            if a[k] * np.exp(-rate[k] * 0.2) < 1e-5:
                continue
            x += a[k] * np.exp(-rate[k] * tt) * np.sin(2 * np.pi * fn[k] * t + ph[k]) / n_strs
    x *= gate * attack
    # hammer / attack noise: band-limited (about 3 kHz) burst, ~25 ms decay, ~ -20 dB below the note's onset level
    burst = rng.standard_normal(n_samp)
    sp = np.fft.rfft(burst)
    fr = np.fft.rfftfreq(n_samp, 1 / sr)
    sp *= 1.0 / (1.0 + (fr / 3000.0) ** 2)
    burst = np.fft.irfft(sp, n_samp)
    burst *= gate * np.exp(-tt / 0.025) * attack
    burst *= 0.1 * np.abs(x).max() / (np.abs(burst).max() + 1e-12)
    x = x + burst
    peak = np.abs(x).max()
    x = x / peak                                    # unit peak
    seg = x[int((t_hit + 0.2) * sr): int((t_hit + 2.2) * sr)]
    sig_rms = float(np.sqrt(np.mean(seg ** 2)))
    nz = pink_noise(n_samp, rng)
    if snr_db is not None:
        nz *= sig_rms / 10 ** (snr_db / 20)
    else:
        nz *= 10 ** (noise_dbfs / 20)
    y = (x + nz) * 10 ** (-6.0 / 20) / max(1.0, np.abs(x + nz).max())
    truth = {
        "midi": midi, "variant": variant, "offset_cents": float(offset_cents), "f0_et_hz": float(f_et(midi)),
        "f0_true_hz": f0, "B_true": float(B),
        "f1_true_hz": float(f0 * np.sqrt(1 + B)),
        "f1_minus_f0_cents": float(first_partial_offset_cents(B)),
        "n_strings": n_strs, "string_offsets_cents": [float(v) for v in so],
        "snr_db": snr_db, "noise_dbfs": None if snr_db is not None else noise_dbfs,
        "tau1_s": float(t1),
    }
    return y, truth


def variant_params(variant: str) -> dict:
    return {
        "clean": dict(noise_dbfs=-90.0),
        "noisy": dict(snr_db=20.0),
        "detuned": dict(noise_dbfs=-90.0),
        "drop": dict(noise_dbfs=-90.0),
        "unison": dict(noise_dbfs=-90.0, unison_spread=1.0),
    }[variant]


def generate_variant(variant: str, out_dir: Path, seed: int = 1, midis=MIDI_RANGE, force: bool = False) -> dict:
    """Write note_{midi:03d}.wav (16-bit) + truth.json into out_dir; resumable (skips existing files)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    tpath = out_dir / "truth.json"
    truth = json.loads(tpath.read_text()) if tpath.exists() and not force else {}
    offs = offsets_cents(variant, seed)
    Bs = true_B_curve(list(MIDI_RANGE))
    Bmap = {m: float(b) for m, b in zip(MIDI_RANGE, Bs)}
    vp = variant_params(variant)
    for m in midis:
        wav = out_dir / f"note_{m:03d}.wav"
        if wav.exists() and str(m) in truth and not force:
            continue
        ns = n_strings(m) if variant == "unison" else 1
        y, tr = synth_note(m, offs[m], Bmap[m], variant=variant, seed=seed, snr_db=vp.get("snr_db"),
                           noise_dbfs=vp.get("noise_dbfs", -90.0),
                           unison_spread_cents=vp.get("unison_spread", 0.0), n_strs=ns)
        sf.write(str(wav), y, SR, subtype="PCM_16")
        truth[str(m)] = tr
    tpath.write_text(json.dumps(truth, indent=1))
    return truth


def main() -> None:
    import argparse
    from .paths import SYNTH
    ap = argparse.ArgumentParser()
    ap.add_argument("variants", nargs="*", default=list(VARIANTS))
    ap.add_argument("--seed", type=int, default=1)
    a = ap.parse_args()
    for v in a.variants:
        generate_variant(v, SYNTH / v, seed=a.seed)
        print("done", v)


if __name__ == "__main__":
    main()
