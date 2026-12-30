from fastapi import APIRouter, HTTPException

from ..schemas import ProfileDetail, ProfilesResponse

from engine.profiles import list_profile_names, load_profile, DEFAULT_PROFILE
from engine.settings import SettingsError, engine_version

router = APIRouter()


@router.get("", response_model=ProfilesResponse)
def list_profiles():
    """Available profiles (backend/profiles/*.json) with their overrides and reasons, plus the hashes of the current
    default: a stored result whose settings_hash differs from `default_measurement_hash` (analysis) is out of date."""
    out, errors = [], {}
    for name in list_profile_names():
        try:
            out.append(load_profile(name).to_summary())
        except SettingsError as e:          # one broken file must not hide the others
            errors[name] = str(e)
    default = load_profile(DEFAULT_PROFILE).settings
    return {"default_profile": DEFAULT_PROFILE, "default_settings_hash": default.hash(),
            "default_measurement_hash": default.measurement_hash(), "engine_version": engine_version(),
            "profiles": out, "invalid": errors}


@router.get("/{name}", response_model=ProfileDetail)
def get_profile(name: str):
    """One profile with its fully resolved settings."""
    try:
        p = load_profile(name)
    except SettingsError as e:
        raise HTTPException(status_code=404, detail=str(e))
    return {**p.to_summary(), "settings": p.settings.to_dict()}
