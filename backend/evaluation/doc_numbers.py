"""The numbers in the documentation that come from our own measurements and curves.

    python -m evaluation.doc_numbers                          # from http://localhost:5180
    python -m evaluation.doc_numbers https://zweving.com

Run it after notes were analyzed again or curves calculated again (and with the code that the app runs).  It reads the
pianos in the app (GET only) and
  - writes our rows of docs/literature/data/stiffness.csv, all of zweving-curve.csv, and the tables of MB-07 and MB-12 in
    docs/deviations.md.  The pages take their graphs, tables and most numbers in their texts from the two CSV files;
  - compares the numbers typed in sentences (SENTENCES) with new ones, and prints those to correct by hand.  Exit code 1 if
    there are any;
  - names the numbers that need the recordings (BY_HAND): the API has no sound, so it can't renew those.
Values that come from papers are never changed.  Nothing in the result depends on the day or on who runs it."""
from __future__ import annotations

import csv
import functools
import json
import math
import re
import sys
import urllib.request
from pathlib import Path
from statistics import mean, median
from typing import Callable, NamedTuple

import numpy as np
from scipy.optimize import minimize

from engine.b_select import select_b
from engine.profiles import load_profile
from engine.zweving_curve import Curve, zweving_curve

from .published import published

ROOT = Path(__file__).resolve().parents[2]
DATA, DEVIATIONS = "docs/literature/data/", "docs/deviations.md"
REVIEW = "frontend/src/features/research/technical/TechnicalPage.tsx"

# the id in the app -> (its name on the pages and in the CSV files, its name in docs/deviations.md)
PIANOS = {5: ("Yamaha CP70", "CP70"), 11: ("Henry F. Miller spinet", "Henry F. Miller"), 12: ("Kawai K18 upright", "Kawai K18"),
          9: ("Sampled piano", "Keys Sustain"), 10: ("Steinway grand (Iowa)", "Steinway (Iowa)"), 15: ("Steinway grand (RWC)", "Steinway (RWC)"),
          14: ("Bösendorfer grand (RWC)", "Bösendorfer (RWC)"), 13: ("Yamaha grand (RWC)", "Yamaha (RWC)")}
CP70, MILLER, K18, SAMPLED, IOWA, STEINWAY, BOSENDORFER, YAMAHA = PIANOS
RWC = {YAMAHA: "RWC 1 (Yamaha)", BOSENDORFER: "RWC 2 (Bösendorfer)", STEINWAY: "RWC 3 (Steinway)"}      # names in published_b.csv
TUNED = (BOSENDORFER, STEINWAY, IOWA, K18)                                     # in tune when recorded, as far as the papers say
PRESETS = {"mild": "mild", "default": "normal", "wide": "wide", "even": "normal_even_bass"}          # profile -> name
CURVE_COLUMNS = ("piano", "midi", "B_measured", "B_line", "recorded", *PRESETS.values())
NAMES = "C C# D D# E F F# G G# A A# B".split()
A0_B1, A0_B2, C2_B2, C3_C6 = range(21, 36), range(21, 48), range(36, 48), range(48, 85)
# Szwajcowski and Pilch (2020), Table 2: the tuning the paper calculated, in cents; octave 4 (fixed at 0) and the two keys
# it set from the octave below (A7, C8) left out
PAPER_ENTROPY = {24: -57, 36: -27, 48: -11, 72: 4, 84: 14, 96: 22, 27: -38, 39: -32, 51: -11, 75: 11, 87: 18, 99: 23,
                 30: -39, 42: -19, 54: -1, 78: 5, 90: 12, 102: 26, 21: -82, 33: -22, 45: -21, 57: -8, 81: 10, 93: 10}


def key(midi: int) -> str:
    return f"{NAMES[midi % 12]}{midi // 12 - 1}"


def num(v: float, digits: int = 0) -> str:
    return f"{round(v, digits) + 0.0:.{digits}f}"


def up(v: float, digits: int = 0) -> str:
    """For "within": never less than the number itself."""
    return num(math.ceil(v * 10 ** digits) / 10 ** digits, digits)


def span(values, digits: int = 0) -> tuple[str, str]:
    return num(min(values), digits), num(max(values), digits)


def largest(a: dict, b: dict) -> float:
    return max(abs(a[m] - b[m]) for m in a if m in b)


class Piano:
    """One download (app/download.py), as the methods get it from the database (app/worker.py)."""

    def __init__(self, name: str, download: dict):
        self.name = name
        self.analysis = {n["midi_note"]: n["analysis"] for n in download["notes"] if n["status"] in ("done", "suspect") and n["analysis"]}
        self.doubtful = {n["midi_note"] for n in download["notes"] if n["status"] == "suspect"}
        self.runs = {(c["algorithm"], c["profile"]): c for c in download["curves"] if c["status"] == "done" and not c["out_of_date"]}
        self.b = {m: a["B"] for m, a in self.analysis.items()}
        self.b_nmf = {m: a["B_joint"] for m, a in self.analysis.items()}
        self.confidence = {m: "low" if a["algorithm_B"].startswith("partial_fit_low") else "high"
                           for m, a in self.analysis.items() if a["B"] is not None}
        # its own pitch only where that was measured: not doubtful, and not resting on an assumed stiffness
        self.recorded = {m: a["cents_deviation"] for m, a in self.analysis.items()
                         if m not in self.doubtful and a["f0_estimated"] is False and a["cents_deviation"] is not None}
        for profile in PRESETS:
            if largest(self.stored("modelled_b", profile), self.curve(profile).cents) > 1e-6:
                raise SystemExit(f"{name}: this code gives another curve ({profile}) than the app. Run it with the code that the app runs, "
                                 "after the curves were calculated again.")

    def stored(self, algorithm: str, profile: str = "default") -> dict[int, float]:
        """At the recorded keys: the Zweving curve has the others too (MB-13)."""
        if (algorithm, profile) not in self.runs:
            raise SystemExit(f"{self.name}: no up-to-date curve for {algorithm}, {profile}")
        return {int(m): c for m, c in self.runs[algorithm, profile]["deviations_json"].items() if int(m) in self.analysis}

    def curve(self, profile: str = "default", keys=None, times: dict | None = None, **settings) -> Curve:
        """The Zweving curve, also where a key has no recording; from some of the keys, or with the B of a key `times` as large."""
        st = load_profile(profile).settings.with_overrides({f"modelled_b.{name}": v for name, v in settings.items()})
        keys = sorted(self.analysis if keys is None else keys)
        given = lambda b: {m: b[m] and b[m] * (times or {}).get(m, 1) for m in keys}                         # noqa: E731
        sel = select_b(given(self.b), given(self.b_nmf), keys, st, "best", self.doubtful)
        return zweving_curve(sel.values, self.confidence, st.modelled_b, st.measurement.young)

    def from_curve(self, curve: dict[int, float]) -> dict[int, float]:
        """Recorded pitch minus a curve, after the middle of the keyboard was laid on the curve."""
        off = {m: c - curve[m] for m, c in self.recorded.items() if m in curve}
        shift = median(c for m, c in off.items() if m in C3_C6)
        return {m: c - shift for m, c in off.items()}


class Pianos(dict):
    """All of them by id, and what the sentences say about them."""

    __hash__ = object.__hash__                  # for the caches below

    def four_two(self, p: int) -> dict[int, float]:
        """The curve with 4:2 octaves in the bass instead of what it has now."""
        anchors = load_profile("default").settings.modelled_b.pair_anchors
        return self[p].curve(pair_anchors=((anchors[0][0], 0.0, 1.0, 0.0, 0.0), *anchors[1:])).cents

    def below(self, p: int, curve: dict, keys=A0_B1) -> float:
        return -mean(c for m, c in self[p].from_curve(curve).items() if m in keys)

    def wider(self, p: int) -> float:
        """What the octaves in the bass do to the lowest recorded key, against 4:2."""
        now = self[p].stored("modelled_b")
        return now[min(now)] - self.four_two(p)[min(now)]

    @functools.cached_property
    def few(self) -> dict[int, tuple[list, list]]:
        """Curves from 24 keys (every other key up to C4, then each C and F# up to C6), and that pattern moved by a few keys,
        against the curve from all keys: the worst recorded key of each, and the worst of all keys."""
        pattern = [*range(21, 61), 66, 72, 78, 84]
        pattern = [m for m in pattern if m >= 60 or m % 2 == 0]
        out = {}
        for p in self.keys() - {K18}:                                          # only every third key was recorded
            every, recorded, whole = self[p].curve().cents, [], []
            for shift in range(-5, 7):
                keys = [m + shift for m in pattern if m + shift in self[p].analysis]
                try:
                    part = self[p].curve(keys=keys).cents
                except ValueError:                                             # too few usable notes: no curve
                    continue
                recorded.append(largest({m: part[m] for m in keys if m in part}, every))
                whole.append(largest({m: part[m] for m in self[p].analysis if m in part}, every))
            out[p] = recorded, whole
        return out

    @functools.cached_property
    def few_most(self) -> tuple[float, int]:
        return max((max(recorded), p) for p, (recorded, _) in self.few.items())

    @functools.cached_property
    def one_missing(self) -> float:
        """How far one usable note less moves any other key."""
        return max(largest({m: c for m, c in piano.curve(keys=[*(piano.analysis.keys() - {out})]).cents.items() if m in piano.analysis and m != out},
                           piano.curve().cents)
                   for piano in self.values() for out in piano.curve().fit.per_note)

    @functools.cache
    def one_wrong(self, p: int) -> float:
        """How far the B of one key below C4, twice or half as large, moves the curve."""
        whole = self[p].curve().cents
        whole = {m: whole[m] for m in self[p].analysis if m in whole}
        return max(largest(whole, self[p].curve(times={m: x}).cents) for m in self[p].analysis if m < 60 for x in (0.5, 2.0))

    def step(self, p: int) -> tuple[str, str]:
        found = self[p].curve().fit.break_info
        return key(found["best_midi"]), f"{found['delta_ln']:+.2f}"

    def bass_notes(self, p: int) -> list[int]:
        return [m for m in A0_B2 if self[p].b.get(m) and m not in self[p].doubtful]

    def nmf_bass_off(self, p: int) -> list[float]:
        """How far NMF's B is from our other one, in %, where it gives one."""
        return [100 * abs(self[p].b_nmf[m] / self[p].b[m] - 1) for m in self.bass_notes(p) if self[p].b_nmf[m]]

    def nmf_bass_notes(self, pianos) -> tuple[str, str]:
        return str(sum(len(self.nmf_bass_off(p)) for p in pianos) or "none"), str(sum(len(self.bass_notes(p)) for p in pianos))

    def nmf_notes(self, p: int) -> str:
        return str(sum(b is not None for b in self[p].b_nmf.values()))

    @functools.cache
    def from_paper(self, p: int, b: str, f0: str) -> tuple[list[float], list[float]]:
        """Against Rigaud and others: sizes of the difference in B (%) and in the first partial (cents)."""
        analysis, off_b, off_cents = self[p].analysis, [], []
        for row in published():
            a = analysis.get(row["midi"])
            if row["instrument"] != RWC[p] or not a or a[b] is None or (b == "B" and row["midi"] in self[p].doubtful):
                continue
            off_b.append(100 * abs(a[b] / row["B"] - 1))
            if row["cents_first_partial"] is not None:
                off_cents.append(abs(1200 * math.log2(a[f0] * math.sqrt(1 + a[b]) / a["f0_et_hz"]) - row["cents_first_partial"]))
        return off_b, off_cents

    def nmf_from_paper(self, p: int):
        return self.from_paper(p, "B_joint", "f0_hz_joint")

    @functools.cached_property
    def treble_line(self) -> tuple[str, str, str]:
        """ln B = slope m - constant through the mean of the four grands from C4 up, where each has a B: least absolute deviations,
        as Rigaud and others do it.  And the highest of those keys."""
        grands = [self[p] for p in (*RWC, IOWA)]
        keys = np.array([m for m in range(60, 109) if all(g.b.get(m) and m not in g.doubtful for g in grands)])
        y = np.array([mean(math.log(g.b[m]) for g in grands) for m in keys])
        fit = minimize(lambda q: np.abs(y - q[0] * (keys - 84) - q[1]).sum(), (0.09, -6.0), method="Nelder-Mead",
                       options={"xatol": 1e-7, "fatol": 1e-9, "maxiter": 9999}).x
        return key(int(keys[-1])), num(fit[0], 4), num(84 * fit[0] - fit[1], 2)

    def jumps(self, algorithm: str) -> list[list[float]]:
        """From each key to the next, A1 to C7, per piano that has neighbors."""
        curves = [piano.stored(algorithm) for p, piano in self.items() if p != K18]
        return [[abs(c[m + 1] - c[m]) for m in range(33, 96) if m in c and m + 1 in c] for c in curves]

    @functools.cached_property
    def entropy(self) -> dict[int, float]:
        """Our tuning by the entropy method of 2020 against the one in the paper, on its own piano."""
        ours = self[K18].stored("entropy")
        return {m: abs(ours[m] - c) for m, c in PAPER_ENTROPY.items() if m in ours}


class Sentence(NamedTuple):
    file: str
    text: str                                   # as it is in the file, with {} for every number
    now: Callable[[Pianos], tuple]


# Where a text says "within", the number is the largest of the group, rounded up.
SENTENCES = [
    Sentence(REVIEW, "the curve of the CP70 moves by up to {} cents, and that of the Iowa Steinway by up to {}.",
             lambda d: (num(d.one_wrong(CP70)), num(d.one_wrong(IOWA), 1))),
    Sentence(REVIEW, "On seven pianos that key was typically {} to {} cents off, and {} at most (on the {}).",
             lambda d: (*span([median(recorded) for recorded, _ in d.few.values()], 1), num(d.few_most[0], 1), PIANOS[d.few_most[1]][1])),
    Sentence(REVIEW, "One missing note moved the curve by at most {} cents", lambda d: (num(d.one_missing, 1),)),

    Sentence(REVIEW, "From A0 to B1 the average of each piano lies below both curves: {} to {} cents below the one with 4:2 and {} to {} below the one with 6:3",
             lambda d: (*span([d.below(p, d.four_two(p)) for p in TUNED]), *span([d.below(p, d[p].stored("modelled_b")) for p in TUNED]))),
    Sentence(REVIEW, "On {} of the 24 keys that the paper calculated it was typically {} cents from the paper’s tuning (Table 2). The furthest was A0, at {} cents.",
             lambda d: (str(len(d.entropy)), num(median(d.entropy.values())), num(d.entropy[21]))),
    Sentence(REVIEW, "the tuning jumped by {} to {} cents on average from one key to the next", lambda d: span([mean(j) for j in d.jumps("entropy")])),
    Sentence(REVIEW, "It was typically within {}% of the paper’s B and {} cent of its pitch. That’s on {} of the 264 keys.",
             lambda d: (up(max(median(d.nmf_from_paper(p)[0]) for p in RWC)), up(max(median(d.nmf_from_paper(p)[1]) for p in RWC), 1),
                        str(sum(int(d.nmf_notes(p)) for p in RWC)))),
    Sentence(REVIEW, "typically within {}% for B and {} cent for the first partial",
             lambda d: tuple(up(max(median(d.from_paper(p, "B", "f0_hz")[i]) for p in RWC)) for i in (0, 1))),

    Sentence(DATA + "limitations.csv", "{} of {} notes on the Steinway from Iowa, {} of {} on the three RWC grands, {} of {} on the sampled piano, "
             "{} of {} on the Kawai upright, {} of {} on the spinet and {} of {} on the electric grand.",
             lambda d: tuple(n for group in ((IOWA,), RWC, (SAMPLED,), (K18,), (MILLER,), (CP70,)) for n in d.nmf_bass_notes(group))),
    Sentence(DATA + "limitations.csv", "Every value it gave was within {}% of our own measurement, and typically within {}%.",
             lambda d: tuple(up(size(off for p in d for off in d.nmf_bass_off(p))) for size in (max, median))),
    Sentence(DATA + "limitations.csv", "typically {}%, {}% and {}% off on the Yamaha, Bösendorfer and Steinway, and {}% at most. "
             "The pitch was typically {} to {} cent off, and {} cents at most. Our version gives a B for {} of the 264 keys",
             lambda d: (*(num(median(d.nmf_from_paper(p)[0]), 1) for p in RWC), num(max(max(d.nmf_from_paper(p)[0]) for p in RWC)),
                        *span([median(d.nmf_from_paper(p)[1]) for p in RWC], 1), num(max(max(d.nmf_from_paper(p)[1]) for p in RWC)),
                        str(sum(int(d.nmf_notes(p)) for p in RWC)))),
    Sentence(DATA + "limitations.csv", "C4 to {}: ln B = {} m − {}. The paper", lambda d: d.treble_line),
    Sentence(DATA + "limitations.csv", "With it, the furthest is {} cents, on the lowest note of the electric grand.",
             lambda d: (num(max(largest(d[p].stored("cri"), d[p].stored("modelled_b")) for p in (CP70, MILLER, IOWA, SAMPLED))),)),
    Sentence(DATA + "limitations.csv", "ours was typically {} cents off and {} at most (A0), with {} keys within 5 cents",
             lambda d: (num(median(d.entropy.values())), num(max(d.entropy.values())), str(sum(c <= 5 for c in d.entropy.values())))),
    Sentence(DATA + "limitations.csv", "it changes by {} to {} cents on average from one key to the next, and by {} at most.",
             lambda d: (*span([mean(j) for j in d.jumps("entropy")]), num(max(map(max, d.jumps("entropy")))))),
    Sentence(DATA + "limitations.csv", "less than {} cent on average and {} at most",
             lambda d: (str(math.ceil(max(mean(j) for j in d.jumps("modelled_b")))), num(max(map(max, d.jumps("modelled_b")))))),
    Sentence(DATA + "limitations.csv", "typically {} cents off on the spinet, {} on the electric grand and at most {} on the other five. "
             "With the keys in between, which get no value in the app, that is {}, {} and {}.",
             lambda d: tuple(num(max(median(d.few[p][i]) for p in group), 1) for i in (0, 1)
                             for group in ((MILLER,), (CP70,), (SAMPLED, IOWA, *RWC)))),
    Sentence(DATA + "limitations.csv", "{} instead of {} cents below equal temperament on the electric grand",
             lambda d: (num(-d[CP70].stored("modelled_b")[28]), num(-d.four_two(CP70)[28]))),

    Sentence(DEVIATIONS, "our tuning is typically {} cents from the paper's, and {} on the lowest key",
             lambda d: (num(median(d.entropy.values())), num(d.entropy[21]))),
    Sentence(DEVIATIONS, "B typically {}, {} and {}% off, {}% at most, and f0 {} to {} cent, on the {} of 264 keys with a value",
             lambda d: (*(num(median(d.nmf_from_paper(p)[0]), 1) for p in RWC), num(max(max(d.nmf_from_paper(p)[0]) for p in RWC)),
                        *span([median(d.nmf_from_paper(p)[1]) for p in RWC], 1), str(sum(int(d.nmf_notes(p)) for p in RWC)))),
    Sentence(DEVIATIONS, "Yamaha {} of 88 notes, Bösendorfer {}, Steinway {}, Iowa {} of 87, Keys Sustain {} of 88, Miller {} of 87, K18 {} of 30, CP70 {} of 73",
             lambda d: tuple(d.nmf_notes(p) for p in (YAMAHA, BOSENDORFER, STEINWAY, IOWA, SAMPLED, MILLER, K18, CP70))),
    *(Sentence(DEVIATIONS, f"  | {name} | {{}} | {{}} |", functools.partial(lambda d, p: d.step(p), p=p))
      for p, name in ((CP70, "CP70"), (IOWA, "Steinway (Iowa)"), (BOSENDORFER, "Bösendorfer (RWC)"), (MILLER, "Henry F. Miller"))),
    Sentence(DEVIATIONS, "RWC grands {} to {} cents, Iowa {}, K18 {}, Miller {}, CP70 {} (E1 {} -> {}, a string tension {}% below",
             lambda d: (*sorted(span([d.wider(p) for p in RWC]), key=float, reverse=True), *(num(d.wider(p)) for p in (IOWA, K18, MILLER, CP70)),
                        num(d.four_two(CP70)[28]), num(d[CP70].stored("modelled_b")[28]),
                        num(100 * (1 - 2 ** (d[CP70].stored("modelled_b")[28] / 600)), 1))),
    Sentence(DEVIATIONS, "(E1 {} against {}), so", lambda d: (num(d[CP70].stored("modelled_b", "mild")[28]), num(d.four_two(CP70)[28]))),
    Sentence(DEVIATIONS, "On the CP70 it asks E1 to be {} cents low", lambda d: (num(-d[CP70].stored("modelled_b", "wide")[28]),)),
    Sentence(DEVIATIONS, "moves the worst key at most {} cents on the CP70 and {} on the Iowa Steinway",
             lambda d: (num(d.one_wrong(CP70), 1), num(d.one_wrong(IOWA), 1))),
    Sentence(DEVIATIONS, "at most 17 cents, and since MB-12 at most {} (CP70 E1",
             lambda d: (num(max(largest(d[p].stored("cri"), d[p].stored("modelled_b")) for p in (CP70, MILLER, IOWA, SAMPLED))),)),
    Sentence(DEVIATIONS, "Neighboring keys jump {} to {} cents on average (up to {})",
             lambda d: (*span([mean(j) for j in d.jumps("entropy")]), num(max(map(max, d.jumps("entropy")))))),
    Sentence(DEVIATIONS, "the median distance to Table 2 is {} cents over {} of its 24 free keys (D#7 and F#7 have no usable pitch), {} within 5 cents; A0 is {} off.",
             lambda d: (num(median(d.entropy.values())), str(len(d.entropy)), str(sum(c <= 5 for c in d.entropy.values())), num(d.entropy[21]))),
    Sentence("docs/literature/rigaud2013.md", "typically within {}% of Figs. 7, 8 and 10 in B and {} cent in pitch",
             lambda d: tuple(up(max(median(d.nmf_from_paper(p)[i]) for p in RWC), i) for i in (0, 1))),
]

# (where, what, how it was or can be measured again)
BY_HAND = [
    ("technical review 8, limitations.csv, ENT-20", "how far the entropy methods differ between runs", "run them with other seeds"),
    ("technical review 8, limitations.csv, PFD-05, CRI-06, NMF-05, ENT-21", "PFD, MAT, NMF and entropy with the papers' recordings and other settings",
     "`evaluation.published` has part of it (--source pfd or nmf)"),
    ("technical review 8, limitations.csv, CRI-05", "Tuner's intervals without our check, and the keys it leaves out", "run it with a high max_interval_spread_cents"),
    ("limitations.csv", "our octave types on two RWC grands", "the paper's fit on our B and f0"),
    ("limitations.csv", "where NMF's B lies against ours, and the version from the paper's text", "the download has B_joint; that version isn't in the code"),
    ("B-02", "the table", "`evaluation.published`, and two parts of each recording"),
    ("MB-09", "other takes, and the step with 70% of the notes", "measure the takes; random subsets"),
    ("MB-10, rigaud2013.md", "the first partial at A0 and E1 with our octaves and with the paper's", "both rules with our line of B, also below the lowest usable note"),
    ("MB-11, RB-05", "errors with part of the keys", "the subsets that the text describes"),
    ("zweving_curve.py, /zweving-curve", "the B of 10 keys of the Iowa Steinway in the example", "a fixed example"),
    ("REF-01, MB-06, MB-08, MB-12 (2:1 in the bass)", "what an earlier version did, or a choice rested on", "stays as it is"),
]


def b_text(B: float | None, digits: int = 4) -> str:
    return "" if B is None else f"{B:.{digits}g}"


def write_csv(path: Path, columns, rows: list[dict]) -> None:
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, columns, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def account(piano: Piano) -> list[tuple[int, float | None, float]]:
    """(key, its B where it counts, B of the line) of every recorded key that has a value."""
    notes = piano.runs["modelled_b", "default"]["notes"]
    return [(m, n["B"] if n["status"] == "used" else None, n["model_B"]) for m, n in sorted((int(k), n) for k, n in notes.items())
            if m in piano.analysis and n["model_B"] is not None]


def write_stiffness(d: Pianos) -> None:
    path, ours = ROOT / DATA / "stiffness.csv", {piano.name for piano in d.values()}
    with path.open(newline="", encoding="utf-8") as f:
        rows = [row for row in csv.DictReader(f) if row["source"] not in ours]
    rows += [{"source": piano.name, "midi": m, "key": key(m), "B_measured": b_text(B, 3), "B_line": b_text(line, 3),
              "kind": "measured" if B else "not measured or doubtful"} for piano in d.values() for m, B, line in account(piano)]
    write_csv(path, rows[0], rows)


def write_curves(d: Pianos) -> None:
    cents = lambda c, m: num(c[m], 2) if m in c else ""                                                  # noqa: E731
    write_csv(ROOT / DATA / "zweving-curve.csv", CURVE_COLUMNS, [
        {"piano": piano.name, "midi": m, "B_measured": b_text(B),
         "B_line": b_text(line), "recorded": cents(piano.recorded, m),
         **{column: cents(piano.stored("modelled_b", profile), m) for profile, column in PRESETS.items()}}
        for piano in d.values() for m, B, line in account(piano)])


def with_table(text: str, head: str, rows: list[str]) -> str:
    """`text` with the rows under the table heading that starts with `head` replaced."""
    found = re.findall(rf"^  {re.escape(head)}.*\n  \|[-|]+\|\n((?:  \|.*\n)+)", text, re.M)
    if len(found) != 1:
        raise SystemExit(f"{DEVIATIONS}: {len(found)} tables start with {head!r}, expected 1")
    return text.replace(found[0], "".join(f"  | {row} |\n" for row in rows))


def write_tables(d: Pianos) -> None:
    presets, fits = [], []
    for p in sorted(d):
        keys = sorted(d[p].analysis)
        for profile, name in (("mild", "mild"), ("default", "normal"), ("wide", "wide")):
            cents = d[p].curve(profile).cents                       # also between the recorded keys: the K18 has every third one
            presets.append(" | ".join([f"{PIANOS[p][1]} {name}", *(f"{cents[m]:+.1f}" if keys[0] <= m <= keys[-1] else "-"
                                                                   for m in (keys[0], 28, 33, 45, 93, 105, keys[-1]))]))
    for p in (*TUNED, YAMAHA):
        cells, notes = [], []
        for region in (A0_B1, C2_B2):
            for curve in (d.four_two(p), d[p].stored("modelled_b")):
                off = [c for m, c in d[p].from_curve(curve).items() if m in region]
                cells.append(f"{mean(off):+.1f}, {median(map(abs, off)):.1f}")
            notes.append(str(len(off)))
        fits.append(" | ".join([PIANOS[p][1] + {K18: f" ({' and '.join(notes)} notes)", YAMAHA: ", not counted"}.get(p, ""), *cells]))
    path = ROOT / DEVIATIONS
    text = with_table(path.read_text(encoding="utf-8"), "| piano, preset |", presets)
    path.write_text(with_table(text, "| piano | A0-B1, 4:2 |", fits), encoding="utf-8")


# what a {} can be: a number, "none", a key or the name of a piano
NUMBER = rf"([+−-]?\d+(?:\.\d+)?(?:e-\d+)?(?![\d.]*\d)|none|[A-G]#?\d|{'|'.join(re.escape(short) for _, short in PIANOS.values())})"


def pattern(sentence: Sentence) -> str:
    return NUMBER.join(map(re.escape, sentence.text.split("{}")))


def written(sentence: Sentence) -> tuple[str, ...] | None:
    """The numbers as they are in the file now; None if the sentence isn't there exactly once."""
    found = list(re.finditer(pattern(sentence), (ROOT / sentence.file).read_text(encoding="utf-8")))
    return found[0].groups() if len(found) == 1 else None


def check_sentences(d: Pianos) -> int:
    wrong = 0
    for sentence in SENTENCES:
        old, new = written(sentence), tuple(v.replace("-", "−") if sentence.file.endswith(".tsx") else v for v in sentence.now(d))
        if old != new:
            wrong += 1
            print(f"\n{sentence.file}\n  written: " + ("not found: " + sentence.text if old is None else fill(sentence.text, old))
                  + f"\n  now:     {fill(sentence.text, new)}")
    print(f"\n{len(SENTENCES) - wrong} of {len(SENTENCES)} sentences have the right numbers." + (" Correct the ones above by hand." if wrong else ""))
    return wrong


def fill(text: str, numbers: tuple[str, ...]) -> str:
    first, *rest = text.split("{}")
    return first + "".join(f"[{n}]{part}" for n, part in zip(numbers, rest, strict=True))


def main(site: str = "http://localhost:5180") -> int:
    d = Pianos()
    for p, (name, _) in PIANOS.items():
        with urllib.request.urlopen(f"{site}/api/sessions/{p}/download", timeout=60) as answer:
            d[p] = Piano(name, json.load(answer))
    write_stiffness(d)
    write_curves(d)
    write_tables(d)
    print(f"Written: stiffness.csv, zweving-curve.csv and two tables in {DEVIATIONS}, from {len(d)} pianos.\n"
          "Now the sentences: some 1,000 curves, about 8 minutes.", flush=True)
    wrong = check_sentences(d)
    print("\nNot renewed here, because it needs the recordings or other code:")
    for where, what, how in BY_HAND:
        print(f"  {where}: {what} ({how})")
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
