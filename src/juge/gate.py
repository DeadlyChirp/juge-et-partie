"""The gate: may this new judge version replace the one in production?"""
from __future__ import annotations

from collections.abc import Sequence
from dataclasses import asdict, dataclass
from typing import Any, Literal

import numpy as np

from juge import stats

Status = Literal["worse", "not worse", "not enough data"]


@dataclass(frozen=True)
class Policy:
    alpha: float  # risk of calling an equal judge worse
    max_loss: float  # agreement points that we accept to lose, 0.05 = 5 points
    min_kappa_low: float  # floor for the lower bound of kappa against people
    max_changed: float  # ceiling for the share of pairs whose winner depends on the order

    def __post_init__(self) -> None:
        limits = {"alpha": (1e-9, 0.5), "max_loss": (0, 1), "min_kappa_low": (-1, 1), "max_changed": (0, 1)}
        for name, (low, high) in limits.items():
            if not low <= getattr(self, name) <= high:
                raise ValueError(f"{name} must be between {low} and {high}, got {getattr(self, name)}")


@dataclass(frozen=True)
class Decision:
    status: Status
    exit_code: int
    reasons: tuple[str, ...]
    table: dict[str, int]
    p_value: float
    difference: float
    difference_low: float
    difference_high: float
    kappa_new: float
    kappa_new_low: float
    changed: float
    n: int

    def as_dict(self) -> dict[str, Any]:
        return {**asdict(self), "reasons": list(self.reasons)}


def decide(
    truth: Sequence[str], old: Sequence[str], new: Sequence[str], changed: float, clusters: Sequence[int], policy: Policy
) -> Decision:
    """Both versions judged the same pairs, so they are compared pair by pair (McNemar), not as two averages."""
    t, o, w = stats.encode(truth), stats.encode(old), stats.encode(new)
    old_right, new_right = t == o, t == w
    table = {
        "both": int((old_right & new_right).sum()),
        "only_old": int((old_right & ~new_right).sum()),
        "only_new": int((~old_right & new_right).sum()),
        "neither": int((~old_right & ~new_right).sum()),
    }
    p_value = stats.mcnemar_exact(table["only_old"], table["only_new"])
    gain = new_right.astype(float) - old_right.astype(float)
    low, high = stats.cluster_bootstrap(clusters, lambda i: float(gain[i].mean()))
    kappa_low, _ = stats.cluster_bootstrap(clusters, lambda i: stats.kappa_codes(t[i], w[i]))

    status: Status
    reasons = []
    if p_value < policy.alpha and table["only_old"] > table["only_new"]:
        status = "worse"
        reasons.append(
            f"worse than the baseline: {table['only_old']} pairs lost, {table['only_new']} won (p = {p_value:.2g})"
        )
    elif low >= -policy.max_loss:
        status = "not worse"
    else:
        status = "not enough data"
        reasons.append(
            f"cannot rule out a loss of {-100 * low:.1f} points, more than the {100 * policy.max_loss:.0f} accepted"
        )
    if kappa_low < policy.min_kappa_low:
        reasons.append(f"kappa may be as low as {kappa_low:.2f}, under the floor of {policy.min_kappa_low:.2f}")
    if changed > policy.max_changed:
        reasons.append(
            f"the winner depends on the order in {100 * changed:.1f}% of pairs, over the ceiling of {100 * policy.max_changed:.0f}%"
        )
    return Decision(
        status=status,
        exit_code=1 if reasons else 0,
        reasons=tuple(reasons),
        table=table,
        p_value=p_value,
        difference=float(gain.mean()),
        difference_low=low,
        difference_high=high,
        kappa_new=stats.kappa_codes(t, w),
        kappa_new_low=kappa_low,
        changed=changed,
        n=len(t),
    )
