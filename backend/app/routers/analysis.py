from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks, Request
from sqlalchemy.orm import Session
from typing import List, Dict

from .. import limits, trials
from ..access import current_user, is_mine
from ..database import get_db
from ..models import Recording, AnalysisResult, TuningRun, PianoSession, User
from ..schemas import AnalysisResultResponse, FullAnalysisResult, FullTuningRun, TuningRunCreate, TuningRunResponse
from ..worker import run_tuning_optimization_queued
from ..provenance import resolve_profile, provenance_for_run, analysis_out_of_date, stamp_run, current_measurement_hash
from ..runs import profile_of, latest_run, current_runs, companion_profiles, reusable
from engine.methods import METHODS
from engine.pitch import f0_margin_cents
from engine.profiles import default_settings
from engine.settings import SettingsError

router = APIRouter()


def _results(db: Session, session_id: int) -> list:
    results = (
        db.query(AnalysisResult)
        .join(Recording, AnalysisResult.recording_id == Recording.id)
        .filter(Recording.session_id == session_id)
        .all()
    )
    measurement = default_settings().measurement       # what notes are analysed with
    now = current_measurement_hash()
    for r in results:
        r.out_of_date = analysis_out_of_date(r, now)
        r.f0_margin_cents = f0_margin_cents(r.f0_sigma_cents, measurement)
    return results


def stored_results(db: Session, session_id: int) -> list[dict]:
    """The results in full (for the download)."""
    return [FullAnalysisResult.model_validate(r).model_dump(mode="json") for r in _results(db, session_id)]


def stored_curves(db: Session, session: PianoSession) -> list[dict]:
    """The finished curves in full (for the download)."""
    return [FullTuningRun.model_validate(r).model_dump(mode="json")
            for r in _current(db, session) if r.status == "done"]


def _current(db: Session, session: PianoSession) -> list:
    runs = (db.query(TuningRun).filter(TuningRun.session_id == session.id, TuningRun.algorithm.in_(METHODS))
            .order_by(TuningRun.created_at.desc(), TuningRun.id.desc()).all())
    chosen = current_runs(runs)
    for run in chosen:
        stamp_run(run, session)
    return chosen


@router.get("/{session_id}/analysis", response_model=List[AnalysisResultResponse])
def get_analysis_results(session_id: int, db: Session = Depends(get_db, scope="function")):
    session = db.query(PianoSession).filter(PianoSession.id == session_id).first()
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")

    return _results(db, session_id)


@router.get("/{session_id}/analysis/status", response_model=Dict[str, str])
def get_analysis_status(session_id: int, db: Session = Depends(get_db, scope="function")) -> Dict[str, str]:
    session = db.query(PianoSession).filter(PianoSession.id == session_id).first()
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")

    recordings = (
        db.query(Recording)
        .filter(Recording.session_id == session_id)
        .all()
    )
    return {str(rec.midi_note): rec.status for rec in recordings}


def _new_run(db: Session, session_id: int, algorithm: str, profile) -> TuningRun:
    run = TuningRun(session_id=session_id, algorithm=algorithm, status="pending", **provenance_for_run(profile))
    db.add(run)
    db.commit()
    db.refresh(run)
    return run


@router.post("/{session_id}/analysis/tuning-run", response_model=TuningRunResponse)
def create_tuning_run(
    session_id: int,
    data: TuningRunCreate,
    background_tasks: BackgroundTasks,
    request: Request,
    force: bool = False,
    db: Session = Depends(get_db, scope="function"),
    user: User | None = Depends(current_user),
):
    """Start a run of a method with a profile, or return the existing one.

    Without `force` (body field or ?force=true): if the latest run of this (method, profile) is done, matches today's
    settings of that profile and the recordings are unchanged, it is returned and nothing is created or computed.  Otherwise a
    new run is made; when it is done it replaces the earlier runs of that method and profile (`drop_replaced_runs`).  A method whose result differs between
    the stretch presets (the Zweving curve) is also run for the other presets in the same job, as separate runs with their
    own provenance; presets that already have a reusable run are skipped.

    On a piano that is not yours nothing is stored (and `force` is ignored): you get the stored run when it can be
    reused or is being computed, otherwise a trial run with a negative id, to be asked for by that id until it is done
    (app/trials.py).  Only the profile asked for is computed; trial runs are not in the list of runs."""
    session = db.query(PianoSession).filter(PianoSession.id == session_id).first()
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")
    try:
        profile = resolve_profile(data.profile)
    except SettingsError as e:
        raise HTTPException(status_code=400, detail=str(e))
    mine = is_mine(session, user)
    force = (force or data.force) and mine
    client = limits.client_of(request)

    def active(profile_name: str):
        return next((r for r in db.query(TuningRun).filter(
            TuningRun.session_id == session_id, TuningRun.algorithm == data.algorithm,
            TuningRun.status.in_(["pending", "running"])).all() if profile_of(r) == profile_name), None)

    if (running := active(profile.name)) is not None:
        if mine:
            raise HTTPException(status_code=409, detail="This method is already running")
        return running
    if not force:
        existing = latest_run(db, session_id, data.algorithm, profile.name)
        if reusable(db, session_id, existing):
            stamp_run(existing, session)
            return existing

    if not mine:
        trial = trials.existing(db, session_id, data.algorithm, profile.name)
        if trial is None:
            limits.reserve("curve", client)
            trial = trials.new(session_id, data.algorithm, provenance_for_run(profile))
            background_tasks.add_task(trials.calculate, trial, client)
        stamp_run(trial, session)
        return trial

    others = [name for name in companion_profiles(data.algorithm, profile.name)
              if active(name) is None
              and (force or not reusable(db, session_id, latest_run(db, session_id, data.algorithm, name)))]
    limits.reserve("curve", client, 1 + len(others))
    try:
        main = _new_run(db, session_id, data.algorithm, profile)
        then = tuple(_new_run(db, session_id, data.algorithm, resolve_profile(name)).id for name in others)
    except Exception:
        limits.release("curve", client, 1 + len(others))
        raise
    background_tasks.add_task(run_tuning_optimization_queued, main.id, session_id, then, client)
    stamp_run(main, session)
    return main


@router.get("/{session_id}/analysis/tuning-runs", response_model=List[TuningRunResponse])
def list_tuning_runs(session_id: int, db: Session = Depends(get_db, scope="function")):
    """The current runs, newest first: the latest per (algorithm, profile), plus its last finished one while a newer run is
    busy or has failed.  A Mild run does not hide the Normal run of the same method.  Each run carries its provenance (settings_hash, profile, engine_version,
    out_of_date, out_of_date_reason); all its settings come with the run asked for by its id."""
    session = db.query(PianoSession).filter(PianoSession.id == session_id).first()
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")

    return _current(db, session)


@router.get("/{session_id}/analysis/tuning-runs/{run_id}", response_model=FullTuningRun)
def get_tuning_run(session_id: int, run_id: int, db: Session = Depends(get_db, scope="function")):
    if run_id < 0:
        run = trials.get(session_id, run_id)
    else:
        run = (
            db.query(TuningRun)
            .filter(TuningRun.id == run_id, TuningRun.session_id == session_id, TuningRun.algorithm.in_(METHODS))
            .first()
        )
    if run is None:
        raise HTTPException(status_code=404, detail="Tuning run not found")
    session = db.get(PianoSession, session_id)
    stamp_run(run, session)
    return run
