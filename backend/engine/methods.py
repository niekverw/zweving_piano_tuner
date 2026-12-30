"""The method registry: the one list of tuning methods, their family and where their results are cached.

Settings groups per method live in `settings.METHOD_GROUPS` (the single source of truth for what decides a method's
output); this module derives everything else from it, so the API, the worker, calibrate and the evaluation scripts never
keep their own lists of algorithm names.  A new method = one entry in METHOD_GROUPS and one in FAMILY."""
from __future__ import annotations

from .settings import METHOD_GROUPS

METHODS: tuple[str, ...] = tuple(METHOD_GROUPS)

FAMILY = {"entropy": "entropy", "entropy_ept": "entropy", "cri": "cri",
          "railsback_pfd": "railsback", "railsback_nmf": "railsback", "railsback_best": "railsback", "modelled_b": "modelled_b"}
assert set(FAMILY) == set(METHODS), "every method needs a family"

ENTROPY_METHODS = tuple(m for m in METHODS if FAMILY[m] == "entropy")


def is_stochastic(method: str) -> bool:
    """Entropy methods take a seed, so their cached results are per seed."""
    return FAMILY[method] == "entropy"


def result_file(name: str, method: str, seed: int | None = None) -> str:
    """File name of a cached tuning result for a data set (evaluation cache)."""
    return f"tuning_{name}_{method}_seed{seed}.json" if is_stochastic(method) else f"tuning_{name}_{method}.json"
