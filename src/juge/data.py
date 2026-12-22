"""Pairs of answers judged by people: MT-Bench human judgments, first turn (CC-BY-4.0, see DATA.md)."""
from __future__ import annotations

import json
from collections import Counter
from collections.abc import Iterable
from dataclasses import asdict, dataclass
from pathlib import Path


@dataclass(frozen=True)
class Pair:
    qid: int
    a: str  # name of the model that wrote text_a
    b: str
    question: str
    text_a: str
    text_b: str
    votes: tuple[str, ...]  # one per person: the name of the preferred model, or "tie"

    @property
    def label(self) -> str:
        """What people think: the answer preferred by a strict majority of the votes, otherwise a tie."""
        winner, count = Counter(self.votes).most_common(1)[0]
        if count * 2 <= len(self.votes):
            return "tie"
        return self.side(winner)

    def side(self, vote: str) -> str:
        return {self.a: "A", self.b: "B"}.get(vote, "tie")


def load_pairs(path: Path) -> list[Pair]:
    with path.open(encoding="utf-8") as f:
        return [Pair(**{**row, "votes": tuple(row["votes"])}) for row in map(json.loads, f)]


def save_pairs(pairs: Iterable[Pair], path: Path) -> None:
    with path.open("w", encoding="utf-8", newline="\n") as f:
        f.writelines(json.dumps(asdict(p), ensure_ascii=False) + "\n" for p in pairs)
