"""Profiles: named sets of overrides of the default settings (backend/profiles/NAME.json).

A profile file lists ONLY what differs from the defaults, and a reason for each override:

    {
      "description": "what this profile is for",
      "example": false,                                   (optional; true = an example, not a recommendation)
      "kind": "stretch",                                  (optional; a stretch preset: mild / normal (default) / wide)
      "variant_of": "mild",                               (optional; the same preset with the even bass switched on, MB-08)
      "overrides": {
        "railsback.w_smooth": {"value": 0.02, "reason": "why"},
        "measurement.onset_skip_ms": {"value": 120, "reason": "why"},
        "modelled_b.pair_anchors": {"preset": "wide", "reason": "why"}     (the value PRESETS of engine/zweving_curve.py has)
      }
    }

`default.json` is `{}`: no overrides, all defaults.  Unknown keys (top level, setting name, group) and values of the
wrong type are errors, never ignored.  Profile names are letters, digits, '-' and '_' only.
"""
from __future__ import annotations

import functools
import json
import os
import re
from dataclasses import dataclass
from pathlib import Path

from .settings import Settings, SettingsError, DEFAULT_SETTINGS
from .zweving_curve import PRESETS

DEFAULT_PROFILE = "default"
_NAME = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
KINDS = ("stretch",)           # optional "kind": a stretch preset (mild / normal / wide) the UI shows as a choice of its own
_TOP_KEYS = {"description", "example", "kind", "variant_of", "overrides"}


def profiles_dir() -> Path:
    """backend/profiles, or $PIANO_PROFILES_DIR (tests, other installs)."""
    return Path(os.environ.get("PIANO_PROFILES_DIR") or Path(__file__).resolve().parents[1] / "profiles")


@dataclass(frozen=True)
class Profile:
    name: str
    description: str
    example: bool
    kind: str | None
    overrides: tuple[tuple[str, object, str], ...]     # (key, value as coerced, reason)
    settings: Settings
    variant_of: str | None = None                      # the stretch preset this one is the even-bass version of

    def to_summary(self) -> dict:
        return {"name": self.name, "description": self.description, "example": self.example, "kind": self.kind,
                "variant_of": self.variant_of,
                "overrides": [{"key": k, "value": v, "reason": r} for k, v, r in self.overrides],
                "settings_hash": self.settings.hash(), "measurement_hash": self.settings.measurement_hash()}


def parse_profile(name: str, data: object) -> Profile:
    """Validate a decoded profile.  Raises SettingsError with the offending key in the message."""
    if not isinstance(data, dict):
        raise SettingsError(f"profile {name}: must be a JSON object")
    bad = sorted(set(data) - _TOP_KEYS)
    if bad:
        raise SettingsError(f"profile {name}: unknown key(s) {', '.join(bad)} (allowed: {', '.join(sorted(_TOP_KEYS))})")
    desc, example = data.get("description", ""), data.get("example", False)
    if not isinstance(desc, str) or not isinstance(example, bool):
        raise SettingsError(f"profile {name}: description must be a string and example true/false")
    kind = data.get("kind")
    if kind is not None and kind not in KINDS:
        raise SettingsError(f"profile {name}: kind must be one of {', '.join(KINDS)}")
    variant_of = data.get("variant_of")
    if variant_of is not None and (not isinstance(variant_of, str) or not _NAME.match(variant_of) or variant_of == name or kind is None):
        raise SettingsError(f"profile {name}: variant_of must name another profile, and needs a kind")
    raw = data.get("overrides", {})
    if not isinstance(raw, dict):
        raise SettingsError(f"profile {name}: overrides must be an object")
    flat, listed = {}, []
    for key, entry in raw.items():
        if not isinstance(entry, dict) or set(entry) not in ({"value", "reason"}, {"preset", "reason"}):
            raise SettingsError(f"profile {name}: override {key!r} must be {{\"value\" or \"preset\": ..., \"reason\": \"...\"}}")
        if not isinstance(entry["reason"], str) or not entry["reason"].strip():
            raise SettingsError(f"profile {name}: override {key!r} needs a non-empty reason")
        flat[key] = _preset_value(name, key, entry["preset"]) if "preset" in entry else entry["value"]
    settings = DEFAULT_SETTINGS.with_overrides(flat)          # raises SettingsError for unknown key / wrong type
    for key, entry in raw.items():
        g, _, f = key.partition(".")
        listed.append((key, getattr(getattr(settings, g), f), entry["reason"]))
    return Profile(name, desc, example, kind, tuple(listed), settings, variant_of)


def _preset_value(name: str, key: str, preset: object):
    group, _, setting = key.partition(".")
    if group != "modelled_b" or preset not in tuple(PRESETS) or not hasattr(PRESETS[preset], setting):
        raise SettingsError(f"profile {name}: override {key!r}: no such setting in a preset {preset!r} (presets of modelled_b: {', '.join(PRESETS)})")
    return getattr(PRESETS[preset], setting)


def load_profile(name: str = DEFAULT_PROFILE) -> Profile:
    if not _NAME.match(name or ""):
        raise SettingsError(f"invalid profile name {name!r} (letters, digits, - and _ only)")
    path = profiles_dir() / f"{name}.json"
    if not path.is_file():
        raise SettingsError(f"unknown profile {name!r} (available: {', '.join(list_profile_names()) or 'none'})")
    return _parse_text(name, path.read_text())


@functools.lru_cache(maxsize=64)        # by content: a changed file is another entry
def _parse_text(name: str, text: str) -> Profile:
    try:
        data = json.loads(text)
    except json.JSONDecodeError as e:
        raise SettingsError(f"profile {name}: not valid JSON ({e})") from e
    return parse_profile(name, data)


def list_profile_names() -> list[str]:
    d = profiles_dir()
    return sorted(p.stem for p in d.glob("*.json")) if d.is_dir() else []


def default_settings() -> Settings:
    """The settings of profiles/default.json (all defaults while that file is empty)."""
    return load_profile(DEFAULT_PROFILE).settings
