"""juge run | report | gate. Exit codes: 0 accepted, 1 refused, 2 cannot decide (configuration or missing verdicts)."""
from __future__ import annotations

import argparse
import json
import os
import sys
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from juge.cache import StalePrompt
from juge.gate import Decision
from juge.judges import Backend, MissingVerdict, Ollama, OpenAICompatible
from juge.padding import pad
from juge.study import ConfigError, Study, load_study


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="juge", description="Tests an LLM judge before anyone trusts its scores.")
    parser.add_argument("--config", type=Path, default=Path("juge.toml"))
    commands = parser.add_subparsers(dest="command", required=True)
    run = commands.add_parser("run", help="ask the judge for the verdicts that are not recorded yet")
    run.add_argument("--judge", required=True)
    run.add_argument("--probe", choices=["swap", "pad"], default="swap")
    run.add_argument("--backend", choices=["ollama", "openai"], default="ollama")
    run.add_argument("--url", default=os.environ.get("JUGE_URL", "http://localhost:11434"))
    run.add_argument("--workers", type=int, default=2)
    report = commands.add_parser("report", help="write every measure to a JSON file")
    report.add_argument("--out", type=Path, default=Path("results/report.json"))
    gate = commands.add_parser("gate", help="compare a new judge version with the one in production")
    gate.add_argument("--baseline")
    gate.add_argument("--candidate")
    args = parser.parse_args(argv)
    try:
        study = load_study(args.config)
        if args.command == "run":
            backend = Ollama(args.url) if args.backend == "ollama" else OpenAICompatible(args.url, os.environ.get("JUGE_API_KEY", ""))
            return collect(study, args.judge, args.probe, backend, args.workers)
        if args.command == "report":
            args.out.write_text(json.dumps(study.report(), indent=1) + "\n", encoding="utf-8", newline="\n")
            print(f"wrote {args.out}")
            return 0
        old, new = args.baseline or study.baseline, args.candidate or study.candidate
        decision = study.gate(old, new)
        print(gate_report(old, new, decision, study))
        return decision.exit_code
    except (ConfigError, StalePrompt, MissingVerdict) as e:
        print(f"juge: {e}", file=sys.stderr)
        return 2


def collect(study: Study, name: str, probe: str, backend: Backend, workers: int) -> int:
    judge = study.version(name).judge
    study.cache.check(judge)
    jobs = []
    if probe == "swap":
        for p in study.pairs:
            about = {"qid": p.qid, "pair": [p.a, p.b]}
            jobs.append(({**about, "first": p.a, "second": p.b}, p.question, p.text_a, p.text_b))
            jobs.append(({**about, "first": p.b, "second": p.a}, p.question, p.text_b, p.text_a))
    else:
        for qid, model, question, text in study.padded_answers():
            jobs.append(({"qid": qid, "first": model, "second": f"{model}+padding"}, question, text, pad(text)))
            jobs.append(({"qid": qid, "first": f"{model}+padding", "second": model}, question, pad(text), text))
    todo = {(q, x, y): about for about, q, x, y in jobs if study.cache.get(judge, q, x, y) is None}
    print(f"{name}, {probe}: {len(jobs) - len(todo)} recorded, {len(todo)} to ask")

    def one(item: tuple[tuple[str, str, str], dict[str, object]]) -> None:
        (question, first, second), about = item
        verdict, raw = backend.ask(judge, question, first, second)
        study.cache.append(judge, probe, about, question, first, second, verdict, raw)

    with ThreadPoolExecutor(workers) as pool:
        for done, _ in enumerate(pool.map(one, todo.items()), 1):
            if done % 50 == 0:
                print(f"{done}/{len(todo)}", flush=True)
    return 0


def gate_report(old: str, new: str, d: Decision, study: Study) -> str:
    """Markdown, so that a CI job can append it to its summary."""
    policy = study.policy
    points = [f"{100 * x:+.1f}" for x in (d.difference, d.difference_low, d.difference_high)]
    lines = [
        f"## Judge gate: {'REFUSED' if d.exit_code else 'ACCEPTED'}",
        "",
        f"Baseline `{old}`, candidate `{new}`, {d.n} pairs labelled by people.",
        "",
        "| | candidate right | candidate wrong |",
        "|---|---:|---:|",
        f"| **baseline right** | {d.table['both']} | {d.table['only_old']} |",
        f"| **baseline wrong** | {d.table['only_new']} | {d.table['neither']} |",
        "",
        f"- agreement with people: {points[0]} points, 95% interval {points[1]} to {points[2]} (accepted loss: {100 * policy.max_loss:.0f})",
        f"- exact McNemar test: p = {d.p_value:.3g} (alpha {policy.alpha})",
        f"- kappa with people: {d.kappa_new:.2f}, lower bound {d.kappa_new_low:.2f} (floor {policy.min_kappa_low:.2f})",
        f"- winner depends on the order: {100 * d.changed:.1f}% of pairs (ceiling {100 * policy.max_changed:.0f}%)",
        f"- finding: {d.status}",
        "",
        *[f"Refused because {r}." for r in d.reasons],
    ]
    return "\n".join(lines).rstrip()


if __name__ == "__main__":
    sys.exit(main())
