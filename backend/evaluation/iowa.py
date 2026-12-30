"""Part 1: import the University of Iowa MIS Steinway B (ff layer, see SOURCES) and build the trimmed WAV set.

    cd backend && venv/bin/python -m evaluation.iowa            # download + process (resumable)
    cd backend && venv/bin/python -m evaluation.iowa --no-download

Source page: https://theremin.music.uiowa.edu/MISpiano.html  (links are parsed from the page; the
note list is NOT assumed).  Originals are kept in data/samples/iowa/raw.  Files are only ever decoded
as audio (libsndfile); nothing downloaded is executed or imported.

Policy: a missing/corrupt ff note is a GAP, recorded in the manifest.  Only the notes in SOURCES come from another file,
and each manifest entry names its file and layer.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

from .paths import IOWA, IOWA_MANIFEST, IOWA_RAW, IOWA_WAV

PAGE = "https://theremin.music.uiowa.edu/MISpiano.html"
LAYER = "ff"
UA = "sample-fetch/1.0"          # generic client name
PAUSE_S = 1.0
MAX_TOTAL_BYTES = 1_500_000_000
# Notes whose ff file holds something else (checked with content_pitch_check and by comparing the waveforms; ff Bb0 and B0
# are one recording of C1): midi -> (layer, note in the file name) of the file that does hold it; None: no layer does.
SOURCES = {21: None,                # A0: the ff file of that name holds A#0
           22: ("ff", "A0"),
           23: ("mf", "B0")}
PRE_ROLL_S = 0.100
TOTAL_S = 4.0
SR = 44100
_PC = {"C": 0, "Db": 1, "D": 2, "Eb": 3, "E": 4, "F": 5, "Gb": 6, "G": 7, "Ab": 8, "A": 9, "Bb": 10, "B": 11}


def name_to_midi(name: str) -> int:
    m = re.fullmatch(r"([A-G][b]?)(\d)", name)
    if not m:
        raise ValueError(name)
    return 12 * (int(m.group(2)) + 1) + _PC[m.group(1)]


def parse_links(html: str, layer: str = LAYER) -> dict[int, str]:
    """{midi: relative href} for the given layer, parsed from the page."""
    out: dict[int, str] = {}
    for href in re.findall(r'href="([^"]+\.aiff?)"', html, flags=re.I):
        m = re.search(r"Piano\.(\w+)\.([A-G]b?\d)\.aiff?$", href, flags=re.I)
        if m and m.group(1) == layer:
            out[name_to_midi(m.group(2))] = href
    return dict(sorted(out.items()))


def note_links(html: str) -> dict[int, tuple[str, str]]:
    """{midi: (layer, relative href)} of the file each note is taken from."""
    out = {midi: (LAYER, href) for midi, href in parse_links(html).items()}
    for midi, source in SOURCES.items():
        out.pop(midi, None)
        if source and (href := parse_links(html, source[0]).get(name_to_midi(source[1]))):
            out[midi] = (source[0], href)
    return dict(sorted(out.items()))


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def find_onset(x: np.ndarray, sr: int) -> float:
    """Independent onset finder (not the engine's): 2 ms RMS envelope, first frame above
    max(6*noise_floor, 3% of max) where noise = 20th percentile of the first 0.3 s."""
    hop = int(0.002 * sr)
    n = len(x) // hop
    env = np.sqrt(np.mean(x[: n * hop].reshape(n, hop) ** 2, axis=1))
    head = env[: max(10, int(0.3 / 0.002))]
    noise = np.percentile(head, 20) + 1e-9
    thr = max(6 * noise, 0.03 * env.max())
    idx = np.argmax(env > thr)
    return float(idx * hop / sr)


def spectral_pitch_check(x: np.ndarray, sr: int, midi: int, onset_s: float) -> dict:
    """Independent check that the note's pitch matches its name (not the engine's estimator).

    Early window (onset+0.08 s .. +0.88 s; +0.38 s above MIDI 83, where notes die quickly; where the note still dominates), zero-padded Blackman-Harris spectrum,
    peaks above -50 dB re the strongest.  For every candidate chromatic note k semitones from the label
    (k=-14..+14, i.e. also octave-low/high mislabels) we compute the fraction of peak energy explained by
    partials n=1..30 of f_et(k) with a typical stretch B_typ (matching tolerance +-25 cents).  The label is
    consistent if k=0 explains at least 90% of the best candidate's explained energy and (for k != 0 ties,
    e.g. octave aliases) no other candidate explains clearly more.  The cents offset is the energy-weighted mean
    deviation of the matched peaks from n*f0*sqrt(1+B_typ n^2) (B_typ is only a rough prior, so |dev| < ~20 cents
    is 'consistent', not a precision measurement).
    """
    from scipy.signal import find_peaks
    from scipy.signal.windows import blackmanharris
    a = int((onset_s + 0.08) * sr)
    seg = x[a: a + int((0.8 if midi < 84 else 0.3) * sr)]
    if len(seg) < sr // 4:
        return {"ok": False, "reason": "too short"}
    nfft = 1 << 19
    spec = np.abs(np.fft.rfft(seg * blackmanharris(len(seg)), nfft))
    fr = np.fft.rfftfreq(nfft, 1 / sr)
    band = (fr > 15) & (fr < 9000)
    pk, _ = find_peaks(np.where(band, spec, 0), height=spec[band].max() * 10 ** (-50 / 20), distance=40)
    if len(pk) < 3:
        return {"ok": False, "reason": f"only {len(pk)} spectral peaks"}
    pf, pe = fr[pk], spec[pk] ** 2
    tot = pe.sum()

    def explained(f0, B):
        n = np.arange(1, 31)
        p = n * f0 * np.sqrt(1 + B * n * n)
        p = p[p < 9000]
        if len(p) == 0:
            return 0.0, None
        d = 1200 * np.log2(pf[:, None] / p[None, :])
        j = np.argmin(np.abs(d), axis=1)
        dd = d[np.arange(len(pf)), j]
        ok = np.abs(dd) < 25
        return pe[ok].sum() / tot, (np.average(dd[ok], weights=pe[ok]) if ok.any() else None)

    res = {}
    for k in range(-14, 15):
        mk = midi + k
        if mk < 12:
            continue
        B_typ = 10 ** np.interp(mk, [21, 60, 108], [-3.3, -3.7, -2.0])
        ex, dev = explained(440.0 * 2 ** ((mk - 69) / 12), B_typ)
        res[k] = (ex, dev)
    best_k = max(res, key=lambda k: res[k][0])
    ex0, dev0 = res[0]
    return {"ok": True, "n_peaks": int(len(pk)), "explained_label": float(ex0),
            "best_semitone_offset": int(best_k), "explained_best": float(res[best_k][0]),
            "median_dev_cents": None if dev0 is None else float(dev0),
            "label_consistent": bool(ex0 >= 0.95 * res[best_k][0]),
            "inconclusive": bool(res[best_k][0] < 0.3),
            "octave_alias_only": bool(abs(best_k) == 12 and ex0 >= 0.75 * res[best_k][0])}


def process_note(raw: Path, midi: int, out: Path) -> dict:
    info = sf.info(str(raw))
    x, sr = sf.read(str(raw), dtype="float64", always_2d=True)
    peak_in = float(np.abs(x).max())
    mono = x.mean(axis=1)
    if sr != SR:
        g = np.gcd(sr, SR)
        mono = resample_poly(mono, SR // g, sr // g)
        sr = SR
    onset = find_onset(mono, sr)
    start = max(0, int(round((onset - PRE_ROLL_S) * sr)))
    seg = mono[start: start + int(TOTAL_S * sr)]
    sf.write(str(out), seg, sr, subtype="PCM_16")
    chk = spectral_pitch_check(mono, sr, midi, onset)
    anomalies = []
    if info.channels != 2:
        anomalies.append(f"channels={info.channels}")
    if info.samplerate != SR:
        anomalies.append(f"source_sr={info.samplerate} (resampled)")
    if peak_in >= 0.999:
        anomalies.append("source clipping (peak >= 0.999)")
    if peak_in < 0.01:
        anomalies.append(f"very quiet source (peak {peak_in:.4f})")
    if onset > 3.0:
        anomalies.append(f"late onset {onset:.2f}s")
    if len(seg) < int(TOTAL_S * sr) - 1:
        anomalies.append(f"short note: {len(seg)/sr:.2f}s after trim")
    if not chk.get("ok"):
        anomalies.append("pitch check not possible: " + chk.get("reason", ""))
    else:
        if chk["inconclusive"]:
            anomalies.append("pitch check inconclusive (note already decayed / too few partials above the noise)")
        elif chk["octave_alias_only"]:
            pass  # octave aliasing is inherent to a harmonic-explained-energy test; label not contradicted
        elif not chk["label_consistent"]:
            anomalies.append(f"pitch check: best-explaining note is {chk['best_semitone_offset']:+d} semitones from the "
                             f"label (explained {chk['explained_best']:.2f} vs {chk['explained_label']:.2f} for the label)")
        elif chk["median_dev_cents"] is not None and abs(chk["median_dev_cents"]) > 25:
            anomalies.append(f"pitch {chk['median_dev_cents']:+.0f} cents from name (rough, B prior only)")
    # decay into the recording's own noise floor (real treble notes die within ~1 s)
    hop = int(0.05 * sr)
    env = np.sqrt(np.mean(seg[: len(seg) // hop * hop].reshape(-1, hop) ** 2, axis=1)) + 1e-9
    floor = np.median(env[-max(4, len(env) // 5):])
    above = np.nonzero(env > 2 * floor)[0]
    decay_to_floor = float((above[-1] + 1) * 0.05 - PRE_ROLL_S) if len(above) else 0.0
    if decay_to_floor < 1.5:
        anomalies.append(f"note decays to within 6 dB of the recording noise floor after {decay_to_floor:.2f}s "
                         f"(the engine's 2 s analysis window will be mostly noise)")
    return {
        "midi": midi,
        "wav": str(out.relative_to(IOWA.parent.parent.parent)),
        "onset_s": round(onset, 4),
        "duration_s": round(len(seg) / sr, 4),
        "decay_to_noise_floor_s": round(decay_to_floor, 2),
        "peak_level_dbfs": round(20 * np.log10(max(np.abs(seg).max(), 1e-9)), 2),
        "source_peak_dbfs": round(20 * np.log10(max(peak_in, 1e-9)), 2),
        "pitch_check": chk,
        "anomalies": anomalies,
    }


# ----------------------------------------------------------------------------- content-pitch check (step 0)
def _fet(m: float) -> float:
    return 440.0 * 2.0 ** ((m - 69) / 12.0)


def content_pitch_check(raw: Path, midi: int) -> dict:
    """Independent check of what the RAW file actually contains (not the engine's estimator).

    Peaks of a long zero-padded Blackman-Harris spectrum (first 2 s after the onset, 1 s above MIDI 83) are
    matched against the inharmonic series n*f0*sqrt(1+B*n^2) for f0 within +-70 cents of the chromatic
    note k semitones from the label (k=-3..+3) and a log grid of B; score = fraction of peak energy within
    +-10 cents of a model partial.  `best_k != 0` with a good score and a poor label score means the file
    holds a different note than its name says (how SOURCES was found).
    """
    from scipy.signal import find_peaks
    from scipy.signal.windows import blackmanharris
    x, sr = sf.read(str(raw), dtype="float64", always_2d=True)
    y = x.mean(axis=1)
    env = np.sqrt(np.convolve(y ** 2, np.ones(441) / 441, "same"))
    on = float(np.argmax(env > 0.1 * env.max()) / sr)
    a = int((on + 0.1) * sr)
    seg = y[a: a + int((1.0 if midi >= 84 else 2.0) * sr)]
    if len(seg) < sr // 2:
        return {"ok": False, "reason": "too short"}
    N = 1 << 19
    sp = np.abs(np.fft.rfft(seg * blackmanharris(len(seg)), N))
    fr = np.fft.rfftfreq(N, 1 / sr)
    m = (fr > 20) & (fr < 6000)
    pk, _ = find_peaks(np.where(m, sp, 0), height=sp[m].max() * 10 ** (-45 / 20), distance=30)
    if len(pk) < 4:
        return {"ok": False, "reason": f"only {len(pk)} peaks"}
    l, c, r = np.log(sp[pk - 1]), np.log(sp[pk]), np.log(sp[pk + 1])
    pf = fr[pk] + 0.5 * (l - r) / (l - 2 * c + r) * (fr[1] - fr[0])
    pe = sp[pk] ** 2
    n = np.arange(1, 80)

    def score(f0, B):
        p = n * f0 * np.sqrt(1 + B * n * n)
        p = p[p < 6000]
        d = np.abs(1200 * np.log2(pf[:, None] / p[None, :])).min(axis=1)
        return pe[d < 10].sum() / pe.sum()

    best = []
    for k in range(-3, 4):
        bk = (0.0, 0.0)
        for cc in np.arange(-70, 70.1, 3):
            for B in np.geomspace(5e-5, 2e-2, 12):
                sc = score(_fet(midi + k) * 2 ** (cc / 1200), B)
                if sc > bk[0]:
                    bk = (sc, cc)
        best.append((bk[0], k, bk[1]))
    best.sort(reverse=True)
    lab = [b for b in best if b[1] == 0][0]
    return {"ok": True, "best_semitone_offset": best[0][1], "best_score": float(best[0][0]),
            "best_cents_re_that_note": float(best[0][2]), "label_score": float(lab[0]),
            "label_cents": float(lab[2])}


def flag_unusable(write: bool = True) -> dict[int, str]:
    """Add `unusable` / `unusable_reason` / `content_pitch` to every manifest note and return {midi: reason}.

    A note is unusable if its raw content is another note (best_k != 0 with score >= 0.8 and label score
    < 0.7 * best score) or if its trimmed audio duplicates another note's.  The benchmark skips these notes
    (datasets.registry).  Notes whose check is inconclusive (top octave: few partials) are NOT excluded."""
    man = json.loads(IOWA_MANIFEST.read_text())
    bad: dict[int, str] = {}
    for k, v in man["notes"].items():
        midi = int(k)
        raw = IOWA_RAW / v["raw_file"]
        chk = content_pitch_check(raw, midi) if raw.exists() else {"ok": False, "reason": "raw missing"}
        v["content_pitch"] = chk
        reasons = []
        if chk.get("ok") and chk["best_semitone_offset"] != 0 and chk["best_score"] >= 0.8 \
                and chk["label_score"] < 0.7 * chk["best_score"]:
            reasons.append(f"file content is {midi + chk['best_semitone_offset']} "
                           f"({chk['best_semitone_offset']:+d} semitones from the label): source file mislabelled")
        if any("sample-identical" in a for a in v.get("anomalies", [])):
            reasons.append("trimmed audio identical to another note's")
        v["unusable"] = bool(reasons)
        v["unusable_reason"] = "; ".join(reasons)
        if reasons:
            bad[midi] = v["unusable_reason"]
    if write:
        IOWA_MANIFEST.write_text(json.dumps(man, indent=1))
    return bad


def unusable_notes() -> dict[int, str]:
    """{midi: reason} from the manifest (empty if the manifest has not been flagged yet)."""
    if not IOWA_MANIFEST.exists():
        return {}
    man = json.loads(IOWA_MANIFEST.read_text())
    return {int(k): v.get("unusable_reason", "") for k, v in man["notes"].items() if v.get("unusable")}


def download(links: dict[int, str]) -> dict[int, dict]:
    IOWA_RAW.mkdir(parents=True, exist_ok=True)
    res: dict[int, dict] = {}
    total = sum(p.stat().st_size for p in IOWA_RAW.glob("*") if p.is_file())
    for midi, href in links.items():
        url = urllib.parse.urljoin(PAGE, urllib.parse.quote(href, safe="/%"))
        dest = IOWA_RAW / Path(href).name
        if dest.exists() and dest.stat().st_size > 0:
            res[midi] = {"url": url, "file": dest.name, "status": "cached"}
            continue
        if total > MAX_TOTAL_BYTES:
            res[midi] = {"url": url, "file": dest.name, "status": "skipped: size budget"}
            continue
        part = dest.with_suffix(".part")
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=120) as r, open(part, "wb") as f:
                while chunk := r.read(1 << 20):
                    f.write(chunk)
            part.rename(dest)
            total += dest.stat().st_size
            res[midi] = {"url": url, "file": dest.name, "status": "downloaded"}
        except Exception as e:  # noqa: BLE001 - recorded as a gap
            part.unlink(missing_ok=True)
            res[midi] = {"url": url, "file": dest.name, "status": f"FAILED: {type(e).__name__}: {e}"}
        time.sleep(PAUSE_S)
    return res


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-download", action="store_true")
    ap.add_argument("--flag-only", action="store_true", help="only (re)compute the unusable flags in the manifest")
    a = ap.parse_args()
    if a.flag_only:
        print("unusable:", flag_unusable())
        return
    IOWA_WAV.mkdir(parents=True, exist_ok=True)
    page_cache = IOWA / "page.html"
    if not page_cache.exists():
        req = urllib.request.Request(PAGE, headers={"User-Agent": UA})
        page_cache.write_bytes(urllib.request.urlopen(req, timeout=60).read())
    links = note_links(page_cache.read_text(errors="replace"))
    hrefs = {m: h for m, (_, h) in links.items()}
    dl = {m: {"url": urllib.parse.urljoin(PAGE, urllib.parse.quote(h, safe="/%")), "file": Path(h).name,
              "status": "not attempted"} for m, h in hrefs.items()} if a.no_download else download(hrefs)
    notes, gaps = {}, {}
    for m in range(21, 109):
        if m not in links:
            gaps[m] = "no file holds this note" if m in SOURCES else "no ff link on page"
            (IOWA_WAV / f"note_{m:03d}.wav").unlink(missing_ok=True)     # of an earlier import
    for midi, d in dl.items():
        raw = IOWA_RAW / d["file"]
        rec = {"source_url": d["url"], "layer": links[midi][0], "download": d["status"]}
        if not raw.exists() or raw.stat().st_size == 0:
            gaps[midi] = d["status"]
            continue
        try:
            rec["raw_file"] = raw.name
            rec["raw_bytes"] = raw.stat().st_size
            rec["sha256"] = sha256(raw)
            out = IOWA_WAV / f"note_{midi:03d}.wav"
            rec.update(process_note(raw, midi, out))
            notes[midi] = rec
        except (RuntimeError, sf.LibsndfileError) as e:  # decoder rejected the file => genuinely corrupt
            gaps[midi] = f"corrupt/undecodable: {type(e).__name__}: {e}"
    # duplicate detection on the trimmed int16 audio (a mislabelled/duplicated sample would be sample-identical)
    seen: dict[str, int] = {}
    for k in sorted(notes):
        d, _ = sf.read(str(IOWA_WAV / f"note_{k:03d}.wav"), dtype="int16")
        h = hashlib.sha256(d.tobytes()).hexdigest()
        notes[k]["trimmed_audio_sha256"] = h
        if h in seen:
            for a_, b_ in ((k, seen[h]), (seen[h], k)):
                notes[a_]["anomalies"].append(f"trimmed audio is sample-identical to note {b_} (duplicate/mislabelled source)")
        seen.setdefault(h, k)
    manifest = {"source_page": PAGE, "instrument": "Steinway & Sons model B (Univ. of Iowa MIS, 2001)",
                "layer": LAYER, "processing": f"stereo mean -> mono, {SR} Hz, 16-bit; start = onset - {PRE_ROLL_S}s; "
                f"max {TOTAL_S}s; no normalisation/looping/pitch change",
                "notes": {str(k): v for k, v in sorted(notes.items())},
                "gaps": {str(k): v for k, v in sorted(gaps.items())}}
    IOWA_MANIFEST.write_text(json.dumps(manifest, indent=1))
    flag_unusable()
    n_an = sum(1 for v in notes.values() if v["anomalies"])
    print(f"{len(notes)} notes processed, {len(gaps)} gaps {sorted(gaps)}, {n_an} with anomalies")


if __name__ == "__main__":
    main()
