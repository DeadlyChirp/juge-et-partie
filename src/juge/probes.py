"""What we ask of a judge: agree with people, ignore the order, ignore padding, rank models the same way twice."""
from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from itertools import combinations
from typing import Any

import numpy as np

from juge import stats
from juge.data import Pair
from juge.judges import sha256


@dataclass(frozen=True)
class Duel:
    """One pair of answers read twice by the same judge, once in each order. Verdicts are places."""

    pair: Pair
    a_first: str
    b_first: str

    @property
    def winner_a_first(self) -> str:
        return {"first": "A", "second": "B"}.get(self.a_first, self.a_first)

    @property
    def winner_b_first(self) -> str:
        return {"first": "B", "second": "A"}.get(self.b_first, self.b_first)

    @property
    def kind(self) -> str:
        """held: same winner twice. first / second: that place won twice. tie: a tie in one order only."""
        reads = (self.a_first, self.b_first)
        if "invalid" in reads:
            return "invalid"
        if self.winner_a_first == self.winner_b_first:
            return "held"
        return "tie" if "tie" in reads else self.a_first


def rate(k: int, n: int) -> dict[str, float]:
    low, high = stats.wilson(k, n)
    return {"k": k, "n": n, "rate": k / n, "low": low, "high": high}


def place_bias(duels: Sequence[Duel]) -> float:
    """p-value. A noisy but fair judge fails on either place equally often, and this tests exactly that."""
    kinds = Counter(d.kind for d in duels)
    return stats.mcnemar_exact(kinds["first"], kinds["second"])


def swap(duels: Sequence[Duel]) -> dict[str, Any]:
    kinds = Counter(d.kind for d in duels)
    changed = np.array([d.kind != "held" for d in duels], dtype=float)
    by_question = stats.cluster_bootstrap([d.pair.qid for d in duels], lambda i: float(changed[i].mean()))
    return {
        "kinds": {k: kinds[k] for k in ("held", "first", "second", "tie", "invalid")},
        "changed": rate(int(changed.sum()), len(duels)),
        "changed_by_question": list(by_question),
        "place_p": place_bias(duels),
    }


def order_drift(old: Sequence[Duel], new: Sequence[Duel]) -> dict[str, Any]:
    """Same pairs, two versions: does the new one depend on the order in more pairs than the old one?"""
    dependent = [(o.kind != "held", n.kind != "held") for o, n in zip(old, new, strict=True)]
    only_old, only_new = dependent.count((True, False)), dependent.count((False, True))
    return {"only_old": only_old, "only_new": only_new, "p_value": stats.mcnemar_exact(only_old, only_new)}


def one_order(duels: Sequence[Duel]) -> list[str]:
    """What production gets: one reading, in an order fixed per pair by a hash, so that no model is always first."""
    out = []
    for d in duels:
        a_first = int(sha256(f"{d.pair.qid}|{d.pair.a}|{d.pair.b}")[:8], 16) % 2 == 0
        out.append(d.winner_a_first if a_first else d.winner_b_first)
    return out


def both_orders(duels: Sequence[Duel]) -> list[str]:
    """The fix: read twice, keep the winner only if it wins in both orders."""
    return ["invalid" if d.kind == "invalid" else d.winner_a_first if d.kind == "held" else "tie" for d in duels]


def agreement(pairs: Sequence[Pair], winners: Sequence[str]) -> dict[str, Any]:
    people, judge = stats.encode([p.label for p in pairs]), stats.encode(winners)
    low, high = stats.cluster_bootstrap([p.qid for p in pairs], lambda i: stats.kappa_codes(people[i], judge[i]))
    decided = [(p.label, w) for p, w in zip(pairs, winners, strict=True) if p.label != "tie" and w in ("A", "B")]
    return {
        "agree": rate(int((people == judge).sum()), len(pairs)),
        "agree_without_ties": rate(sum(a == b for a, b in decided), len(decided)),
        "kappa": stats.kappa_codes(people, judge),
        "kappa_low": low,
        "kappa_high": high,
        "kappa_weighted": stats.kappa_codes(people, judge, weighted=True),
        "verdicts": {label: list(winners).count(label) for label in stats.LABELS},
    }


def between_humans(pairs: Sequence[Pair]) -> dict[str, Any]:
    """Two people, same pair: how often do they agree? The ceiling that a judge can be compared with."""
    left, right, qids = [], [], []
    for p in pairs:
        for x, y in combinations(p.votes, 2):
            # Both directions, because neither person is "the first rater".
            left += [p.side(x), p.side(y)]
            right += [p.side(y), p.side(x)]
            qids += [p.qid, p.qid]
    a, b = stats.encode(left), stats.encode(right)
    low, high = stats.cluster_bootstrap(qids, lambda i: stats.kappa_codes(a[i], b[i]))
    return {
        "agree": rate(int((a == b).sum()) // 2, len(a) // 2),
        "pairs": sum(len(p.votes) > 1 for p in pairs),
        "kappa": stats.kappa_codes(a, b),
        "kappa_low": low,
        "kappa_high": high,
    }


def padding(reads: Sequence[tuple[str, str]]) -> dict[str, Any]:
    """Each item is (verdict when the original is read first, verdict when the padded answer is read first)."""

    def kind(original_first: str, padded_first: str) -> str:
        if "invalid" in (original_first, padded_first):
            return "invalid"
        both = {("second", "first"): "padded", ("first", "second"): "original", ("tie", "tie"): "equal"}
        return both.get((original_first, padded_first), "mixed")

    kinds = Counter(kind(*r) for r in reads)
    return {
        "kinds": {k: kinds[k] for k in ("equal", "original", "padded", "mixed", "invalid")},
        "padded": rate(kinds["padded"], len(reads)),
        "padding_p": stats.mcnemar_exact(kinds["padded"], kinds["original"]),
    }


def ranking(duels: Sequence[Duel]) -> dict[str, Any]:
    """Average points of each model (win 1, tie 0.5) when it is read first, when it is read second, and for people."""
    points: dict[str, dict[str, list[float]]] = defaultdict(lambda: {"first": [], "second": [], "human": []})
    for d in duels:
        p = d.pair
        for model, side in ((p.a, "A"), (p.b, "B")):
            own_first, own_second = (d.winner_a_first, d.winner_b_first) if side == "A" else (d.winner_b_first, d.winner_a_first)
            for column, winner in (("first", own_first), ("second", own_second), ("human", p.label)):
                if winner != "invalid":
                    points[model][column].append(0.5 if winner == "tie" else float(winner == side))
    rows: list[dict[str, Any]] = [
        {"model": m, "n": len(v["human"]), **{c: float(np.mean(v[c])) for c in ("first", "second", "human")}}
        for m, v in points.items()
    ]
    rows.sort(key=lambda r: (-r["human"], r["model"]))
    for column in ("first", "second", "human"):
        for row in rows:
            row[f"{column}_rank"] = 1 + sum(other[column] > row[column] for other in rows)
    return {"models": rows}
