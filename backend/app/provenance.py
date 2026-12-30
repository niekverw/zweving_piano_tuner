"""Which settings made a stored result, and is it out of date against today's settings?

out_of_date is True/False, or None when it cannot be known (an old row without provenance/settings JSON, or an unreadable default).
Analysis results store only the measurement hash, so they never parse settings JSON.
* analysis result: its settings_hash (measurement stage) differs from the current default's measurement hash.
* Zweving curve: also when it says nothing about some key of the piano (`lacks_keys`).
* tuning run: the measurement hash or the hash of ITS METHOD's settings differs from today's settings of the run's OWN profile
  (default, mild, wide, ...; a profile that no longer exists makes it out of date).
  (A change to, say, the CRI settings does not make a Railsback run out of date.)
"""
import functools
import json

from engine.profiles import default_settings, load_profile, list_profile_names, DEFAULT_PROFILE, Profile
from engine.settings import Settings, SettingsError, engine_version, lacks_method_group
from engine.tuning_report import NOTES_KEY


def resolve_profile(name: str) -> Profile:
    """Profile by name; raises SettingsError (unknown name, invalid file)."""
    return load_profile(name)


def provenance_for_analysis() -> dict:
    """Columns stored with an analysis result: the default profile is always what the app analyses with."""
    p = load_profile("default")
    return {"settings_hash": p.settings.measurement_hash(), "profile": p.name, "engine_version": engine_version()}


def provenance_for_run(profile: Profile) -> dict:
    return {"settings_hash": profile.settings.hash(), "profile": profile.name, "engine_version": engine_version(),
            "settings_json": profile.settings.to_dict()}


def current_measurement_hash() -> str | None:
    """Of the settings that notes are analysed with today; None when they cannot be read."""
    try:
        return default_settings().measurement_hash()
    except SettingsError:
        return None


def analysis_out_of_date(row, now: str | None) -> bool | None:
    """`now`: current_measurement_hash(), asked for once for all rows."""
    stored = getattr(row, "settings_hash", None)
    return stored != now if stored and now else None


@functools.lru_cache(maxsize=64)        # many runs were made with the same few settings
def _stored_settings(text: str) -> Settings:
    return Settings.from_dict(json.loads(text))


def run_status(run) -> tuple[bool | None, str | None]:
    """(out_of_date, reason) of a tuning run against today's settings of ITS OWN profile (default, mild, wide, ...).

    None only for a row without settings JSON, or when the profile cannot be read for a reason other than being gone.  A field
    MISSING from the stored JSON takes today's default (Settings.from_dict): by convention the default of a new field
    reproduces the old behaviour, so a run made before the field existed is not out of date because of it.  A stored key that
    is unknown today (a removed or misspelt field, group or value of the wrong type) means the run was made with settings that
    no longer exist: True.  A profile that no longer exists: True."""
    if not getattr(run, "settings_json", None):
        return None, None
    name = getattr(run, "profile", None) or DEFAULT_PROFILE
    try:
        now = load_profile(name).settings
    except SettingsError as e:
        if name not in list_profile_names():
            return True, f"the profile '{name}' no longer exists"
        return True, f"the profile '{name}' cannot be read now ({e})"
    try:
        then = _stored_settings(json.dumps(run.settings_json))
    except SettingsError:
        return True, "the run used a setting that no longer exists"
    if lacks_method_group(run.settings_json, run.algorithm):
        return True, "this method was rewritten since"
    if now.measurement_hash() != then.measurement_hash():
        return True, f"the measurement settings of profile '{name}' have changed"
    if now.method_hash(run.algorithm) != then.method_hash(run.algorithm):
        return True, f"the settings of this method in profile '{name}' have changed"
    return False, None


def lacks_keys(run, piano) -> bool:
    """True when a finished Zweving curve says nothing about some key of the piano: it was made before the keys without a
    recording had a value (MB-13), or the piano was given more keys since."""
    if run.algorithm != "modelled_b" or run.status != "done":
        return False
    notes = (run.per_note_analysis_json or {}).get(NOTES_KEY, {})
    return any(str(m) not in notes for m in range(piano.key_min, piano.key_max + 1))


def stamp_run(run, piano) -> None:
    """Set the response-only fields `out_of_date` and `out_of_date_reason` on a tuning run of `piano`."""
    run.out_of_date, run.out_of_date_reason = run_status(run)
    if not run.out_of_date and lacks_keys(run, piano):
        run.out_of_date, run.out_of_date_reason = True, "some keys of the piano are not in it"
