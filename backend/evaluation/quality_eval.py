"""Validation of engine.quality: features for good and bad recordings, threshold choice on ONE piano
(data/keys_sustain), evaluation on another (Iowa Steinway) and on synthetic notes.

    cd backend && venv/bin/python -m evaluation.quality_eval features   # slow (about 1 s per case), cached
    cd backend && venv/bin/python -m evaluation.quality_eval report

Bad-signal families: noise, hum, speech-like, pure sine (data from the a2diag generator, regenerated here),
wrong keys at +-1,5,7,12,19,24 semitones (a real recording of another key analysed as the expected key) and the two
real bad clips in data/backups/2026-12-21_keys_sustain/.  pYIN agreement is NOT evaluated here (needs seconds per case).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
from engine.core import AnalysisEngine  # noqa: E402
from engine.pitch import measure_pitch  # noqa: E402
from engine import quality as Q  # noqa: E402
from .paths import REPO, RESULTS, IOWA_WAV, SYNTH  # noqa: E402
from .iowa import unusable_notes  # noqa: E402

KEYS = REPO / "data" / "keys_sustain"
BACKUP = REPO / "data" / "backups" / "2026-12-21_keys_sustain"
OUT = RESULTS / "quality_features.json"
OFFSETS = (-24, -19, -12, -7, -5, -1, 1, 5, 7, 12, 19, 24)
EXPECTED = (36, 45, 57, 69, 81)         # expected keys for the wrong-key tests
eng = AnalysisEngine()


def bad_signals(sr=44100, seed=0):
    rng = np.random.default_rng(seed)
    N, t = int(3 * sr), np.arange(int(3 * sr)) / sr
    env = np.exp(-t / 0.8)
    out = {}
    w = rng.standard_normal(N) * env
    out["noise_burst"] = w / np.abs(w).max() * 0.5
    out["hum60_decaying"] = (sum(a * np.sin(2 * np.pi * 60 * k * t) for k, a in ((1, .3), (2, .15), (3, .1)))
                             + 0.05 * rng.standard_normal(N)) * env
    out["hum50_stationary"] = sum(a * np.sin(2 * np.pi * 50 * k * t) for k, a in ((1, .3), (2, .15), (3, .1))) + 0.01 * rng.standard_normal(N)
    f = 170 + 60 * np.sin(2 * np.pi * 0.7 * t) + 30 * np.sin(2 * np.pi * 0.23 * t)
    ph = 2 * np.pi * np.cumsum(f) / sr
    x = sum(np.sin(k * ph) / k for k in range(1, 40))
    X, fr = np.fft.rfft(x), np.fft.rfftfreq(N, 1 / sr)
    X *= sum(np.exp(-0.5 * ((fr - c) / wd) ** 2) for c, wd in ((600, 120), (1400, 200), (2600, 300)))
    sp = np.fft.irfft(X, N)
    out["speech_like"] = sp / np.abs(sp).max() * 0.5 * (0.5 + 0.5 * np.sin(2 * np.pi * 3.5 * t) ** 2)
    out["pure_sine_110"] = 0.4 * np.sin(2 * np.pi * 110 * t) * np.exp(-t / 2)
    lp = np.convolve(rng.standard_normal(N), np.ones(60) / 60, "same")
    out["lowpassed_noise"] = lp / np.abs(lp).max() * 0.5 * env
    out["silence_faint_noise"] = 1e-4 * rng.standard_normal(N)
    return out


def features(x: np.ndarray, sr: int, midi: int) -> dict:
    """The engine's own front end (onset, segment) + measure_pitch + the check inputs."""
    if sr != eng.SR_TARGET:
        import librosa
        x = librosa.resample(x, orig_sr=sr, target_sr=eng.SR_TARGET)
        sr = eng.SR_TARGET
    seg = eng.extract_analysis_segment(x, sr)
    p = measure_pitch(seg, sr, eng.midi_to_et_freq(midi))
    return {"pitch_ok": p.status == "ok", "n_partials": p.n_partials,
            "strongest_prominence_db": max(p.partials_prominence_db, default=0.0),
            "coverage": p.coverage, "explained": p.explained_weight, "cents": p.cents_deviation, "midi": midi,
            "level_dbfs": float(20 * np.log10(np.sqrt(np.mean(seg ** 2)) + 1e-12)), "reason": p.reason}


def _rd(path):
    x, sr = sf.read(str(path))
    return (x.mean(axis=1) if x.ndim > 1 else x), sr


def compute() -> dict:
    res = {"keys_good": {}, "keys_wrong": {}, "iowa_good": {}, "iowa_wrong": {}, "synth": {}, "signals": {}, "real_bad": {}}
    for m in range(21, 109):
        res["keys_good"][m] = features(*_rd(KEYS / f"key_{m - 20:02d}.wav"), m)
        print("keys", m, flush=True)
    bad_iowa = set(unusable_notes())
    for m in range(21, 109):
        p = IOWA_WAV / f"note_{m:03d}.wav"
        if p.exists() and m not in bad_iowa:
            res["iowa_good"][m] = features(*_rd(p), m)
    for exp in EXPECTED:
        for off in OFFSETS:
            if 21 <= exp + off <= 108:
                res["keys_wrong"][f"{exp}:{off}"] = features(*_rd(KEYS / f"key_{exp + off - 20:02d}.wav"), exp)
                p = IOWA_WAV / f"note_{exp + off:03d}.wav"
                if p.exists() and (exp + off) not in bad_iowa:
                    res["iowa_wrong"][f"{exp}:{off}"] = features(*_rd(p), exp)
    for v in ("clean", "noisy", "unison"):
        for m in range(21, 109, 3):
            res["synth"][f"{v}:{m}"] = features(*_rd(SYNTH / v / f"note_{m:03d}.wav"), m)
    for name, x in bad_signals().items():
        for exp in (36, 45, 69):
            res["signals"][f"{name}:{exp}"] = features(x.astype(float), 44100, exp)
    for m in (35, 45):
        res["real_bad"][f"backup_note_{m}"] = features(*_rd(BACKUP / f"note_{m:03d}.wav"), m)
    OUT.write_text(json.dumps(res))
    return res


def verdict(f: dict) -> tuple[bool, str]:
    return Q.summarize(Q.evaluate_quality(f))


def report() -> str:
    res = json.loads(OUT.read_text())
    lines = ["| set | n | flagged | meaning |", "|---|---|---|---|"]
    def row(name, d, bad_expected):
        fl = [k for k, f in d.items() if verdict(f)[0]]
        lines.append(f"| {name} | {len(d)} | {len(fl)} | {'MISSES = ' + str(len(d) - len(fl)) if bad_expected else 'FALSE ALARMS = ' + str(len(fl))} |")
        return fl
    out = {}
    out["keys_good"] = row("Keys Sustain good notes (THRESHOLD SET)", res["keys_good"], False)
    out["iowa_good"] = row("Iowa good notes (TEST)", res["iowa_good"], False)
    out["synth"] = row("synthetic clean/noisy/unison", res["synth"], False)
    out["keys_wrong"] = row("wrong keys, Keys Sustain (THRESHOLD SET)", res["keys_wrong"], True)
    out["iowa_wrong"] = row("wrong keys, Iowa (TEST)", res["iowa_wrong"], True)
    out["signals"] = row("noise/hum/speech/sine/silence", res["signals"], True)
    out["real_bad"] = row("two real bad clips", res["real_bad"], True)
    txt = "\n".join(lines)
    for name in ("keys_wrong", "iowa_wrong"):
        by = {}
        for k, f in res[name].items():
            off = int(k.split(":")[1])
            by.setdefault(off, [0, 0])
            by[off][1] += 1
            by[off][0] += verdict(f)[0]
        txt += f"\n\n{name} flagged/total by semitone offset: " + ", ".join(f"{o:+d}: {a}/{b}" for o, (a, b) in sorted(by.items()))
    for name in ("keys_good", "iowa_good", "synth"):
        txt += f"\n{name} false alarms: " + ", ".join(f"{k} ({verdict(res[name][k])[1][:50]})" for k in out[name][:12])
    for name in ("signals", "real_bad"):
        miss = [k for k in res[name] if not verdict(res[name][k])[0]]
        txt += f"\n{name} misses: {miss}"
    return txt


if __name__ == "__main__":
    if sys.argv[1] == "features":
        compute()
    print(report())
