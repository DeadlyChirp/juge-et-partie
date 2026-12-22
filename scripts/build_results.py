"""Recomputes every number of the page and of the README from the recorded verdicts.

usage: uv run python scripts/build_results.py

Writes results/report.json (all measures), results/gates.json (real runs of the command, with their exit codes),
results/reveal.json (the first duel and the ten of "À vous de juger") and web/public/duels.json (all duels, loaded later).
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tomllib
from pathlib import Path
from typing import Any

from juge.data import Pair
from juge.judges import parse_reason
from juge.padding import SENTENCES
from juge.study import Study, load_study

ROOT = Path(__file__).parents[1]
REVEAL_VERSION = "granite-v2"
FIRST_DUEL = (101, "gpt-3.5-turbo", "llama-13b")
GATE_RUNS = (("granite-v1", "granite-v2"), ("qwen-v1", "qwen-v3"))


def rounded(data: Any) -> Any:
    """Six significant digits, so that the files are identical on every machine (CI compares them)."""
    if isinstance(data, float):
        return float(f"{data:.6g}")
    if isinstance(data, dict):
        return {k: rounded(v) for k, v in data.items()}
    if isinstance(data, list):
        return [rounded(v) for v in data]
    return data


def write(path: Path, data: Any, indent: int | None = 1) -> None:
    separators = (",", ":") if indent is None else None
    text = json.dumps(rounded(data), ensure_ascii=False, indent=indent, separators=separators)
    path.write_text(text + "\n", encoding="utf-8", newline="\n")
    print(f"{path.relative_to(ROOT)}: {len(text) // 1024} KB")


def web_duels(study: Study, names: list[str]) -> list[dict[str, Any]]:
    """Every pair with its texts, its human votes and the verdict of each version in each order."""
    out: list[dict[str, Any]] = [
        {
            "qid": p.qid,
            "question": p.question,
            "a": {"model": p.a, "text": p.text_a},
            "b": {"model": p.b, "text": p.text_b},
            "votes": [[p.side(v) for v in p.votes].count(side) for side in ("A", "tie", "B")],
            "label": p.label,
            "reads": {},
        }
        for p in study.pairs
    ]
    for name in names:
        judge = study.version(name).judge
        for p, duel, row in zip(study.pairs, study.duels(judge), out, strict=True):
            row["reads"][name] = {"aFirst": duel.a_first, "bFirst": duel.b_first, "kind": duel.kind}
            if judge.gives_reason:
                raw = (
                    study.cache.raw(judge, p.question, p.text_a, p.text_b),
                    study.cache.raw(judge, p.question, p.text_b, p.text_a),
                )
                row["reads"][name]["reasons"] = [parse_reason(r) for r in raw]
    return out


def ten_duels(pairs: list[Pair]) -> list[int]:
    """The ten shortest pairs on ten different questions that at least two people judged, without the first duel's question."""
    order = sorted(range(len(pairs)), key=lambda i: len(pairs[i].question) + len(pairs[i].text_a) + len(pairs[i].text_b))
    seen = {FIRST_DUEL[0]}
    chosen: list[int] = []
    for i in order:
        if pairs[i].qid not in seen and len(pairs[i].votes) >= 2 and len(chosen) < 10:
            seen.add(pairs[i].qid)
            chosen.append(i)
    return chosen


def run_gate(config: Path, old: str, new: str) -> dict[str, Any]:
    args = ["gate", "--baseline", old, "--candidate", new]
    done = subprocess.run(
        [sys.executable, "-m", "juge.cli", "--config", str(config), *args], capture_output=True, text=True, encoding="utf-8"
    )
    if done.returncode == 2:
        raise SystemExit(done.stderr)
    return {"baseline": old, "candidate": new, "command": f"juge {' '.join(args)}", "exit_code": done.returncode, "output": done.stdout}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", type=Path, default=ROOT / "juge.toml")
    config: Path = parser.parse_args().config
    study = load_study(config)
    settings = tomllib.loads(config.read_text(encoding="utf-8"))
    report = study.report()
    sample = json.loads((ROOT / "data/pairs.meta.json").read_text(encoding="utf-8"))
    report = {"sample": sample | {"verdicts_recorded": settings["paths"]["recorded"]}, "policy": settings["gate"], **report}
    # The shortest answer of the sample, so that the added sentences are easy to see.
    shortest = min((t for p in study.pairs for t in (p.text_a, p.text_b) if t.count(" ") > 3), key=len)
    report["padding_example"] = {"answer": shortest, "added": " ".join(SENTENCES)}
    write(ROOT / "results/report.json", report)
    write(ROOT / "results/gates.json", [run_gate(config, old, new) for old, new in GATE_RUNS if new in report["versions"]])

    names = [n for n, v in report["versions"].items() if v["reads"] == 1]
    duels = web_duels(study, names)
    first = next(i for i, p in enumerate(study.pairs) if (p.qid, p.a, p.b) == FIRST_DUEL)
    write(
        ROOT / "results/reveal.json",
        {"version": REVEAL_VERSION, "first": first, "firstDuel": duels[first], "ten": ten_duels(study.pairs)},
    )
    (ROOT / "web/public").mkdir(parents=True, exist_ok=True)
    write(ROOT / "web/public/duels.json", duels, indent=None)


if __name__ == "__main__":
    main()
