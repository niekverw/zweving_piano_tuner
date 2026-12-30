"""Golden fixtures: what the Python engine says for fixed inputs, written to `shared/golden/` for BOTH sides to read.

    cd backend
    venv/bin/python -m evaluation.golden            # (re)write shared/golden/
    venv/bin/python -m evaluation.golden --check    # exit 1 if the committed files differ from what the engine says now

The frontend ports parts of the engine (live meter, beat rates); its tests read these files, so the two cannot
drift silently.  `tests/test_golden.py` regenerates everything and fails when the committed files differ.  Change the
engine on purpose -> run this module -> commit the new files together with the change.

It also writes the settings the live meter measures with to PORT_SETTINGS inside frontend/src: the port has no list of
its own, the settings that the page about the Zweving curve shows, and what the API says about methods and profiles, which
the frontend's tests use (API_FIXTURES).

Files (all deterministic: fixed seeds, fixed recordings, no clock):
  partials.json    expected partial frequencies n=1..12 and their cents against the model, bass/mid/treble x B
  beat_rates.json  theoretical beat rates of octave/fifth/fourth/major third/minor third (frontend definitions)
  pitch.json       engine `measure_pitch` result for each short synthetic signal (f0, B, cents, sigma of f0, partials, per-window f0s);
                  "margin_signals" are the cases where f0 rests on an assumed B, "real_signals" a real note
  target_meter.json  treble keys: where the Zweving curve wants partial 1, and how close the live meter's reading of
                  such a tone must come to the curve's target, with and without the piano's own B
  audio/*.wav      the signals (1.5 s, 44.1 kHz, 16-bit mono; the result is measured on the decoded 16-bit samples)
Numbers are rounded (Hz 5 decimals, cents 4, B 6 significant digits); compare with a tolerance, not for equality."""
from __future__ import annotations

import dataclasses
import doctest
import io
import json
import math
import re
import sys
import textwrap
from pathlib import Path

import numpy as np
import soundfile as sf

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from app.routers.methods import list_methods  # noqa: E402  (these two routers touch no database)
from app.routers.profiles import list_profiles  # noqa: E402
from app.schemas import ProfilesResponse  # noqa: E402
from engine import pitch as P  # noqa: E402
from engine.modelled_b import optimize_tuning_modelled_b  # noqa: E402
from engine.profiles import load_profile  # noqa: E402
from engine.settings import MeasurementSettings, Settings  # noqa: E402
from engine import zweving_curve  # noqa: E402
from engine.zweving_curve import CurveSettings, model_b  # noqa: E402
from evaluation import synth  # noqa: E402
from evaluation.metrics import interval_beat, partial_hz  # noqa: E402

GOLDEN_DIR = BACKEND.parent / "shared" / "golden"
FORMAT_VERSION = 1
SR = 44100
SEGMENT_S = 1.5
SEED = 20261221
N_PARTIALS = 12

# the five intervals the Tune page shows: (name, semitones, lower partial, upper partial, ratio)
INTERVALS = (("Octave", 12, 2, 1, "2:1"), ("Fifth", 7, 3, 2, "3:2"), ("Fourth", 5, 4, 3, "4:3"),
             ("Major Third", 4, 5, 4, "5:4"), ("Minor Third", 3, 6, 5, "6:5"))

# (name, midi, offset cents from ET, B, noise: None = clean | snr dB, strings, unison spread cents)
SIGNALS = (
    ("bass_A1", 33, -6.0, 2.5e-3, None, 1, 0.0),
    ("bass_E2", 40, 4.0, 1.5e-3, None, 1, 0.0),
    ("mid_C4", 60, 0.0, 4e-4, None, 1, 0.0),
    ("mid_A4_sharp", 69, 12.0, 1e-3, None, 1, 0.0),
    ("mid_A4_noisy", 69, -8.0, 1e-3, 20.0, 1, 0.0),
    ("mid_E3_unison", 52, 3.0, 8e-4, None, 3, 2.5),
    ("treble_C6", 84, -5.0, 3e-3, None, 1, 0.0),
    ("treble_E6_noisy", 88, 9.0, 4e-3, 25.0, 1, 0.0),
)

# the margin of f0 (PIT-09) where it rests on an assumed B.  A list of its own: the accuracy and level tests of SIGNALS
# assume a measured B and an accurate f0.
MARGIN_SIGNALS = (
    ("margin_D7_windows_assume_B", 98, 6.0, 5.8e-3, None, 1, 0.0),       # B measured on the segment, not in most windows
    ("margin_E7_three_partials", 100, 3.0, 5.6e-3, None, 1, 0.0),
    ("margin_Bb7_one_partial", 106, 2.0, 1.5e-2, None, 1, 0.0),
)

# a treble tone with one partial off the series (name, midi, offset, B, stray partial number, its cents): the residuals
# are large, so the sigma of f0 depends on the weights of the fit.  Goes into "margin_signals" too.
STRAY_SIGNAL = ("margin_C7_stray_partial", 96, 3.0, 8e-3, 3, 12.0)


# a real note (name, midi) from the excerpts of backend/tests/data/iowa: its partial 1 lies 15 cents off the series that
# the others fit (PIT-15).  No truth: what the engine says is all the port is held to.  Goes into "real_signals".
REAL_SIGNAL = ("real_Cs2_partial1_off", 37)


def _hz(x):
    return None if x is None else round(float(x), 5)


def _c(x):
    return None if x is None else round(float(x), 4)


def _b(x):
    return None if x is None else float(f"{float(x):.6g}")


def f_et(midi: int) -> float:
    return 440.0 * 2.0 ** ((midi - 69) / 12.0)


def partials_fixture() -> dict:
    """f0 played = tuned target * 2^(offset/1200); the model uses B_model, the played string B_played.
    cents_vs_model[n] = 1200 log2(played partial n / model partial n); cents_vs_et_harmonic[n] against n * f_ET."""
    cases = []
    for midi in (33, 45, 60, 69, 81, 93):                         # bass, mid, treble
        for B in (1e-4, 1e-3, 4e-3):
            for target, offset, b_played in ((0.0, 0.0, B), (-12.0, 7.5, B), (6.0, -3.0, B * 1.5)):
                f0_model = f_et(midi) * 2 ** (target / 1200)
                f0_played = f0_model * 2 ** (offset / 1200)
                model = [partial_hz(f0_model, B, n) for n in range(1, N_PARTIALS + 1)]
                played = [partial_hz(f0_played, b_played, n) for n in range(1, N_PARTIALS + 1)]
                cases.append({
                    "midi": midi, "f_et": _hz(f_et(midi)), "target_cents": target, "f0_offset_cents": offset,
                    "B_model": _b(B), "B_played": _b(b_played), "f0_model_hz": _hz(f0_model), "f0_played_hz": _hz(f0_played),
                    "model_partials_hz": [_hz(x) for x in model], "played_partials_hz": [_hz(x) for x in played],
                    "cents_vs_model": [_c(1200 * math.log2(p / m)) for p, m in zip(played, model)],
                    "cents_vs_et_harmonic": [_c(1200 * math.log2(p / (n * f_et(midi)))) for n, p in enumerate(played, 1)]})
    return {"format_version": FORMAT_VERSION, "formula": "f_n = n * f0 * sqrt(1 + B * n^2)", "n_partials": N_PARTIALS, "cases": cases}


def beat_rates_fixture() -> dict:
    """Same definition as frontend/src/features/tune/beatRates.ts: |lower partial - upper partial| for the coincident
    pair of each interval; the lower note plays at f0_lower, the upper at ET + upper target cents with B_upper
    (null = the lower note's B)."""
    cases = []
    for midi, lower_cents, b_low, b_up, up_target in (
            (69, 0.0, 1e-3, None, 0.0), (69, 0.0, 1e-3, 1.4e-3, 3.0), (45, -5.0, 2e-3, None, -2.0), (33, -8.0, 3e-3, 2.4e-3, -12.0),
            (57, 0.0, 6e-4, None, 0.0), (81, 2.0, 2e-3, 2.5e-3, 5.0), (93, 6.0, 3.5e-3, None, 10.0)):
        f0 = f_et(midi) * 2 ** (lower_cents / 1200)
        rows = []
        for name, semis, lk, uk, ratio in INTERVALS:
            u = midi + semis
            dev = {midi: lower_cents, u: up_target}
            _, beat = interval_beat(dev, {midi: b_low, u: b_up if b_up is not None else b_low}, midi, semis, lk, uk)
            rows.append({"interval": name, "ratio": ratio, "upper_midi": u, "beat_hz": round(float(beat), 4)})
        cases.append({"midi": midi, "f0_lower_hz": _hz(f0), "lower_cents": lower_cents, "B_lower": _b(b_low), "B_upper": _b(b_up),
                      "upper_target_cents": up_target, "rows": rows})
    return {"format_version": FORMAT_VERSION, "partial_pairs": [[n, m] for _, _, n, m, _ in INTERVALS], "cases": cases}


def synth_segment(midi, offset, B, snr, n_strs, spread) -> np.ndarray:
    y, _ = synth.synth_note(midi, offset, B, variant="golden", seed=SEED, snr_db=snr, noise_dbfs=-90.0,
                            n_strs=n_strs, unison_spread_cents=spread, duration_s=1.7)
    a = int(0.15 * SR)
    return y[a:a + int(SEGMENT_S * SR)]


def _wav_bytes(x: np.ndarray) -> bytes:
    buf = io.BytesIO()
    sf.write(buf, x, SR, format="WAV", subtype="PCM_16")
    return buf.getvalue()


def window_f0s(x: np.ndarray, f0_et: float, cfg: MeasurementSettings) -> list:
    """f0 of every 1-s window (hop 0.25 s) the engine takes the median over (None where a window gave no fit)."""
    win, hop = int(cfg.window_s * SR), int(cfg.window_hop_s * SR)
    out = []
    for a in range(0, len(x) - win + 1, hop):
        w = P._measure_once(x[a:a + win], SR, f0_et, cfg.pitch_search_cents, cfg)
        out.append(_hz(w.f0_hz) if w.status == "ok" else None)
    return out


def stray_segment(midi, offset, B, stray, stray_cents) -> np.ndarray:
    t = np.arange(int(SEGMENT_S * SR)) / SR
    f0 = f_et(midi) * 2 ** (offset / 1200)
    return sum(0.3 / n * np.exp(-t / 0.6) * np.sin(2 * np.pi * partial_hz(f0, B, n) * 2 ** ((n == stray) * stray_cents / 1200) * t)
               for n in range(1, 6))


def real_segment(midi) -> np.ndarray:
    from engine.core import AnalysisEngine
    engine = AnalysisEngine()
    x, sr = engine.load_audio(str(BACKEND / "tests" / "data" / "iowa" / f"note_{midi:03d}.flac"))
    return engine.extract_analysis_segment(x, sr, onset=engine.detect_onset(x, sr))[:int(SEGMENT_S * SR)]


def _signal(spec: tuple, cfg: MeasurementSettings, audio: dict[str, bytes], x: np.ndarray | None = None) -> dict:
    """One signal of the pitch fixture: its WAV (added to `audio`) and what the engine says.  `x`: the signal, where it is
    not the synthetic generator's.  Offset None: a real note, whose truth is unknown."""
    name, midi, offset, B, snr, n_strs, spread = spec
    data = _wav_bytes(synth_segment(midi, offset, B, snr, n_strs, spread) if x is None else x)
    audio[f"audio/{name}.wav"] = data
    x, sr = sf.read(io.BytesIO(data), dtype="float64")       # what a reader of the file gets
    f0_et = f_et(midi)
    fit = P.measure_pitch(x, sr, f0_et, settings=cfg)
    return {
        "name": name, "file": f"audio/{name}.wav", "sample_rate": sr, "samples": int(len(x)), "midi": midi, "f_et_hz": _hz(f0_et),
        "truth": None if offset is None else {"offset_cents": offset, "B": _b(B), "snr_db": snr, "strings": n_strs,
                                              "unison_spread_cents": spread, "f0_hz": _hz(f0_et * 2 ** (offset / 1200))},
        "engine": {"status": fit.status, "reason": fit.reason, "f0_hz": _hz(fit.f0_hz), "f1_hz": _hz(fit.f1_hz), "B": _b(fit.B),
                   "B_assumed": _b(fit.B_assumed), "cents_deviation": _c(fit.cents_deviation),
                   "f0_sigma_cents": _c(fit.f0_sigma_cents), "f0_estimated": fit.f0_estimated, "n_partials": fit.n_partials,
                   "partial_numbers": [int(n) for n in fit.partial_numbers], "partials_hz": [_hz(p) for p in fit.partials_hz],
                   "n_windows": fit.n_windows, "f0_window_spread_cents": _c(fit.f0_window_spread_cents),
                   "window_f0_hz": window_f0s(x, f0_et, cfg)}}


# B of every third key of a real piano (Univ. of Iowa Steinway B), up to C7: below MIDI 72 the engine's measurement (it uses
# no prior there), from 72 a fit without any prior (docs/deviations.md, PIT-11).  MIDI 39 left out (a bad measurement).
IOWA_B = {21: 2.74e-4, 24: 2.41e-4, 27: 1.38e-4, 30: 1.13e-4, 33: 1.19e-4, 36: 1.29e-4, 42: 1.43e-4, 45: 1.25e-4, 48: 1.13e-4,
          51: 1.42e-4, 54: 1.87e-4, 57: 2.34e-4, 60: 3.04e-4, 63: 4.37e-4, 66: 5.78e-4, 69: 7.74e-4, 72: 1.1e-3, 75: 1.14e-3,
          78: 1.56e-3, 81: 1.91e-3, 84: 2.69e-3, 87: 3.35e-3, 90: 4.65e-3, 93: 6.02e-3, 96: 7.4e-3}
# What is physically unknown about B in the treble, so how far a right meter may be from the curve.  Fitted without any
# prior on three pianos: B = 7.3e-3 at C7, x2.94 per octave.  Above about C7 it is extrapolation, and the fit and the
# published values at C8 (2.1e-2 .. 2.6e-2) agree to about 0.2 in ln B.  f0 = f1/sqrt(1+B): 865.6 cents per unit of B.
B_C7_MEASURED, B_PER_OCTAVE_MEASURED, B_UNKNOWN_LN, METER_FLOOR_CENTS = 7.3e-3, 2.94, 0.2, 0.5
METER_OTHER_PIANO = 1.5
METER_TONE_S = 1.0            # the meter measures from 1 s of input on


def target_meter_fixture() -> dict:
    """Two pianos: the Iowa one and one whose B is METER_OTHER_PIANO times it everywhere.  The meter is given the B of
    the piano's model (`key_b`, PIT-13) and must then read the target as on target; without it (no curve yet) the general
    prior has to do, on the first piano."""
    wavs = {m: "" for m in range(21, 109)}
    keys = [*range(76, 108, 3), 108]
    cases = []
    for scale in (1.0, METER_OTHER_PIANO):
        run = optimize_tuning_modelled_b(wavs, {m: B * scale for m, B in IOWA_B.items()}, {}, b_confidence={m: "high" for m in IOWA_B})
        for midi, B in zip(keys, model_b(run.info["b_model"], np.array(keys, float))):
            target = run.deviations[midi]
            unknown = 865.6 * B_UNKNOWN_LN * B_C7_MEASURED * B_PER_OCTAVE_MEASURED ** ((midi - 96) / 12)
            case = {"midi": midi, "piano": scale, "f_et_hz": _hz(f_et(midi)), "target_cents": _c(target),
                    "f1_hz": _hz(f_et(midi) * 2 ** (target / 1200) * math.sqrt(1 + B))}
            cases.append({**case, "key_b": _b(B), "tolerance_cents": _c(METER_FLOOR_CENTS)})
            if scale == 1.0:
                cases.append({**case, "key_b": None, "tolerance_cents": _c(unknown + METER_FLOOR_CENTS)})
    return {"format_version": FORMAT_VERSION, "sample_rate": SR, "duration_s": METER_TONE_S, "decay_tau_s": 0.4, "cases": cases}


# The measurement settings the live meter (frontend/src/audio/enginePitch) measures with: names only, the values are
# engine/settings.py's.
PORT_SETTINGS = ("analysis_window_s", "pitch_search_cents", "coarse_tol_cents", "min_prominence_db", "pitch_f_max_hz",
                 "min_coarse_score", "assign_tol_first_cents", "assign_tol_cents", "assign_tol_final_cents",
                 "assign_prominence_below_median_db", "assign_max_misses", "treble_midi", "b_prior_midi60",
                 "b_prior_octave_factor", "b_range_factor", "b_prior_band_sigmas", "partial_scatter_cents",
                 "treble_min_partials_for_b", "sole_partial_prominence_db", "sole_partial_margin_db", "unexplained_peak_db",
                 "window_s", "window_hop_s", "min_windows", "window_min_support",
                 "b_max_prior_factor", "window_max_gap_cents", "octave_above_odd_db", "octave_below_half_db",
                 "octave_below_second_db", "octave_below_max_partial", "octave_max_partial", "octave_tol_cents")
PORT_SETTINGS_FILE = "../../frontend/src/audio/enginePitch/engineSettings.json"       # relative to GOLDEN_DIR


def port_settings() -> dict:
    cfg = MeasurementSettings()
    camel = lambda name: name.split("_")[0] + "".join(w.title() for w in name.split("_")[1:])
    out = {camel(name): getattr(cfg, name) for name in PORT_SETTINGS}
    # the share of a normal distribution beyond b_prior_band_sigmas on one side (JS has no erfc)
    out["intervalTail"] = 0.5 * math.erfc(cfg.b_prior_band_sigmas / math.sqrt(2.0))
    return out


# What the page about the Zweving curve (frontend/src/features/research/curve) says about the settings comes from here.
CURVE_PAGE_FILE = "../../frontend/src/features/research/curve/curveSettings.json"       # relative to GOLDEN_DIR
CURVE_PAGE_MEASUREMENT = ("onset_skip_ms", "analysis_window_s", "window_s", "window_hop_s", "partials_min", "partials_max",
                          "partials_ceiling_hz", "pfd_fit_agreement_ratio", "pfd_min_partials", "pfd_max_residual_cents",
                          "fit_b_min_partials", "fit_b_high_confidence_partials", "fit_b_max_residual_cents", "b_prior_midi60",
                          "b_prior_octave_factor", "treble_midi", "b_range_factor")


def curve_page_examples() -> dict:
    """The two examples in the docstring of the method's file (a test runs the first one), up to the first answer."""
    doc = zweving_curve.__doc__
    steps = doctest.DocTestParser().get_examples(doc)
    answer = next(i for i, step in enumerate(steps) if step.want)
    code = "".join(re.sub(r"\s+#.*", "", step.source) for step in steps[:answer])
    return {"code": f"{code}print(({steps[answer].source.strip()}))\n", "answer": steps[answer].want,
            "download": textwrap.dedent(doc.split("like this::\n")[1]).strip() + "\n"}


def curve_page_settings() -> dict:
    """The method's settings as they are and where they come from, and what each stretch preset makes of them."""
    s = Settings().to_dict()
    return {"modelled_b": s["modelled_b"], "sources": {f.name: f.metadata["source"] for f in dataclasses.fields(CurveSettings)},
            "tuning": s["tuning"],
            "measurement": {name: s["measurement"][name] for name in CURVE_PAGE_MEASUREMENT},
            "presets": {name: {k: load_profile(name).settings.to_dict()["modelled_b"][k] for k in ("pair_anchors", "double_octave_anchors")}
                        for name in ("mild", "default", "wide")},
            "examples": curve_page_examples()}


# The answers of GET /api/methods and GET /api/profiles for the frontend's tests.
API_FIXTURES = "../../frontend/src/test/fixtures/"       # relative to GOLDEN_DIR


def api_fixtures() -> dict[str, dict]:
    """File name -> answer.  The engine version is left out: it's the commit, so it would differ every time."""
    return {"methods.json": list_methods().model_dump(mode="json"),
            "profiles.json": ProfilesResponse.model_validate({**list_profiles(), "engine_version": "test"}).model_dump(mode="json")}


def pitch_fixture() -> tuple[dict, dict[str, bytes]]:
    cfg = MeasurementSettings()
    audio: dict[str, bytes] = {}
    signals = [_signal(spec, cfg, audio) for spec in SIGNALS]
    margin_signals = [_signal(spec, cfg, audio) for spec in MARGIN_SIGNALS]
    name, midi, offset, B, stray, stray_cents = STRAY_SIGNAL
    margin_signals.append(_signal((name, midi, offset, B, None, 1, 0.0), cfg, audio,
                                  stray_segment(midi, offset, B, stray, stray_cents)))
    name, midi = REAL_SIGNAL
    real = _signal((name, midi, None, None, None, None, None), cfg, audio, real_segment(midi))
    meta = {"format_version": FORMAT_VERSION, "seed": SEED, "segment_s": SEGMENT_S,
            "method": "engine.pitch.measure_pitch with default MeasurementSettings: f0 and B are medians over 1-s windows "
                      "(hop 0.25 s); weights n^4/f^4; f0 = model fundamental (f_n = n f0 sqrt(1+B n^2))",
            "window_s": cfg.window_s, "window_hop_s": cfg.window_hop_s, "measurement_hash": None, "signals": signals, "margin_signals": margin_signals,
            "real_signals": [real]}
    meta["measurement_hash"] = Settings().measurement_hash()
    return meta, audio


def _dump(obj) -> bytes:
    return (json.dumps(obj, indent=1, sort_keys=False) + "\n").encode()


def generate() -> dict[str, bytes]:
    """Every fixture file: relative path -> bytes."""
    meta, audio = pitch_fixture()
    return {"partials.json": _dump(partials_fixture()), "beat_rates.json": _dump(beat_rates_fixture()),
            "pitch.json": _dump(meta), "target_meter.json": _dump(target_meter_fixture()),
            PORT_SETTINGS_FILE: _dump(port_settings()), CURVE_PAGE_FILE: _dump(curve_page_settings()),
            **{API_FIXTURES + name: _dump(answer) for name, answer in api_fixtures().items()}, **audio}


def differences(files: dict[str, bytes], directory: Path = GOLDEN_DIR, tol: float = 2e-4) -> list[str]:
    """Names of files that differ from `directory`: JSON numbers within `tol`, WAV samples within 1 LSB."""
    out = []
    for rel, new in files.items():
        p = (directory / rel).resolve()
        if not p.exists():
            out.append(f"{rel}: missing")
        elif rel.endswith(".wav"):
            a, _ = sf.read(io.BytesIO(new), dtype="int16")
            b, _ = sf.read(p, dtype="int16")
            if a.shape != b.shape or np.abs(a.astype(int) - b.astype(int)).max() > 1:
                out.append(f"{rel}: samples differ")
        elif not _same(json.loads(new), json.loads(p.read_text()), tol):
            out.append(f"{rel}: differs")
    extra = sorted(str(q.relative_to(directory)) for q in directory.rglob("*") if q.is_file()) if directory.exists() else []
    out += [f"{r}: not generated any more" for r in extra if r not in files]
    return out


def _same(a, b, tol) -> bool:
    if isinstance(a, dict):
        return isinstance(b, dict) and a.keys() == b.keys() and all(_same(a[k], b[k], tol) for k in a)
    if isinstance(a, list):
        return isinstance(b, list) and len(a) == len(b) and all(_same(x, y, tol) for x, y in zip(a, b))
    if isinstance(a, float) or isinstance(b, float):
        return a is not None and b is not None and abs(a - b) <= max(tol, 1e-6 * abs(a))
    return a == b


def main() -> int:
    check = "--check" in sys.argv
    files = generate()
    if check:
        diff = differences(files)
        print("\n".join(diff) or "golden fixtures up to date")
        return 1 if diff else 0
    (GOLDEN_DIR / "audio").mkdir(parents=True, exist_ok=True)
    for rel, data in files.items():
        (GOLDEN_DIR / rel).resolve().write_bytes(data)
    print(f"wrote {len(files)} files to {GOLDEN_DIR}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
