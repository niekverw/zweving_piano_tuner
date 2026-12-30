from datetime import datetime
from typing import Annotated, Optional, List, Dict, Any, Literal, get_args
from pydantic import BaseModel, Field, computed_field, field_validator, model_validator

KEY_LOW, KEY_HIGH = 21, 108
# the pitches a piano can be tuned to (A4, Hz).  Notes are measured against A4 = 440, and doubted more than 140 cents below it (quality.min_cents)
A4_LOW, A4_HIGH = 425, 445
from engine.method_catalogue import CATALOGUE
from engine.methods import METHODS as ALGORITHMS
from engine.profiles import list_profile_names, load_profile
from engine.settings import SettingsError
from engine.tuning_report import NOTES_KEY, REASON_CODES, stored_reasons


def check_key_range(key_min: int, key_max: int) -> None:
    if not (KEY_LOW <= key_min < key_max <= KEY_HIGH):
        raise ValueError(f"key range must satisfy {KEY_LOW} <= key_min < key_max <= {KEY_HIGH}")


def check_a4(v: Optional[int]) -> int:
    if v is None:
        raise ValueError("must not be null")
    if not (A4_LOW <= v <= A4_HIGH):
        raise ValueError(f"must be between {A4_LOW} and {A4_HIGH}")
    return v


def check_string_borders(single: Optional[int], double: Optional[int], key_min: int, key_max: int) -> None:
    """key_min - 1 <= single_string_max <= double_string_max <= key_max, skipping a border that is null."""
    chain = [v for v in (key_min - 1, single, double, key_max) if v is not None]
    if chain != sorted(chain):
        raise ValueError("string borders must satisfy key_min - 1 <= single_string_max <= double_string_max <= key_max "
                         f"(key_min {key_min}, key_max {key_max}, got {single} and {double})")


# The one place that names the strings (the frontend's guide/strings.ts has the same three).  A one-string note
# uses "centre", a pair "left" and "right".
StringName = Literal["left", "centre", "right"]
FiniteFloat = Annotated[float, Field(allow_inf_nan=False)]


ShortText = Annotated[Optional[str], Field(max_length=255)]
LongText = Annotated[Optional[str], Field(max_length=2000)]


def _clean_name(v):
    if v is None:
        raise ValueError("must not be null")
    v = v.strip()
    if not v:
        raise ValueError("must not be blank")
    if len(v) > 255:
        raise ValueError("must be at most 255 characters")
    return v



class Input(BaseModel):
    """What a request sends.  A NUL or half of a surrogate pair cannot be stored: 422 here, not 500 at the database."""

    @field_validator("*")
    @classmethod
    def _storable(cls, v):
        if isinstance(v, str) and ("\0" in v or any("\ud800" <= c <= "\udfff" for c in v)):
            raise ValueError("contains a character that cannot be stored")
        return v


# What Tune can follow: equal temperament, the generic stretch curve, or a method that is to tune by.
TUNE_TARGETS = ("equal_temperament", *(m.id for m in CATALOGUE if m.reference or (m.offered and not m.research)))


def _stretch_presets() -> List[str]:
    """The profiles a person chooses as their stretch, even-bass versions included."""
    names = []
    for name in list_profile_names():
        try:
            profile = load_profile(name)
        except SettingsError:
            continue        # GET /api/profiles says what is wrong with it
        if profile.kind == "stretch" and not profile.example:
            names.append(name)
    return names


class SessionCreate(Input):
    name: str
    piano_make: ShortText = None
    piano_model: ShortText = None
    key_min: int = 21
    key_max: int = 108
    mic_notes: LongText = None
    a4_hz: int = 440
    # as in SessionUpdate; null: not confirmed
    single_string_max: Optional[int] = None
    double_string_max: Optional[int] = None
    private: bool = False       # only its user sees it

    @field_validator("name")
    @classmethod
    def _name(cls, v):
        return _clean_name(v)

    @field_validator("a4_hz")
    @classmethod
    def _a4(cls, v):
        return check_a4(v)

    @model_validator(mode="after")
    def _keys(self):
        check_key_range(self.key_min, self.key_max)
        check_string_borders(self.single_string_max, self.double_string_max, self.key_min, self.key_max)
        return self


class SessionUpdate(Input):
    name: Optional[str] = None
    piano_make: ShortText = None
    piano_model: ShortText = None
    key_min: Optional[int] = None
    key_max: Optional[int] = None
    mic_notes: LongText = None
    a4_hz: Optional[int] = None
    # highest MIDI note with one string / with two; null: not confirmed (see check_string_borders)
    single_string_max: Optional[int] = None
    double_string_max: Optional[int] = None
    # the choice on Tune (models.PianoSession); null: never chosen
    tune_to: Optional[str] = None
    stretch: Optional[str] = None
    private: Optional[bool] = None

    @field_validator("tune_to")
    @classmethod
    def _tune_to(cls, v):
        if v is not None and v not in TUNE_TARGETS:
            raise ValueError(f"must be one of: {', '.join(TUNE_TARGETS)}")
        return v

    @field_validator("stretch")
    @classmethod
    def _stretch(cls, v):
        if v is not None and v not in (presets := _stretch_presets()):
            raise ValueError(f"must be one of: {', '.join(presets)}")
        return v

    @field_validator("name")
    @classmethod
    def _name(cls, v):
        return _clean_name(v)

    @field_validator("a4_hz")
    @classmethod
    def _a4(cls, v):
        return check_a4(v)

    @field_validator("private")
    @classmethod
    def _private(cls, v):
        if v is None:
            raise ValueError("must not be null")
        return v

    @field_validator("key_min", "key_max")
    @classmethod
    def _key(cls, v):
        if v is None:
            raise ValueError("must not be null")
        if not (KEY_LOW <= v <= KEY_HIGH):
            raise ValueError(f"must be between {KEY_LOW} and {KEY_HIGH}")
        return v


class SessionResponse(BaseModel):
    id: int
    name: str
    piano_make: Optional[str]
    piano_model: Optional[str]
    key_min: int
    key_max: int
    mic_notes: Optional[str]
    a4_hz: int
    single_string_max: Optional[int] = None
    double_string_max: Optional[int] = None
    tune_to: Optional[str] = None       # as stored: may name a method that is gone, which the client ignores
    stretch: Optional[str] = None
    created_at: datetime
    recorded_count: Optional[int] = None
    suspect_count: Optional[int] = None
    last_activity_at: Optional[datetime] = None
    mine: bool = False          # true: you are signed in as its user and can save to it
    username: Optional[str] = None      # whose it is; null: nobody's yet
    private: bool       # true: only its user sees it

    model_config = {"from_attributes": True}


class MarkedString(BaseModel):
    midi_note: int
    string: StringName


class PianoOverview(BaseModel):
    """What the list of pianos says about one beyond its counts.  Facts only: the frontend words them.  Read by
    everyone who sees the piano, like the routes these come from."""
    statuses: Dict[int, str] = {}       # midi -> status of the note's take, as GET .../analysis/status
    no_pitch: List[int] = []            # notes that were analyzed and gave no pitch
    curves: List[str] = []              # methods with a finished curve
    marks: List[MarkedString] = []      # strings marked as tuned


class SessionListItem(SessionResponse):
    overview: PianoOverview


class RecordingResponse(BaseModel):
    id: int
    session_id: int
    midi_note: int
    snr_db: Optional[float]
    status: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class AnalysisResultResponse(BaseModel):
    id: int
    recording_id: int
    f0_hz: Optional[float]
    f0_et_hz: Optional[float]
    cents_deviation: Optional[float]
    f0_margin_cents: Optional[float] = None    # +- of f0 and cents_deviation (2 sigma); None: unknown, never 0
    f0_estimated: Optional[bool] = None        # f0 rests on an assumed B, whether or not B itself was measured
    B: Optional[float]
    B_joint: Optional[float]
    f0_hz_joint: Optional[float]
    partials_hz: Optional[List[float]]
    partials_amplitude: Optional[List[float]]
    snr_db: Optional[float]
    onset_s: Optional[float]
    duration_s: Optional[float]
    pyin_voiced_ratio: Optional[float]
    f0_confidence: Optional[float]
    fft_peak_hz: Optional[float]
    noise_floor_db: Optional[float]
    decay_tau_s: Optional[float]
    spectral_centroid_hz: Optional[float]
    stretch_factor: Optional[float]
    unison_split_cents: Optional[float] = None    # gap between two strings of the note; None: none noticed
    algorithm_f0: Optional[str]
    algorithm_B: Optional[str]
    error_message: Optional[str]
    created_at: datetime
    # provenance; None on rows from before settings existed.  settings_hash = hash of the MEASUREMENT settings used.
    settings_hash: Optional[str] = None
    profile: Optional[str] = None
    engine_version: Optional[str] = None
    out_of_date: Optional[bool] = None      # True: the current default profile would measure differently; None: unknown

    model_config = {"from_attributes": True}


class FullAnalysisResult(AnalysisResultResponse):
    """With what the app does not show: for the download."""
    partials_hz_joint: Optional[List[float]]
    partials_amplitude_joint: Optional[List[float]]


class Credentials(Input):
    username: str = Field(max_length=64)
    password: str = Field(max_length=1000)    # the real bounds are checked where the message can say them


class PasswordChange(Input):
    current_password: str = Field(max_length=1000)
    new_password: str = Field(max_length=1000)


class MeResponse(BaseModel):
    username: Optional[str]     # null: not signed in


class StringTuningUpdate(Input):
    """Body of PUT: replaces the whole mark.  `cents` must be sent: null says "marked without a reading"."""
    cents: Optional[FiniteFloat]
    target_cents: Optional[FiniteFloat] = None
    target_method: Optional[str] = Field(None, max_length=64)
    target_profile: Optional[str] = Field(None, max_length=64)
    one_estimate: Optional[bool] = None


class StringTuningResponse(BaseModel):
    session_id: int
    midi_note: int
    string: StringName
    cents: Optional[float]
    target_cents: Optional[float]
    target_method: Optional[str]
    target_profile: Optional[str]
    one_estimate: Optional[bool]
    tuned_at: datetime                  # UTC without a zone suffix, like the other timestamps

    model_config = {"from_attributes": True}


class DetailResponse(BaseModel):
    detail: str


class HealthResponse(BaseModel):
    status: str


class ProfileOverride(BaseModel):
    key: str
    value: Any
    reason: str


class ProfileSummary(BaseModel):
    name: str
    description: str
    example: bool
    kind: Optional[str] = None               # "stretch" for the stretch presets (mild / normal / wide)
    variant_of: Optional[str] = None         # the stretch preset this one is the even-bass version of
    overrides: List[ProfileOverride]
    settings_hash: str
    measurement_hash: str


class ProfileDetail(ProfileSummary):
    settings: Dict[str, Dict[str, Any]]      # group -> setting -> value (the fully resolved settings)


class ProfilesResponse(BaseModel):
    default_profile: str
    default_settings_hash: str
    default_measurement_hash: str
    engine_version: str
    profiles: List[ProfileSummary]
    invalid: Dict[str, str]                  # profile name -> why it could not be loaded


class TryResponse(BaseModel):
    """A take that was measured and not kept.  `result` is as a stored analysis, with id and recording_id 0."""
    midi_note: int
    status: Literal["done", "suspect"]
    snr_db: Optional[float]
    result: AnalysisResultResponse


class TuningRunCreate(Input):
    algorithm: str = "entropy"
    profile: str = Field("default", max_length=64)   # name of a file in backend/profiles (GET /api/profiles)
    force: bool = False                     # true: always start a new run; false: return the latest run of this method and
                                            # profile when it is done, matches today's settings and the recordings are unchanged

    @field_validator("algorithm")
    @classmethod
    def _algorithm(cls, v):
        if v not in ALGORITHMS:
            raise ValueError(f"algorithm must be one of: {', '.join(ALGORITHMS)}")
        return v


NoteStatus = Literal["used", "excluded", "filled", "extrapolated", "model_only", "not_measured"]
ReasonCode = Literal[REASON_CODES]


def _number(v) -> Optional[float]:
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def _by_midi(stored) -> Dict[str, dict]:
    """The entries of a stored {midi: {...}} object that are what they say; anything else is skipped."""
    if not isinstance(stored, dict):
        return {}
    return {k: v for k, v in stored.items() if k.isdigit() and isinstance(v, dict)}


class NoteReason(BaseModel):
    code: ReasonCode
    text: str                                # one sentence part in plain words, ready to show


class NoteAccount(BaseModel):
    """What one note did in a run (engine/tuning_report.py describes the statuses)."""
    status: NoteStatus
    has_deviation: bool                      # the curve has a value for this key
    reasons: List[NoteReason]                # why it was left out, or what else to know; empty: nothing to say
    doubtful: Optional[str]                  # the quality reasons; null: the recording was not flagged
    low_confidence: bool
    at_limit: bool
    B: Optional[float]                       # these four: the Zweving curve's comparison of the note with its model
    model_B: Optional[float]
    b_resid_ln: Optional[float]
    b_anomaly: Optional[bool]

    @classmethod
    def from_stored(cls, d: dict) -> "NoteAccount":
        doubtful = d.get("doubtful") or None
        anomaly = d.get("b_anomaly")
        return cls(status=d["status"], has_deviation=d.get("has_deviation") is True, doubtful=doubtful,
                   reasons=[NoteReason(code=c, text=t) for c, t in stored_reasons(d)],
                   low_confidence=d.get("low_confidence") is True, at_limit=d.get("at_limit") is True,
                   B=_number(d.get("B")), model_B=_number(d.get("model_B")), b_resid_ln=_number(d.get("b_resid_ln")),
                   b_anomaly=anomaly if isinstance(anomaly, bool) else None)


class CriNoteResult(BaseModel):
    """CRI's own measurement of one note (MAT).  Why it failed is in the note's `reasons`."""
    f0_mat: Optional[float]                  # null: MAT failed
    B_mat: Optional[float]                   # measured by MAT; null when it failed
    B_stored: Optional[float]                # the B of the stored analysis, used instead when MAT failed
    partials: Optional[int]                  # partials MAT found; null: MAT failed, or an old row without the count

    @classmethod
    def from_stored(cls, d: dict) -> "CriNoteResult":
        f0, B = _number(d.get("f0_mat")), _number(d.get("B_mat"))
        measured = f0 is not None
        return cls(f0_mat=f0, B_mat=B if measured else None, B_stored=None if measured else B,
                   partials=d.get("partials") if measured else None)


class TuningRunResponse(BaseModel):
    id: int
    session_id: int
    algorithm: str
    deviations_json: Optional[Dict[str, float]]        # midi (string) -> cents versus 12-ET; a key without a value is absent
    # Read from the row, not sent: CRI's MAT results and, under "_notes", every method's per-note account
    # (engine/tuning_report.py).  `notes` and FullTuningRun.cri_results are its typed form.
    per_note_analysis_json: Optional[Dict[str, Any]] = Field(None, exclude=True)
    status: str
    error_message: Optional[str]
    created_at: datetime
    settings_hash: Optional[str] = None     # hash of all settings the run was made with
    profile: Optional[str] = None
    engine_version: Optional[str] = None
    out_of_date: Optional[bool] = None      # True: measurement or this method's settings differ from today's settings of the run's own profile
    out_of_date_reason: Optional[str] = None  # why, in words, when out_of_date is true

    model_config = {"from_attributes": True}

    @computed_field
    @property
    def notes(self) -> Dict[str, NoteAccount]:
        """midi (string) -> account; empty for a run without one (not finished, or from before it was stored)."""
        stored = _by_midi((self.per_note_analysis_json or {}).get(NOTES_KEY))
        return {k: NoteAccount.from_stored(v) for k, v in stored.items() if v.get("status") in get_args(NoteStatus)}


class FullTuningRun(TuningRunResponse):
    """With what the app does not show: for the download and for one run asked for by its id."""
    settings_json: Optional[Dict[str, Dict[str, Any]]] = None     # group -> setting -> value

    @computed_field
    @property
    def cri_results(self) -> Dict[str, CriNoteResult]:
        """midi (string) -> CRI's measurement; empty for every other method."""
        return {k: CriNoteResult.from_stored(v) for k, v in _by_midi(self.per_note_analysis_json).items()
                if "f0_mat" in v and "B_mat" in v}


class MethodAbout(BaseModel):
    aim: str
    how: Optional[str] = None                # how it works, in more detail
    good_when: str
    weakness: Optional[str] = None
    source: str
    origin: str                              # "ours" | "published" | "reference"
    by: Optional[str] = None                 # author and year of a published method
    group: Optional[str] = None              # variants of one idea share a group (and its text)
    group_name: Optional[str] = None
    variant: Optional[str] = None            # one line on how this variant differs from its group


class MethodEntry(BaseModel):
    id: str
    family: str                              # entropy | railsback | modelled_b | cri | reference
    order: int                               # display order
    name: str
    explanation: str
    tag: Optional[str] = None
    recommended: bool
    default_visible: bool
    research: bool                           # here to compare, not to tune by
    tune_target: bool                        # the opposite of research
    offered: bool
    hidden_reason: Optional[str] = None
    hidden_label: Optional[str] = None
    reference: bool
    about: MethodAbout


class MethodsResponse(BaseModel):
    methods: List[MethodEntry]
