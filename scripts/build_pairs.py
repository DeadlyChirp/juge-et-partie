"""Writes data/pairs.jsonl: the 300 pairs of the study, drawn from the MT-Bench human judgments (first turn).

usage: uv run --extra data python scripts/build_pairs.py [--download]
"""
from __future__ import annotations

import argparse
import json
import random
import urllib.request
from pathlib import Path
from typing import Any

from juge.data import Pair, save_pairs

ROOT = Path(__file__).parents[1]
RAW = ROOT / "data/raw/human.parquet"
SOURCE = (
    "https://huggingface.co/datasets/lmsys/mt_bench_human_judgments/resolve/"
    "refs%2Fconvert%2Fparquet/default/human/0000.parquet"
)
MAX_CHARS = 9000  # Question and both answers. Longer pairs do not fit the 4,096-token context of the local judges.
SEED = 20261222


def group(rows: list[dict[str, Any]]) -> list[Pair]:
    found: dict[tuple[int, str, str], dict[str, Any]] = {}
    for r in rows:
        if r["turn"] != 1:
            continue
        a, b = sorted((r["model_a"], r["model_b"]))
        entry = found.setdefault(
            (r["question_id"], a, b), {"question": r["conversation_a"][0]["content"], "votes": [], "text": {}}
        )
        entry["votes"].append("tie" if r["winner"] == "tie" else r[r["winner"]])
        entry["text"][r["model_a"]] = r["conversation_a"][1]["content"]
        entry["text"][r["model_b"]] = r["conversation_b"][1]["content"]
    return [
        Pair(qid, a, b, e["question"], e["text"][a], e["text"][b], tuple(e["votes"]))
        for (qid, a, b), e in sorted(found.items(), key=lambda item: item[0])
    ]


def sample(pairs: list[Pair], n: int) -> list[Pair]:
    """Seeded, one question after the other in turn, so that no question dominates."""
    by_question: dict[int, list[Pair]] = {}
    for p in pairs:
        by_question.setdefault(p.qid, []).append(p)
    rng = random.Random(SEED)
    for group_ in by_question.values():
        rng.shuffle(group_)
    out: list[Pair] = []
    while len(out) < n and any(by_question.values()):
        for qid in sorted(by_question):
            if by_question[qid] and len(out) < n:
                out.append(by_question[qid].pop())
    return out


def main() -> None:
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--download", action="store_true")
    if args.parse_args().download:
        RAW.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(SOURCE, RAW)
    import pyarrow.parquet as pq

    pairs = group(pq.read_table(RAW).to_pylist())
    short = [p for p in pairs if len(p.question) + len(p.text_a) + len(p.text_b) < MAX_CHARS]
    chosen = sample(short, 300)
    save_pairs(chosen, ROOT / "data/pairs.jsonl")
    facts = {
        "pairs_in_dataset": len(pairs),
        "too_long": len(pairs) - len(short),
        "max_chars": MAX_CHARS,
        "sampled": len(chosen),
        "questions": len({p.qid for p in chosen}),
        "votes": sum(len(p.votes) for p in chosen),
        "seed": SEED,
    }
    (ROOT / "data/pairs.meta.json").write_text(json.dumps(facts, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(facts)


if __name__ == "__main__":
    main()
