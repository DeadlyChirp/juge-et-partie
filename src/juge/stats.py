"""The statistics of the harness, in numpy only. Tests compare them with scikit-learn and statsmodels."""
from __future__ import annotations

from collections.abc import Callable, Sequence
from math import comb, sqrt

import numpy as np
from numpy.typing import NDArray

# "invalid" (an output that cannot be parsed) is a class of its own: it never agrees with a person.
LABELS = ("A", "tie", "B", "invalid")
_CODE = {label: i for i, label in enumerate(LABELS)}
_PLAIN = 1.0 - np.eye(4)
# Ordinal distance: a tie lies halfway between A and B. An invalid verdict is as far as possible from everything.
_ORDINAL = np.array([[0, 0.5, 1, 1], [0.5, 0, 0.5, 1], [1, 0.5, 0, 1], [1, 1, 1, 0]])

Codes = NDArray[np.int64]


def encode(labels: Sequence[str]) -> Codes:
    unknown = set(labels) - set(LABELS)
    if unknown:
        raise ValueError(f"unknown label: {', '.join(sorted(unknown))}")
    return np.array([_CODE[x] for x in labels], dtype=np.int64)


def kappa_codes(a: Codes, b: Codes, weighted: bool = False) -> float:
    """Cohen's kappa: 1 - observed disagreement / disagreement expected by chance."""
    weights = _ORDINAL if weighted else _PLAIN
    observed = np.bincount(a * 4 + b, minlength=16).reshape(4, 4) / len(a)
    expected = np.outer(observed.sum(axis=1), observed.sum(axis=0))
    chance = float((weights * expected).sum())
    return 1.0 if chance == 0 else 1.0 - float((weights * observed).sum()) / chance


def kappa(a: Sequence[str], b: Sequence[str], weighted: bool = False) -> float:
    return kappa_codes(encode(a), encode(b), weighted)


def wilson(k: int, n: int, z: float = 1.959963984540054) -> tuple[float, float]:
    """95% interval of a proportion. Unlike the textbook interval, it stays honest near 0 and 1."""
    p = k / n
    centre = p + z * z / (2 * n)
    half = z * sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    scale = 1 + z * z / n
    return max(0.0, (centre - half) / scale), min(1.0, (centre + half) / scale)


def mcnemar_exact(b: int, c: int) -> float:
    """Two-sided exact test on the discordant pairs: is b against c more unequal than a fair coin allows?"""
    n = b + c
    tail = sum(comb(n, i) for i in range(min(b, c) + 1))
    return min(1.0, 2 * tail / 2**n)


def benjamini_hochberg(p_values: Sequence[float]) -> list[float]:
    """Adjusted p-values that control the share of false alarms when several probes are run together."""
    p = np.asarray(p_values, dtype=float)
    order = np.argsort(p)
    scaled = p[order] * len(p) / np.arange(1, len(p) + 1)
    adjusted = np.minimum(np.minimum.accumulate(scaled[::-1])[::-1], 1.0)
    out = np.empty_like(p)
    out[order] = adjusted
    return [float(x) for x in out]


def cluster_bootstrap(
    clusters: Sequence[int] | NDArray[np.int64],
    statistic: Callable[[Codes], float],
    seed: int = 20261222,
    draws: int = 2000,
) -> tuple[float, float]:
    """95% percentile interval. Whole clusters (questions) are redrawn, because pairs that share a question are not independent."""
    ids = np.asarray(clusters)
    members = [np.flatnonzero(ids == c) for c in np.unique(ids)]
    rng = np.random.default_rng(seed)
    values = [
        statistic(np.concatenate([members[j] for j in rng.integers(0, len(members), len(members))])) for _ in range(draws)
    ]
    lo, hi = np.percentile(values, [2.5, 97.5])
    return float(lo), float(hi)
