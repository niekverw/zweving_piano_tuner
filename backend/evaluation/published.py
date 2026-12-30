"""Our stiffness (B) and pitch against values that others published for the same recordings.

    python -m evaluation.published --rwc .../RWC-I --iowa .../raw        # either one alone works too; --jobs 3, --keys for every key

B is the one that the curves use (engine/b_select.py); `--source pfd` or `nmf` shows one estimate alone.

`published_b.csv` holds the values, one row per recorded key, read from the figures of three papers, with the reading error.
The recordings aren't in this repository:
  --rwc    the folder RWC-I of the RWC Musical Instrument Sound Database (https://zenodo.org/records/17170844, CC BY-NC 4.0),
           with 011/011PFNOM.WAV, 012/012PFNOM.WAV and 013/013PFNOM.WAV: all 88 keys one after the other
  --iowa   the loud (ff) Steinway files of the University of Iowa as downloaded (`python -m evaluation.iowa`: data/samples/iowa/raw)

`midi` is the key that a file sounds like: the ff files named A0, Bb0 and B0 hold A#0, C1 and C1.
A difference within the reading error is a tie. These values are measurements too, most from a model, so they aren't the truth:
the PFD and the MAT values of the Steinway differ from each other by typically 4%.
"""
from __future__ import annotations

import argparse
import csv
import math
import tempfile
import wave
from functools import partial
from multiprocessing import Pool
from pathlib import Path
from statistics import median

import numpy as np
import soundfile as sf

from engine.b_select import select_b
from engine.core import AnalysisEngine
from engine.profiles import default_settings

from .iowa import find_onset

PUBLISHED = Path(__file__).with_name("published_b.csv")
REGIONS = (("A0-B2", 21, 47), ("C3-B5", 48, 83), ("C6-C8", 84, 108))
TAKE_S, PRE_ROLL_S = 4.0, 0.1


def published() -> list[dict]:
    """The rows of the file, numbers as numbers and an empty cell as None."""
    text = {"instrument", "file", "key", "source"}
    with PUBLISHED.open(encoding="utf-8", newline="") as f:
        return [{k: v if k in text else int(v) if k == "midi" else float(v) if v else None for k, v in row.items()}
                for row in csv.DictReader(f)]


def rwc_notes(path: Path) -> tuple[int, dict[int, np.ndarray]]:
    """(sample rate, {midi: samples}): the 88 notes of one file, which stretches of at least 50 ms of exact silence keep apart."""
    with wave.open(str(path)) as w:
        sr = w.getframerate()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2")
    edges = np.flatnonzero(np.diff(np.r_[0, (x == 0).astype(np.int8), 0]))
    gaps = [(a, b) for a, b in zip(edges[::2], edges[1::2]) if b - a >= 0.05 * sr]
    notes = [(a, b) for a, b in zip([0, *(b for _, b in gaps)], [*(a for a, _ in gaps), len(x)]) if b > a]
    if len(notes) != 88:
        raise SystemExit(f"{path}: {len(notes)} notes found, expected 88")
    return sr, {21 + i: x[a:min(b, a + int(TAKE_S * sr))] / 32768 for i, (a, b) in enumerate(notes)}


def iowa_note(path: Path) -> tuple[int, np.ndarray]:
    x, sr = sf.read(path)
    x = x.mean(axis=1) if x.ndim > 1 else x
    start = max(0, int((find_onset(x, sr) - PRE_ROLL_S) * sr))
    return sr, x[start:start + int(TAKE_S * sr)]


def _measure(job: tuple[int, int, np.ndarray], source: str) -> dict:
    midi, sr, x = job
    st = default_settings()
    with tempfile.NamedTemporaryFile(suffix=".wav") as f:
        sf.write(f.name, x, sr, subtype="PCM_24")
        a = AnalysisEngine(st).analyze_note(f.name, midi)
    cents = None if a.f0_hz is None or a.B is None else a.cents_deviation + 600 * math.log2(1 + a.B)     # of the first partial
    b = select_b({midi: a.B}, {midi: a.B_joint}, [midi], st, source).values[midi]                        # no neighbors here to check it against
    return {"B": b, "cents": cents, "doubtful": a.suspect}


def takes(rows: list[dict], rwc: Path | None, iowa: Path | None):
    """(the jobs {(file, midi): job}, the files that aren't there)."""
    jobs, missing, grands = {}, [], {}
    for row in rows:
        name, midi = row["file"], row["midi"]
        is_rwc = name.endswith(".WAV")
        folder = (rwc / name[:3] if rwc else None) if is_rwc else iowa
        path = folder / name if folder else None
        if path is None or not path.exists():
            missing.append(name)
        elif is_rwc:
            if name not in grands:
                grands[name] = rwc_notes(path)
            jobs[name, midi] = (midi, grands[name][0], grands[name][1][midi])
        elif (name, midi) not in jobs:
            jobs[name, midi] = (midi, *iowa_note(path))
    return jobs, sorted(set(missing))


def summary(pairs: list[tuple[dict, dict]]) -> dict:
    """One line of the table: of the keys that aren't doubtful, how far our values are from the published ones."""
    good = [(p, o) for p, o in pairs if not o["doubtful"]]
    b = [(100 * (o["B"] / p["B"] - 1), p["key"]) for p, o in good if o["B"]]
    c = [(o["cents"] - p["cents_first_partial"], p["key"]) for p, o in good if o["cents"] is not None and p["cents_first_partial"] is not None]
    worst = lambda v: max(v, key=lambda x: abs(x[0])) if v else (None, "")                               # noqa: E731
    typical = lambda v: median(abs(x) for x, _ in v) if v else None                                      # noqa: E731
    return {"keys": len(pairs), "doubtful": len(pairs) - len(good), "without_b": len(good) - len(b),
            "B_typical": typical(b), "B_median": median(x for x, _ in b) if b else None, "B_largest": worst(b),
            "reading_error": median(p["B_error_percent"] for p, _ in pairs), "cents_typical": typical(c), "cents_largest": worst(c)}


def main() -> None:
    ap = argparse.ArgumentParser(description="Our B and pitch against published values")
    ap.add_argument("--rwc", type=Path, help="the folder RWC-I")
    ap.add_argument("--iowa", type=Path, help="the folder with Piano.ff.*.aiff")
    ap.add_argument("--jobs", type=int, default=2)
    ap.add_argument("--keys", action="store_true", help="print every key too")
    ap.add_argument("--source", choices=("best", "pfd", "nmf"), default="best")
    a = ap.parse_args()
    rows = published()
    jobs, missing = takes(rows, a.rwc, a.iowa)
    if missing:
        print(f"Recordings that aren't there ({len(missing)}), left out: {', '.join(missing)}\n")
    with Pool(a.jobs) as pool:
        ours = dict(zip(jobs, pool.imap(partial(_measure, source=a.source), jobs.values(), chunksize=4)))
    number = lambda v, form: "-" if v is None else format(v, form)                                        # noqa: E731
    print("B in %, the first partial in cents; typical = the median size of the difference, middle = its median with the sign\n")
    print(f"{'instrument':24s}{'region':>7s}{'keys':>5s}{'doubtful':>9s}{'no B':>5s} |{'B typical':>10s}{'middle':>8s}{'largest':>9s}{'at':>4s}"
          f"{'reading':>9s} |{'partial 1':>10s}{'largest':>9s}{'at':>4s}")
    for name in dict.fromkeys(r["instrument"] for r in rows):
        pairs = [(r, ours[r["file"], r["midi"]]) for r in rows if r["instrument"] == name and (r["file"], r["midi"]) in ours]
        for region, lo, hi in (*REGIONS, ("all", 0, 127)):
            part = [(p, o) for p, o in pairs if lo <= p["midi"] <= hi]
            if not part:
                continue
            s = summary(part)
            print(f"{name:24s}{region:>7s}{s['keys']:5d}{s['doubtful']:9d}{s['without_b']:5d} |{number(s['B_typical'], '.1f'):>10s}"
                  f"{number(s['B_median'], '+.1f'):>8s}{number(s['B_largest'][0], '+.1f'):>9s}{s['B_largest'][1]:>4s}{s['reading_error']:9.1f} |"
                  f"{number(s['cents_typical'], '.2f'):>10s}{number(s['cents_largest'][0], '+.1f'):>9s}{s['cents_largest'][1]:>4s}")
        if a.keys:
            for p, o in pairs:
                print(f"    {p['key']:4s} published {p['B']:.3g}  ours {number(o['B'], '.3g')}{'  doubtful' if o['doubtful'] else ''}")


if __name__ == "__main__":
    main()
