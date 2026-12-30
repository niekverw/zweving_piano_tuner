"""Background analysis and tuning jobs.

Design rules (step 8):
* A database connection is NEVER held while audio is analysed: phase 1 (short session) reads/marks the row,
  the engine runs with no session open, phase 2 (short session) writes the result.  88 simultaneous uploads
  used to hold 88 connections for the whole analysis and exhausted the pool.
* At most ANALYSIS_CONCURRENCY analyses (and TUNING_CONCURRENCY tuning runs) execute at once; the rest wait in
  the event loop without occupying a thread of the shared request thread pool.
* Stale-upload protection: a result is stored only while the row still names the file that was analysed.
"""
import asyncio
import logging
import os
import re
from contextlib import asynccontextmanager

import anyio
import anyio.to_thread

from . import limits, storage
from .database import SessionLocal
from .models import Recording, AnalysisResult, PianoSession, TuningRun
from engine.core import AnalysisEngine
from engine.methods import FAMILY
from engine.profiles import default_settings
from engine.quality import against_piano
from engine.settings import Settings, DEFAULT_SETTINGS
from engine.tuning_report import NOTES_KEY, note_provenance
from engine.b_select import select_b
from engine.modelled_b import optimize_tuning_modelled_b
from .provenance import provenance_for_analysis
from .runs import drop_replaced_runs

engine = AnalysisEngine()
log = logging.getLogger("uvicorn.error")

ANALYSIS_CONCURRENCY = int(os.getenv("ANALYSIS_CONCURRENCY", "2"))
TUNING_CONCURRENCY = int(os.getenv("TUNING_CONCURRENCY", "1"))

_limiters: dict = {}


def _limiter(kind: str, size: int):
    """One CapacityLimiter per (event loop, kind): limiters belong to the loop they were created in."""
    loop = asyncio.get_running_loop()
    key = (id(loop), kind)
    if key not in _limiters:
        _limiters.clear() if len(_limiters) > 16 else None
        _limiters[key] = anyio.CapacityLimiter(size)
    return _limiters[key]


def _public_error(e: Exception) -> str:
    """What is stored and shown: everyone who sees the piano can read it, so no paths of the server.  The log has the whole error."""
    log.warning("Job failed", exc_info=e)
    return re.sub(r"['\"]?(?<![\w])\.{0,2}/[^\s'\":]+['\"]?", "the file", str(e))[:300]


def _is_suspect(note_analysis) -> tuple[bool, str]:
    """Quality verdict.  The decision is made by engine.quality (named checks); this wrapper only reads it."""
    return bool(getattr(note_analysis, "suspect", False)), str(getattr(note_analysis, "suspect_reasons", "") or "")


def _f(x):
    return None if x is None else float(x)


def _floats(xs):
    return [float(x) for x in (xs or [])]


def _algorithm_labels(na) -> tuple[str, str]:
    """(about f0, about B).  "+assumed_B" says f0 rests on an assumed B (PIT-09); B's own source is in the second."""
    f_lab = "partial_series_fit" + ("+assumed_B" if getattr(na, "f0_estimated", None) else "") + ("+pyin_check" if getattr(na, "pyin_f0_hz", None) else "")
    src = getattr(na, "B_source", None) or "pfd"
    b_lab = src + ("_low" if getattr(na, "b_confidence", None) == "low" else "") + ("" if getattr(na, "B", None) is not None else "_invalid") + \
            "+joint_nmf" + ("" if getattr(na, "B_joint", None) is not None else "_invalid")
    return f_lab, b_lab


def _row_of_take(db, recording_id: int, wav_path: str):
    """The recording, while `wav_path` is still its take (every take has a file name of its own)."""
    return db.query(Recording).filter(Recording.id == recording_id, Recording.wav_path == wav_path).first()


def analyze_recording(recording_id: int, wav_path: str, midi_note: int):
    """Synchronous analysis of one recording (runs in a worker thread via analyze_recording_queued).
    A take replaced while it waited is not analysed: the new one has a job of its own.  (One note, uploaded again
    and again, filled the queue for hours.)"""
    # phase 1: mark the row, then release the connection
    db = SessionLocal()
    try:
        recording = _row_of_take(db, recording_id, wav_path)
        if recording is None:
            return
        recording.status = "analyzing"
        db.commit()
    finally:
        db.close()

    # phase 2: audio analysis WITHOUT any database session
    fields, status, snr_db = measure(wav_path, midi_note)

    # phase 3: store the result in a short session, unless a newer take has the row: its own analysis owns it
    with storage.takes_lock:
        db = SessionLocal()
        try:
            recording = _row_of_take(db, recording_id, wav_path)
            if recording is None:
                return
            db.query(AnalysisResult).filter(AnalysisResult.recording_id == recording_id).delete()
            db.add(AnalysisResult(recording_id=recording_id, **fields))
            recording.status = status
            if "snr_db" in fields:
                recording.snr_db = snr_db
            db.flush()
            _compare_with_piano(db, recording.session_id)
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()


def _compare_with_piano(db, session_id: int):
    """Judges the pitch of every note of the piano again now that one has changed (engine Q-07).  The caller commits."""
    rows = (db.query(Recording.id, Recording.midi_note, Recording.status, AnalysisResult.id, AnalysisResult.cents_deviation,
                     AnalysisResult.error_message)
            .join(AnalysisResult, AnalysisResult.recording_id == Recording.id)
            .filter(Recording.session_id == session_id, Recording.status.in_(["done", "suspect"])).all())
    now = against_piano({note: (cents, why or "") for _, note, _, _, cents, why in rows if cents is not None}, default_settings().quality)
    for recording_id, note, status, result_id, _, why in rows:
        if note not in now or now[note] == (why or ""):
            continue
        db.query(AnalysisResult).filter(AnalysisResult.id == result_id).update({AnalysisResult.error_message: now[note] or None})
        verdict = "suspect" if now[note] else "done"
        if verdict != status:                  # a change of status makes the curves out of date (runs.inputs_changed_since)
            # unless it was sent to be analysed again meanwhile: then it keeps "analyzing", and that job judges it
            db.query(Recording).filter(Recording.id == recording_id, Recording.status == status).update({Recording.status: verdict})


def measure(wav_path: str, midi_note: int) -> tuple[dict, str, float | None]:
    """A take's analysis and check: the fields of an AnalysisResult, the status of the recording, its SNR."""
    prov = provenance_for_analysis()          # settings = the default profile, recorded with the result
    try:
        na = engine.analyze_note(wav_path, midi_note, settings=default_settings())
    except Exception as e:  # noqa: BLE001
        return ({"error_message": _public_error(e), "algorithm_f0": "partial_series_fit", "algorithm_B": "pfd", **prov},
                "suspect", None)
    f_lab, b_lab = _algorithm_labels(na)
    suspect, reason = _is_suspect(na)
    fields = dict(
        f0_hz=_f(na.f0_hz), f0_et_hz=_f(na.f0_et_hz), cents_deviation=_f(na.cents_deviation),
        f0_sigma_cents=_f(na.f0_sigma_cents), f0_estimated=na.f0_estimated,
        B=_f(na.B), B_joint=_f(na.B_joint), f0_hz_joint=_f(na.f0_hz_joint),
        partials_hz=_floats(na.partials_hz), partials_amplitude=_floats(na.partials_amplitude),
        partials_hz_joint=_floats(na.partials_hz_joint),
        partials_amplitude_joint=_floats(na.partials_amplitude_joint),
        snr_db=_f(na.snr_db), onset_s=_f(na.onset_s), duration_s=_f(na.duration_s),
        pyin_voiced_ratio=_f(na.pyin_voiced_ratio), f0_confidence=_f(na.f0_confidence),
        fft_peak_hz=_f(na.fft_peak_hz), noise_floor_db=_f(na.noise_floor_db),
        decay_tau_s=_f(na.decay_tau_s), spectral_centroid_hz=_f(na.spectral_centroid_hz),
        stretch_factor=_f(na.stretch_factor), unison_split_cents=_f(na.unison_split_cents),
        algorithm_f0=f_lab, algorithm_B=b_lab,
        error_message=(reason or None) if suspect else None, **prov,
    )
    return fields, "suspect" if suspect else "done", _f(na.snr_db)


async def limited(kind: str, size: int, work, *args):
    """`work(*args)` in a thread, at most `size` of a kind at once; no thread is held while waiting."""
    return await anyio.to_thread.run_sync(work, *args, limiter=_limiter(kind, size))


_turns: dict = {}     # (event loop, client) -> [its limiter, its jobs]


@asynccontextmanager
async def _turn(client: str):
    """Of one client only as many jobs stand in line for a slot as there are slots, so whatever one has queued,
    another's job waits behind a few of them at most."""
    key = (asyncio.get_running_loop(), client)
    entry = _turns.setdefault(key, [anyio.CapacityLimiter(ANALYSIS_CONCURRENCY), 0])
    entry[1] += 1
    try:
        async with entry[0]:
            yield
    finally:
        entry[1] -= 1
        if not entry[1]:
            del _turns[key]


async def analyze_recording_queued(recording_id: int, wav_path: str, midi_note: int, client: str,
                                   reserved: bool = False):
    """What the routers schedule: waits for a free slot, then analyses.  `reserved`: after
    limits.reserve("analysis", client), as for a new take; analysing again is not counted."""
    try:
        async with _turn(client):
            await limited("analysis", ANALYSIS_CONCURRENCY, analyze_recording, recording_id, wav_path, midi_note)
    finally:
        if reserved:
            limits.release("analysis", client)


def _run_tuning(tuning_run_id: int, session_id: int):
    db = SessionLocal()
    try:
        tuning_run = db.query(TuningRun).filter(TuningRun.id == tuning_run_id).first()
        if tuning_run is None:
            return
        algorithm, settings_json = tuning_run.algorithm, tuning_run.settings_json
        tuning_run.status = "running"
        db.commit()
    finally:
        db.close()

    result = compute_curve(session_id, algorithm, settings_json)

    db = SessionLocal()
    try:
        tuning_run = db.query(TuningRun).filter(TuningRun.id == tuning_run_id).first()
        if tuning_run is None:
            return
        for field, value in result.items():
            setattr(tuning_run, field, value)
        drop_replaced_runs(db, tuning_run)
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def compute_curve(session_id: int, algorithm: str, settings_json: dict | None) -> dict:
    """Reads the piano's notes and computes one method: the fields of the TuningRun that change.  Writes nothing."""
    # ---- phase 1: read everything needed, then release the connection
    db = SessionLocal()
    try:
        # the settings the run was created with (full resolved JSON); old rows without it use the defaults
        run_settings = Settings.from_dict(settings_json) if settings_json else DEFAULT_SETTINGS
        piano = db.get(PianoSession, session_id)
        keys = range(piano.key_min, piano.key_max + 1)
        recs = (db.query(Recording)
                .filter(Recording.session_id == session_id, Recording.status.in_(["done", "suspect"])).all())
        wav_paths = {r.midi_note: r.wav_path for r in recs if r.wav_path is not None}
        b_pfd, b_nmf, f0_cents, b_conf, doubtful = {}, {}, {}, {}, {}
        for r in recs:
            ar = r.analysis_result
            if r.status == "suspect":
                doubtful[r.midi_note] = (ar.error_message if ar is not None and ar.error_message else "flagged suspect")
            if ar is None:
                continue
            b_pfd[r.midi_note] = ar.B
            b_nmf[r.midi_note] = ar.B_joint
            if ar.B is not None:   # confidence travels in the stored algorithm_B label (no new column): 'partial_fit_low+...'
                b_conf[r.midi_note] = "low" if (ar.algorithm_B or "").startswith("partial_fit_low") else "high"
            # stored cents are only trusted if produced by the partial-series fit (older rows: pYIN grid, ET fallback)
            if (ar.algorithm_f0 or "").startswith("partial_series_fit") and ar.cents_deviation is not None:
                f0_cents[r.midi_note] = float(ar.cents_deviation)
    finally:
        db.close()

    # ---- phase 2: compute without a session
    out, per_note, err = None, None, None
    try:
        if not wav_paths:
            raise ValueError("There are no analyzed recordings yet.")
        family = FAMILY[algorithm]
        if family == "cri":
            b_values = {m: (b_pfd.get(m) or b_nmf.get(m)) for m in set(b_pfd) | set(b_nmf)}
            b_values = {m: v for m, v in b_values.items() if v}
            out, per_note = engine.optimize_tuning_from_paths_cri(wav_paths, b_values=b_values, f0_cents=f0_cents, settings=run_settings,
                                                                 doubtful=doubtful)
        elif family == "railsback":
            out = engine.optimize_tuning_from_paths_railsback(wav_paths, algorithm, b_pfd, b_nmf, b_confidence=b_conf,
                                                              settings=run_settings, doubtful=doubtful)
        elif family == "modelled_b":
            out = optimize_tuning_modelled_b(wav_paths, b_pfd, b_nmf, b_confidence=b_conf, settings=run_settings,
                                             doubtful=doubtful, keys=keys)
        else:   # entropy family
            out = engine.optimize_tuning_from_paths(wav_paths, algorithm=algorithm, f0_cents=f0_cents, settings=run_settings,
                                                    doubtful=doubtful,
                                                    b_values=select_b(b_pfd, b_nmf, sorted(wav_paths), run_settings, "best", doubtful).values)
        if len(out.deviations) < 2:            # A4 is 0 by definition: that alone is no curve
            raise ValueError("Not enough notes yet. This method has no value for any key but the one it starts from. "
                             "Record more notes on both sides of A4, or record the doubtful ones again.")
    except Exception as e:  # noqa: BLE001
        err = _public_error(e)

    if err is not None:
        return {"status": "failed", "error_message": err}
    # CRI keeps its MAT results keyed by note (what the frontend reads); EVERY method adds the per-note account
    # under the reserved key "_notes": {midi: {status, reason, has_deviation, doubtful?, ...}}
    stored = {str(k): v for k, v in (per_note or {}).items()}
    stored[NOTES_KEY] = {str(k): v for k, v in note_provenance(out, {*wav_paths, *out.notes}, doubtful).items()}
    return {"status": "done", "deviations_json": {str(k): v for k, v in out.deviations.items()},
            "per_note_analysis_json": stored}


def run_tuning_optimization(tuning_run_id: int, session_id: int, then: tuple[int, ...] = ()):
    """Synchronous tuning job; `then` = further runs of the same request (the other stretch presets of a method), done one
    after another in this job.  One failing run must not stop the others (a failed run stores its own error)."""
    _run_tuning(tuning_run_id, session_id)
    for rid in then:
        try:
            _run_tuning(rid, session_id)
        except Exception:  # noqa: BLE001
            continue


async def run_tuning_optimization_queued(tuning_run_id: int, session_id: int, then: tuple[int, ...] = (),
                                         client: str = ""):
    """After limits.reserve("curve", client, 1 + len(then))."""
    try:
        await limited("tuning", TUNING_CONCURRENCY, run_tuning_optimization, tuning_run_id, session_id, then)
    finally:
        limits.release("curve", client, 1 + len(then))
