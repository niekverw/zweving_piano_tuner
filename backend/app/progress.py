"""How far a piano is: the counts on every piano, and the few facts the list of pianos adds (`overviews_of`).

Counts are added up by the database: loading the takes of every piano took seconds on a full site."""
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import and_, case, func
from sqlalchemy.orm import Session

from engine.methods import METHODS

from .models import AnalysisResult, PianoSession, Recording, StringTuning, TuningRun
from .schemas import MarkedString, PianoOverview


@dataclass(frozen=True)
class Progress:
    recorded: int = 0
    suspect: int = 0
    last_activity: datetime | None = None     # when the newest take was made; analysing it again does not count


def progress_of(db: Session, session_id: int | None = None) -> dict[int, Progress]:
    """By piano id, for one piano or for all."""
    query = (db.query(PianoSession.id, func.count(Recording.id),
                      func.count(case((Recording.status == "suspect", 1))), func.max(Recording.created_at))
             .outerjoin(Recording, Recording.session_id == PianoSession.id)
             .group_by(PianoSession.id))
    if session_id is not None:
        query = query.filter(PianoSession.id == session_id)
    return {i: Progress(recorded=recorded, suspect=suspect, last_activity=activity)
            for i, recorded, suspect, activity in query}


def overviews_of(db: Session) -> defaultdict[int, PianoOverview]:
    """By piano id, for all pianos at once: three queries of a few columns, never the stored partials or curves."""
    out: defaultdict[int, PianoOverview] = defaultdict(PianoOverview)
    no_pitch = and_(AnalysisResult.id.is_not(None), AnalysisResult.f0_hz.is_(None))
    takes = (db.query(Recording.session_id, Recording.midi_note, Recording.status, no_pitch)
             .outerjoin(AnalysisResult, AnalysisResult.recording_id == Recording.id)
             .order_by(Recording.midi_note, Recording.id))
    for piano, midi, status, unmeasured in takes:
        out[piano].statuses[midi] = status
        if unmeasured:
            out[piano].no_pitch.append(midi)
    for piano, method in (db.query(TuningRun.session_id, TuningRun.algorithm)
                          .filter(TuningRun.status == "done", TuningRun.algorithm.in_(METHODS))
                          .distinct().order_by(TuningRun.session_id, TuningRun.algorithm)):
        out[piano].curves.append(method)
    for piano, midi, string in (db.query(StringTuning.session_id, StringTuning.midi_note, StringTuning.string)
                                .order_by(StringTuning.session_id, StringTuning.midi_note, StringTuning.string)):
        out[piano].marks.append(MarkedString(midi_note=midi, string=string))
    return out
