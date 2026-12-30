from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Float, Text, Boolean, DateTime, ForeignKey, JSON, UniqueConstraint, false
)
from sqlalchemy.orm import relationship
from .database import Base


class User(Base):
    __tablename__ = "pianotuner_users"

    id = Column(Integer, primary_key=True, autoincrement=True)
    username = Column(String(30), nullable=False, unique=True)     # lower case
    password_hash = Column(String(200), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class LoginSession(Base):
    """A browser that is signed in.  Only the hash of its token is kept."""
    __tablename__ = "pianotuner_logins"

    token_hash = Column(String(64), primary_key=True)
    user_id = Column(Integer, ForeignKey("pianotuner_users.id", ondelete="CASCADE"), nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False)


class PianoSession(Base):
    __tablename__ = "pianotuner_sessions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    # whose it is: only that user saves to it (app/access.py).  NULL: nobody can, until ./run.sh give-pianos
    user_id = Column(Integer, ForeignKey("pianotuner_users.id", ondelete="SET NULL"), nullable=True, index=True)
    name = Column(String(255), nullable=False)
    piano_make = Column(String(255), nullable=True)
    piano_model = Column(String(255), nullable=True)
    key_min = Column(Integer, nullable=False, default=21)
    key_max = Column(Integer, nullable=False, default=108)
    mic_notes = Column(Text, nullable=True)
    # The pitch the piano is tuned to, A4 in Hz.  The screen counts cents from it; everything stored stays against 440.
    a4_hz = Column(Integer, nullable=False, default=440, server_default="440")
    created_at = Column(DateTime, default=datetime.utcnow)
    # String borders as MIDI notes: the highest note with one string and the highest with two.  NULL: not confirmed.
    # key_min - 1 <= single <= double <= key_max when they are saved; a later change of the key range leaves them as
    # they are (see routers/sessions.py).
    single_string_max = Column(Integer, nullable=True)
    double_string_max = Column(Integer, nullable=True)
    # What the user chose on Tune: the curve it follows and the stretch preset (a profile name, even bass included).
    # NULL: never chosen.  Checked when written (schemas.SessionUpdate); a name that is gone since stays and is ignored.
    tune_to = Column(String(64), nullable=True)
    stretch = Column(String(64), nullable=True)
    # Only its user sees it; to anyone else it does not exist (app/access.py)
    private = Column(Boolean, nullable=False, default=False, server_default=false())

    recordings = relationship("Recording", back_populates="session", cascade="all, delete-orphan")
    tuning_runs = relationship("TuningRun", back_populates="session", cascade="all, delete-orphan")
    string_tunings = relationship("StringTuning", back_populates="session", cascade="all, delete-orphan")


class Recording(Base):
    __tablename__ = "pianotuner_recordings"

    id = Column(Integer, primary_key=True, autoincrement=True)
    session_id = Column(Integer, ForeignKey("pianotuner_sessions.id", ondelete="CASCADE"), nullable=False)
    midi_note = Column(Integer, nullable=False)
    wav_path = Column(String(512), nullable=True)    # the stored audio: a FLAC file (app/storage.py)
    snr_db = Column(Float, nullable=True)
    status = Column(String(32), nullable=False, default="pending")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    session = relationship("PianoSession", back_populates="recordings")
    analysis_result = relationship("AnalysisResult", back_populates="recording", uselist=False, cascade="all, delete-orphan")


class AnalysisResult(Base):
    __tablename__ = "pianotuner_analysis_results"
    __table_args__ = (
        UniqueConstraint("recording_id", name="uq_analysis_result_recording"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    recording_id = Column(Integer, ForeignKey("pianotuner_recordings.id", ondelete="CASCADE"), nullable=False)
    f0_hz = Column(Float, nullable=True)
    # sigma of f0 and whether f0 rests on an assumed B (engine PIT-09); NULL: unknown, or analysed before these existed
    f0_sigma_cents = Column(Float, nullable=True)
    f0_estimated = Column(Boolean, nullable=True)
    f0_et_hz = Column(Float, nullable=True)
    cents_deviation = Column(Float, nullable=True)
    B = Column(Float, nullable=True)
    B_joint = Column(Float, nullable=True)
    f0_hz_joint = Column(Float, nullable=True)
    partials_hz = Column(JSON, nullable=True)
    partials_amplitude = Column(JSON, nullable=True)
    partials_hz_joint = Column(JSON, nullable=True)
    partials_amplitude_joint = Column(JSON, nullable=True)
    snr_db = Column(Float, nullable=True)
    onset_s = Column(Float, nullable=True)
    duration_s = Column(Float, nullable=True)
    pyin_voiced_ratio = Column(Float, nullable=True)
    f0_confidence = Column(Float, nullable=True)
    fft_peak_hz = Column(Float, nullable=True)
    noise_floor_db = Column(Float, nullable=True)
    decay_tau_s = Column(Float, nullable=True)
    spectral_centroid_hz = Column(Float, nullable=True)
    stretch_factor = Column(Float, nullable=True)
    # gap between two strings of the note (engine Q-02); NULL: none noticed
    unison_split_cents = Column(Float, nullable=True)
    algorithm_f0 = Column(String(64), nullable=True, default="pyin")
    algorithm_B = Column(String(64), nullable=True, default="pfd")
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    # provenance (nullable: rows from before settings existed have none).  settings_hash is the MEASUREMENT-stage
    # hash (engine.settings.Settings.measurement_hash) of the settings the note was analysed with.
    settings_hash = Column(String(16), nullable=True)
    profile = Column(String(64), nullable=True)
    engine_version = Column(String(32), nullable=True)

    recording = relationship("Recording", back_populates="analysis_result")


class TuningRun(Base):
    __tablename__ = "pianotuner_tuning_runs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    session_id = Column(Integer, ForeignKey("pianotuner_sessions.id", ondelete="CASCADE"), nullable=False)
    algorithm = Column(String(64), nullable=False)
    deviations_json = Column(JSON, nullable=True)
    per_note_analysis_json = Column(JSON, nullable=True)
    status = Column(String(32), nullable=False, default="pending")
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    # provenance (nullable: rows from before settings existed have none).  settings_hash = Settings.hash() of
    # settings_json, the full resolved settings the run was made with.
    settings_hash = Column(String(16), nullable=True)
    profile = Column(String(64), nullable=True)
    engine_version = Column(String(32), nullable=True)
    settings_json = Column(JSON, nullable=True)

    session = relationship("PianoSession", back_populates="tuning_runs")


class StringTuning(Base):
    """One string marked as tuned.  It describes the string, not a recording: re-recording or clearing recordings
    keeps it."""
    __tablename__ = "pianotuner_string_tunings"
    __table_args__ = (
        UniqueConstraint("session_id", "midi_note", "string", name="uq_pianotuner_string_tunings_string"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    session_id = Column(Integer, ForeignKey("pianotuner_sessions.id", ondelete="CASCADE"), nullable=False)
    midi_note = Column(Integer, nullable=False)
    string = Column(String(8), nullable=False)        # schemas.StringName
    cents = Column(Float, nullable=True)              # last steady reading from the target; NULL: marked without one
    target_cents = Column(Float, nullable=True)       # target against equal temperament at that moment
    target_method = Column(String(64), nullable=True)
    target_profile = Column(String(64), nullable=True)
    one_estimate = Column(Boolean, nullable=True)     # the reading had no partials to confirm it
    tuned_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    session = relationship("PianoSession", back_populates="string_tunings")
