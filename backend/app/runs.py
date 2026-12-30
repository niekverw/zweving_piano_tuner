"""Rules about tuning runs that are shared by the router and the worker: which run is "the" run of a method and profile,
which other profiles are run alongside, and whether a stored run can be reused."""
from sqlalchemy import func
from sqlalchemy.orm import Session

from engine.profiles import DEFAULT_PROFILE, list_profile_names, load_profile
from engine.settings import SettingsError

from .models import AnalysisResult, PianoSession, Recording, TuningRun
from .provenance import lacks_keys, run_status


def profile_of(run) -> str:
    """Profile name of a run; rows from before profiles existed (None) count as the default."""
    return run.profile or DEFAULT_PROFILE


def current_runs(runs_newest_first) -> list:
    """The runs that matter now, in the order given: the newest of every (algorithm, profile), and its newest finished one
    when the newest is still busy or failed, so that there is always a curve to show."""
    newest, finished, out = set(), set(), []
    for r in runs_newest_first:
        key = (r.algorithm, profile_of(r))
        if key not in newest or (r.status == "done" and key not in finished):
            out.append(r)
        newest.add(key)
        if r.status == "done":
            finished.add(key)
    return out


def drop_replaced_runs(db: Session, run) -> int:
    """Delete the earlier runs that `run`, which has just ended, replaces: same session, method and profile.  Old runs are not
    kept.  A failed run replaces only earlier failures, never a finished curve.  The caller commits."""
    gone = ("done", "failed") if run.status == "done" else ("failed",) if run.status == "failed" else ()
    old = [r for r in db.query(TuningRun).filter(TuningRun.session_id == run.session_id, TuningRun.algorithm == run.algorithm,
                                                 TuningRun.id < run.id, TuningRun.status.in_(gone)).all()
           if profile_of(r) == profile_of(run)]
    for r in old:
        db.delete(r)
    return len(old)


def companion_profiles(algorithm: str, profile_name: str) -> list[str]:
    """Other stretch presets (profile `kind` "stretch") whose settings give THIS method a different result than `profile_name`:
    they are computed in the same job so that switching preset in the UI needs no new run.  Only the Zweving curve
    differs between today's presets, so for the other methods this is empty (their results would be identical)."""
    try:
        mine = load_profile(profile_name)
    except SettingsError:
        return []
    if mine.kind != "stretch":
        return []
    out = []
    for name in list_profile_names():
        if name == profile_name:
            continue
        try:
            p = load_profile(name)
        except SettingsError:
            continue
        if p.kind == "stretch" and p.settings.method_hash(algorithm) != mine.settings.method_hash(algorithm):
            out.append(name)
    return out


def inputs_changed_since(db: Session, session_id: int, run) -> bool:
    """True when a recording of the session was (re)recorded or (re)analysed after `run` was created, or when `run` says
    nothing about some key of the piano: the run no longer describes the data.  (Settings drift is `run_status`, not this.)"""
    if lacks_keys(run, db.get(PianoSession, session_id)):
        return True
    newest = db.query(func.max(Recording.updated_at)).filter(Recording.session_id == session_id).scalar()
    newest_an = (db.query(func.max(AnalysisResult.created_at)).join(Recording, AnalysisResult.recording_id == Recording.id)
                 .filter(Recording.session_id == session_id).scalar())
    stamps = [t for t in (newest, newest_an) if t is not None]
    return bool(stamps) and max(stamps) > run.created_at


def reusable(db: Session, session_id: int, run) -> bool:
    """A finished run that matches today's settings of its profile and the current recordings can stand in for a new one."""
    return (run is not None and run.status == "done" and run_status(run)[0] is False
            and not inputs_changed_since(db, session_id, run))


def latest_run(db: Session, session_id: int, algorithm: str, profile_name: str):
    runs = (db.query(TuningRun).filter(TuningRun.session_id == session_id, TuningRun.algorithm == algorithm)
            .order_by(TuningRun.created_at.desc(), TuningRun.id.desc()).all())
    return next((r for r in runs if profile_of(r) == profile_name), None)
