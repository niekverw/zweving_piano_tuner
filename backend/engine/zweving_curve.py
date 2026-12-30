# SPDX-License-Identifier: GPL-3.0-or-later
"""The Zweving curve: how far to tune every key of a piano from equal temperament, from how stiff its strings are.

This one file is the whole method, and the Zweving app uses this same file. Copy it and use it: it needs Python 3.9 or
newer, numpy and scipy, nothing else. From https://zweving.com, source https://github.com/niekverw/zweving_piano_tuner
(the reasons and measurements behind each choice are in docs/deviations.md there, under the MB numbers).

Why: a stiff string's partials (overtones) are higher than whole multiples of its pitch, so octaves that sound right are a
bit wider than 2:1. How much depends on the stiffness B (inharmonicity) of the strings, which differs per piano.

What it does
    1. Draws one smooth line of B along the keyboard through the measured values: falling in the bass (wound strings),
       rising in the treble, with a step where the strings change if the values clearly show one. A value far from the line pulls it less.
    2. Tunes outward from A4 = 0 in octaves, with the B of that line. In each octave chosen partials of the two notes get
       the same frequency: the 6th of the lower with the 3rd of the upper (6:3) in the bass, 4:2 around A3, 2:1 from C6
       up, and mixtures in between. In the top octaves the double octave (4:1) counts too.

In
    stiffness    {key: B}, keys as MIDI numbers (A0 = 21, A4 = 69, C8 = 108). B has no unit; it is the B of
                 f_n = n f0 sqrt(1 + B n^2), where f_n is partial n in Hz. Not every key needs one: at least 8, of which
                 3 below middle C. Leave out keys whose recording you don't trust (None is ignored too).
    confidence   optional {key: "high" or "low"}; a low or unknown one weighs less. Without it all weigh the same.
    settings     optional: PRESETS["mild"], ["normal"] (default) or ["wide"], or your own CurveSettings.
                 dataclasses.replace(PRESETS["wide"], break_echo_smoothing=1.0) is the app's "even bass".

Out (a Curve)
    cents        {key: cents from equal temperament}, A4 = 0. This is f0, the pitch the formula above starts from, NOT the first
                 partial, which is a little higher: curve.first_partial_cents(key) gives that one. Keys without a B of
                 their own have a value as well, from the line.
    no_value     {key: why it has no value}.
    fit          the line of B, and how far each measured value is from it.
    Too few notes raises ValueError.

Example
    >>> from zweving_curve import PRESETS, zweving_curve
    >>> stiffness = {33: 1.17e-04, 39: 1.19e-04, 45: 1.24e-04, 51: 1.40e-04, 57: 2.30e-04,
    ...              63: 4.28e-04, 69: 7.74e-04, 75: 1.18e-03, 81: 1.93e-03, 87: 3.71e-03}      # a Steinway grand (Iowa)
    >>> curve = zweving_curve(stiffness, settings=PRESETS["normal"])
    >>> [round(curve.cents[key], 1) for key in (33, 69, 105)], round(curve.first_partial_cents(105), 1)
    ([-5.3, 0.0, 11.1], 26.7)
    >>> sorted(curve.no_value), curve.no_value[29]
    ([21, 22, 23, 24, 25, 26, 27, 28, 29], 'more than 3 keys below the lowest note with a stiffness')

A piano downloaded from Zweving gives the app's own curve back like this::

    piano = json.load(open("piano.json"))
    run = next(c for c in piano["curves"] if c["algorithm"] == "modelled_b" and c["profile"] == "default")
    stiffness = {int(key): note["B"] for key, note in run["notes"].items()}
    label = {n["midi_note"]: n["analysis"]["algorithm_B"] for n in piano["notes"] if n["analysis"] and n["analysis"]["B"]}
    confidence = {key: "low" if text.startswith("partial_fit_low") else "high" for key, text in label.items()}
    curve = zweving_curve(stiffness, confidence)
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field, replace

import numpy as np
from scipy.optimize import least_squares

VERSION = "1.1"                           # raised when the same input gives other results
KEY_LO, KEY_HI, ANCHOR = 21, 108, 69      # A0, C8, A4
MIDDLE_C = 60                             # the line of B is centered here; its bass half is held by the notes below
PAIRS = ((2, 1), (4, 2), (6, 3), (8, 4))  # partial of the lower note : partial of the upper note, in the order of pair_anchors

# Young (1952): B of plain steel strings, 3.47e-4 at middle C (1.2 cents for its 2nd partial) and doubling every 8 keys
YOUNG = (3.47e-4, 2.0 ** 1.5)             # (B at middle C, factor per octave)


def young_b(key: float, young: tuple[float, float] = YOUNG) -> float:
    return young[0] * young[1] ** ((key - 60) / 12.0)


# ------------------------------------------------------------------------------------------------------- settings
def _setting(value, about: str, source: str = "our choice"):
    """A default with what it does and where it comes from, both readable by code: dataclasses.fields(CurveSettings)[i].metadata."""
    return field(default=value, metadata={"about": about, "source": source})


@dataclass(frozen=True)
class CurveSettings:
    """Every number that can be chosen. The defaults are the preset "normal"."""
    weight_high: float = _setting(1.0, "weight in the fit of a B with confidence \"high\"", "our choice, MB-02")
    weight_low: float = _setting(0.3, "... \"low\" (in the app: read from 4 or 5 partials)", "our choice, MB-02")
    weight_unknown: float = _setting(0.5, "... no confidence given", "our choice, MB-02")
    huber_k: float = _setting(1.345, "a value further from the line than this many times the usual spread pulls less hard", "Huber 1964 (the usual constant, 95% efficiency)")
    min_scale_ln: float = _setting(0.08, "smallest spread of the values assumed, in ln B (8%)", "our choice, MB-02")
    prior_from_midi: int = _setting(84, "Young's line counts as extra values from this key ...", "our choice, MB-03")
    prior_to_midi: int = _setting(108, "... to this key, every 4th key", "our choice, MB-03")
    prior_weight: float = _setting(2.0, "their weight together: that of two notes with high confidence", "our choice, MB-03")
    break_enabled: bool = _setting(True, "allow one step in B where wound strings change to plain ones", "our choice, MB-04")
    break_min_midi: int = _setting(30, "look for that step from this key ...", "our choice, MB-04")
    break_max_midi: int = _setting(60, "... to this key", "our choice, MB-04")
    break_min_gain: float = _setting(0.25, "keep the step only if the fit gets better by this fraction ...", "our choice, MB-04")
    break_min_step_ln: float = _setting(0.48, "... and the step is at least this big in ln B (B x1.6)", "our choice, MB-09")
    break_echo_smoothing: float = _setting(0.0, "octaves repeat the step one and two octaves lower: 0 keeps that (exact octaves), 1 spreads each repeat evenly over 12 keys; the step itself stays", "our choice, MB-08")
    min_notes: int = _setting(8, "fewest notes with a B", "our choice, MB-11")
    min_bass_notes: int = _setting(3, "fewest of them below middle C: with fewer, the bass end of the line can be anything", "our choice, MB-11")
    bass_reach_keys: int = _setting(3, "no value further than this many keys below the lowest note with a B", "our choice, MB-11")
    anomaly_k: float = _setting(3.0, "a B with high confidence further than this many times the spread from the line is marked", "our choice, MB-02")
    stretch: float = _setting(1.0, "0 = 2:1 octaves everywhere, 1 = the mixtures below, in between or above 1 in proportion", "our choice, MB-05")
    pair_anchors: tuple[tuple[float, ...], ...] = _setting(
        ((36.0, 0.0, 0.0, 1.0, 0.0), (57.0, 0.0, 1.0, 0.0, 0.0), (69.0, 0.7, 0.3, 0.0, 0.0), (84.0, 1.0, 0.0, 0.0, 0.0)),
        "which partials the octaves match: (lower key, weight of 2:1, 4:2, 6:3, 8:4), linear in between, constant outside",
        "bass (6:3 from C2 down, 4:2 at A3): our choice, MB-12, after recorded tunings; A3 and A4: the start curve of the "
        "Entropy Piano Tuner (Hinrichsen and Wick, entropyminimizer.cpp); 2:1 from C6: our choice, MB-05")
    double_octave_anchors: tuple[tuple[float, ...], ...] = _setting(
        ((84.0, 0.0), (96.0, 0.5)),
        "how much the 4:1 double octave below a key counts: (key, weight), linear in between, constant outside; the rest is the octave",
        "the balance is our choice, MB-06; 2:1 alone is supported by Shah and Valimaki 2020")


# How wide the octaves are. By the lower key of the octave; "mild" and "wide" are our choices, MB-07 and MB-12.
PRESETS = {
    # 4:2 from C2 down, 2:1 from A3 up, no double octave: the least stretch, also for very stiff bass strings
    "mild": CurveSettings(pair_anchors=((36.0, 0.0, 1.0, 0.0, 0.0), (57.0, 1.0, 0.0, 0.0, 0.0)), double_octave_anchors=((84.0, 0.0),)),
    "normal": CurveSettings(),
    # 8:4 from C2 down, pure double octaves from C7 up: the most stretch, too much for very stiff bass strings
    "wide": CurveSettings(pair_anchors=((36.0, 0.0, 0.0, 0.0, 1.0), (57.0, 0.0, 0.7, 0.3, 0.0), (69.0, 0.7, 0.3, 0.0, 0.0), (84.0, 1.0, 0.0, 0.0, 0.0)),
                          double_octave_anchors=((84.0, 0.0), (96.0, 1.0))),
}


# ------------------------------------------------------------------------------------------------------- the method
@dataclass
class Curve:
    cents: dict[int, float]               # {key: cents of f0 from equal temperament}, A4 = 0
    no_value: dict[int, str]              # {key: why it has no value}
    fit: BModelFit                        # the line of B

    def first_partial_cents(self, key: int) -> float:
        """Cents of the first partial from equal temperament (where f0 of A4 is 0): in Hz 440 * 2 ** ((key - 69) / 12 + cents / 1200)."""
        return self.cents[key] + 600.0 * math.log2(1.0 + float(model_b(self.fit.params, key)))


def zweving_curve(stiffness: dict[int, float | None], confidence: dict[int, str | None] | None = None,
                  settings: CurveSettings = PRESETS["normal"], young: tuple[float, float] = YOUNG) -> Curve:
    """The whole method; in and out as at the top of this file."""
    measured = {key: B for key, B in stiffness.items() if B is not None and B > 0}
    if confidence is None:
        confidence = {key: "high" for key in measured}
    fit = fit_b_model(measured, confidence, settings, young)
    cents = stretch_curve(lambda key: float(model_b(fit.params, key)), settings)
    cents = smooth_break_echoes(cents, fit.params["break_midi"], settings.break_echo_smoothing)
    lowest = min(measured) - settings.bass_reach_keys         # further down nothing holds the line (MB-11)
    why = f"more than {settings.bass_reach_keys} keys below the lowest note with a stiffness"
    return Curve({key: c for key, c in sorted(cents.items()) if key >= lowest}, {key: why for key in sorted(cents) if key < lowest}, fit)


# ------------------------------------------------------------------------------------------------------- step 1: the line of B
# Form of Rigaud, David, Daudet 2013 (JASA 133(5) 3107, Eq. 7-8): a falling bass branch plus a rising treble branch,
#     B(m) = exp(ab (m-60) + cb) + exp(at (m-60) + ct)        [x exp(delta) from the break key up, optional]
# They fix the treble branch for all pianos and have no step; here both are fitted, in ln B, with a Huber loss.
def model_b(params: dict, m):
    """B(m) of the fitted model (params as returned in BModelFit.params); m may be an array."""
    m = np.asarray(m, dtype=float)
    x = m - 60.0
    b = np.exp(params["ab"] * x + params["cb"]) + np.exp(params["at"] * x + params["ct"])
    if params.get("break_midi") is not None:
        b = b * np.where(m >= params["break_midi"], math.exp(params["delta"]), 1.0)
    return b


@dataclass
class BModelFit:
    params: dict                             # of model_b
    scale_ln: float                          # robust scale (ln B units) of the residuals
    per_note: dict[int, dict]                # {midi: {"B", "B_model", "resid_ln", "weight", "anomaly"}}
    anomaly_threshold_ln: float
    break_info: dict = field(default_factory=dict)   # the best step found, and whether it is used
    n_fit: int = 0
    prior_dominated: bool = False            # fewer than 3 treble notes: the top rests on Young's line


def _solve(x0, m, y, w, fscale, bounds, break_midi=None):
    """One Huber least-squares fit; returns (params vector, robust cost)."""
    sw = np.sqrt(w)

    def res(p):
        d = {"ab": p[0], "cb": p[1], "at": p[2], "ct": p[3], "break_midi": break_midi, "delta": p[4] if break_midi else 0.0}
        return (np.log(model_b(d, m)) - y) * sw

    lo, hi = bounds
    n = 5 if break_midi else 4
    r = least_squares(res, np.clip(x0[:n], lo[:n] + 1e-9, hi[:n] - 1e-9), bounds=(lo[:n], hi[:n]), loss="huber", f_scale=fscale)
    return r.x, float(r.cost)


def fit_b_model(b_values: dict[int, float], conf: dict[int, str | None], cfg: CurveSettings,
                young: tuple[float, float] = YOUNG) -> BModelFit:
    """The line of B through `b_values` ({key: B}): Huber loss in ln B, so that a wrong value pulls little (MB-02)."""
    midis = sorted(b_values)
    for have, need, where in ((len(midis), cfg.min_notes, ""),
                              (sum(k < MIDDLE_C for k in midis), cfg.min_bass_notes, " below middle C (C4)")):
        if have < need:
            raise ValueError(f"Not enough notes yet. This method needs at least {need} notes{where} with a measured stiffness, and there "
                             f"{'is' if have == 1 else 'are'} {have or 'none'}. Record more notes{where and ' there'}, or record the "
                             "doubtful ones again.")
    m = np.array(midis, float)
    y = np.log([b_values[k] for k in midis])
    w = np.array([{"high": cfg.weight_high, "low": cfg.weight_low}.get(conf.get(k), cfg.weight_unknown) for k in midis])
    # extra values on Young's line in the treble, together cfg.prior_weight: real treble values outweigh them (MB-03)
    pm = np.arange(cfg.prior_from_midi, cfg.prior_to_midi + 1, 4, dtype=float)
    py = np.log([young_b(k, young) for k in pm])
    pw = np.full(len(pm), cfg.prior_weight / len(pm))
    M, Y, W = np.concatenate([m, pm]), np.concatenate([y, py]), np.concatenate([w, pw])
    # limits of (ab, cb, at, ct, delta), wide enough for any piano, and several starts: the best result counts
    lo = np.array([-0.3, -25.0, 0.0, -25.0, -2.0])
    hi = np.array([0.0, 3.0, 0.25, 3.0, 2.0])
    prior_ct = math.log(young[0])
    bass = m < 48
    cb0 = math.log(float(np.median(np.exp(y[bass])))) if bass.sum() >= 2 else math.log(5e-4)
    starts = [np.array([ab, cb0 + 0.3, math.log(young[1]) / 12.0, prior_ct]) for ab in (-0.02, -0.06, -0.12)]
    starts.append(np.array([-0.05, math.log(2e-3), 0.06, prior_ct - 0.5]))

    def fit_all(fscale):
        best = None
        for s in starts:
            p, c = _solve(s, M, Y, W, fscale, (lo, hi))
            if best is None or c < best[1]:
                best = (p, c)
        return best

    scale = 0.3
    for _ in range(3):                      # robust scale from the residuals of the previous pass (MAD)
        p, cost = fit_all(cfg.huber_k * scale)
        d = dict(ab=p[0], cb=p[1], at=p[2], ct=p[3], break_midi=None, delta=0.0)
        r = np.log(model_b(d, m)) - y
        scale = max(cfg.min_scale_ln, 1.4826 * float(np.median(np.abs(r - np.median(r)))))
    p, cost0 = fit_all(cfg.huber_k * scale)
    best = dict(p=p, k=None, cost=cost0)
    break_info = {"tested": False}
    if cfg.break_enabled:                   # the same fit with a step at each key in turn; the best one must be clearly better (MB-04)
        gains = {}
        for k in range(cfg.break_min_midi, cfg.break_max_midi + 1):
            if (m < k).sum() < 4 or (m >= k).sum() < 4:
                continue
            x0 = np.concatenate([p, [0.0]])
            pk, ck = _solve(x0, M, Y, W, cfg.huber_k * scale, (lo, hi), break_midi=k)
            gains[k] = (ck, float(pk[4]), pk)
        if gains:
            kb = min(gains, key=lambda k: gains[k][0])
            ck, delta, pk = gains[kb]
            gain = (cost0 - ck) / max(cost0, 1e-12)
            accepted = gain >= cfg.break_min_gain and abs(delta) >= cfg.break_min_step_ln
            break_info = {"tested": True, "best_midi": kb, "delta_ln": delta, "relative_gain": gain, "accepted": bool(accepted)}
            if accepted:
                best = dict(p=pk, k=kb, cost=ck)
    p = best["p"]
    params = {"ab": float(p[0]), "cb": float(p[1]), "at": float(p[2]), "ct": float(p[3]), "break_midi": best["k"],
              "delta": float(p[4]) if best["k"] else 0.0}
    bm = model_b(params, m)
    resid = y - np.log(bm)
    thr = cfg.anomaly_k * scale
    per_note = {}
    for i, k in enumerate(midis):
        per_note[k] = {"B": float(b_values[k]), "B_model": float(bm[i]), "resid_ln": float(resid[i]), "weight": float(w[i]),
                       "anomaly": bool(conf.get(k) == "high" and abs(resid[i]) > thr)}
    n_treble = int((m >= cfg.prior_from_midi).sum())
    return BModelFit(params=params, scale_ln=scale, per_note=per_note, anomaly_threshold_ln=thr, break_info=break_info,
                     n_fit=len(midis), prior_dominated=n_treble < 3)


# ------------------------------------------------------------------------------------------------------- step 2: the octaves
def pair_weights(m: float, anchors, stretch: float) -> list[float]:
    """Weights of the pairs (2:1, 4:2, 6:3, 8:4) for the octave whose lower note is m: linear interpolation between
    the anchors (clamped outside).  `stretch` = 1 gives them as they are; 0 = pure 2:1 (only the first entry 1)."""
    a = sorted(anchors)
    if m <= a[0][0]:
        w = list(a[0][1:])
    elif m >= a[-1][0]:
        w = list(a[-1][1:])
    else:
        for (m0, *w0), (m1, *w1) in zip(a, a[1:]):
            if m0 <= m <= m1:
                t = (m - m0) / (m1 - m0)
                w = [(1 - t) * x + t * y for x, y in zip(w0, w1)]
                break
    pure = [1.0, 0.0, 0.0, 0.0]
    return [pw + stretch * (x - pw) for pw, x in zip(pure, w)]


def octave_target_cents(b_lo: float, b_up: float, weights) -> float:
    """How much wider than 1200 cents the octave is, f0 to f0, for the mixture: sum_pair w * 600 log2((1+p^2 B_lo)/(1+q^2 B_up))."""
    return sum(w * 600.0 * math.log2((1 + p * p * b_lo) / (1 + q * q * b_up)) for w, (p, q) in zip(weights, PAIRS) if w)


def double_octave_weight(t: float, anchors) -> float:
    """Weight (0..1) of the 4:1 double-octave chain for target key t: linear between the anchors, constant outside."""
    a = sorted(anchors)
    if t <= a[0][0]:
        return float(a[0][1])
    if t >= a[-1][0]:
        return float(a[-1][1])
    for (t0, w0), (t1, w1) in zip(a, a[1:]):
        if t0 <= t <= t1:
            return float(w0 + (t - t0) / (t1 - t0) * (w1 - w0))


def double_octave_step(B_of, m: int, stretch: float) -> float:
    """How much wider than 2400 cents the double octave on key m is: the pure 2:1 chain (two octave steps) plus `stretch` times the departure of
    the pure 4:1 partial match from it, so stretch 0 is 2:1 everywhere and stretch 1 is 4:1 (MB-06)."""
    pure = octave_target_cents(B_of(m), B_of(m + 12), [1.0, 0, 0, 0]) + octave_target_cents(B_of(m + 12), B_of(m + 24), [1.0, 0, 0, 0])
    four_one = 600.0 * math.log2((1 + 16 * B_of(m)) / (1 + B_of(m + 24)))
    return pure + stretch * (four_one - pure)


def stretch_curve(B_of, cfg: CurveSettings, anchor: int = ANCHOR, lo: int = KEY_LO, hi: int = KEY_HI) -> dict[int, float]:
    """{key: cents of f0 from equal temperament, A4 = 0} for every key lo..hi; B_of(m) gives the B of key m.  Anchor octaves first, then chains; above the
    anchor a key t is the mix (1 - g) * octave chain + g * double-octave chain with g = double_octave_weight(t)."""
    D = {m: octave_target_cents(B_of(m), B_of(m + 12), pair_weights(m, cfg.pair_anchors, cfg.stretch)) for m in range(lo, hi - 11)}
    dev = {anchor: 0.0, anchor - 12: -D[anchor - 12]}
    for k in range(1, 12):                                        # the A3-A4 octave first, linear between its ends (as EPT)
        dev[anchor - 12 + k] = dev[anchor - 12] * (12 - k) / 12.0
    for m in range(anchor + 1, hi + 1):                           # then one octave chain per pitch class, outward
        g = double_octave_weight(m, cfg.double_octave_anchors) if m - 24 >= lo else 0.0
        dev[m] = dev[m - 12] + D[m - 12]
        if g > 0:
            dev[m] = (1 - g) * dev[m] + g * (dev[m - 24] + double_octave_step(B_of, m - 24, cfg.stretch))
    for m in range(anchor - 13, lo - 1, -1):
        dev[m] = dev[m + 12] - D[m]
    return dev


def smooth_break_echoes(dev: dict[int, float], break_midi: int | None, amount: float) -> dict[int, float]:
    """Spread the echoes of the string break over the keys around them (MB-08).

    Tuning by octaves copies the step at the break to the keys 12, 24, ... below it, where the strings do not change.
    Each such step is taken out by a ramp over the 6 keys on either side; the break itself and the keys more than 6
    away keep their value.  `amount` 0 leaves the curve alone, 1 removes the echoes."""
    out = dict(dev)
    if break_midi is None or amount == 0:
        return out
    for e in range(break_midi - 12, min(dev) + 1, -12):              # e = first key after an echo
        if e + 1 not in dev or e - 2 not in dev:
            continue
        step = (dev[e] - dev[e - 1]) - 0.5 * ((dev[e + 1] - dev[e]) + (dev[e - 1] - dev[e - 2]))
        for k in range(6):
            share = amount * step * (5.5 - k) / 12.0
            for m, change in ((e + k, -share), (e - 1 - k, share)):
                if m in out:
                    out[m] += change
    return out
