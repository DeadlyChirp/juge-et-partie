"""Reads juge.toml and turns recorded verdicts into measures."""
from __future__ import annotations

import tomllib
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from juge import probes, stats
from juge.cache import VerdictCache
from juge.data import Pair, load_pairs
from juge.gate import Decision, Policy, decide
from juge.judges import Backend, Judge, MissingVerdict, Replay
from juge.padding import pad


class ConfigError(ValueError):
    pass


@dataclass(frozen=True)
class Version:
    """A judge as it runs in production: which judge, and whether it reads each pair once or in both orders."""

    name: str
    judge: Judge
    reads: int


@dataclass(frozen=True)
class Study:
    pairs: list[Pair]
    cache: VerdictCache
    versions: dict[str, Version]
    policy: Policy
    baseline: str
    candidate: str

    def version(self, name: str) -> Version:
        if name not in self.versions:
            raise ConfigError(f"unknown judge version {name!r}, expected one of: {', '.join(self.versions)}")
        return self.versions[name]

    def duels(self, judge: Judge, backend: Backend | None = None) -> list[probes.Duel]:
        self.cache.check(judge)
        ask = (backend or Replay(self.cache)).ask
        return [
            probes.Duel(
                p, ask(judge, p.question, p.text_a, p.text_b)[0], ask(judge, p.question, p.text_b, p.text_a)[0]
            )
            for p in self.pairs
        ]

    def padded_answers(self) -> list[tuple[int, str, str, str]]:
        """(question id, model, question, answer): the first answer of each pair, once per distinct answer."""
        return list({(p.qid, p.text_a): (p.qid, p.a, p.question, p.text_a) for p in self.pairs}.values())

    def padding_reads(self, judge: Judge) -> list[tuple[str, str]]:
        ask = Replay(self.cache).ask
        return [
            (ask(judge, q, text, pad(text))[0], ask(judge, q, pad(text), text)[0])
            for _, _, q, text in self.padded_answers()
        ]

    def winners(self, version: Version) -> list[str]:
        duels = self.duels(version.judge)
        return probes.both_orders(duels) if version.reads == 2 else probes.one_order(duels)

    def gate(self, baseline: str, candidate: str) -> Decision:
        old, new = self.version(baseline), self.version(candidate)
        # Reading both orders gives the same answer whichever comes first: nothing is left to change.
        changed = 0.0 if new.reads == 2 else probes.swap(self.duels(new.judge))["changed"]["rate"]
        truth, clusters = [p.label for p in self.pairs], [p.qid for p in self.pairs]
        return decide(truth, self.winners(old), self.winners(new), changed, clusters, self.policy)

    def report(self) -> dict[str, Any]:
        versions: dict[str, Any] = {}
        incomplete: dict[str, str] = {}
        for v in self.versions.values():
            try:
                duels = self.duels(v.judge)
                winners = self.winners(v)
            except MissingVerdict as e:
                incomplete[v.name] = str(e)
                continue
            versions[v.name] = {
                "judge": v.judge.identity,
                "reads": v.reads,
                "agreement": probes.agreement(self.pairs, winners),
            }
            if v.reads == 1:
                versions[v.name] |= {"swap": probes.swap(duels), "ranking": probes.ranking(duels)["models"]}
                try:
                    versions[v.name]["padding"] = probes.padding(self.padding_reads(v.judge))
                except MissingVerdict:
                    incomplete[f"{v.name} (padding)"] = "not run"
        self._adjust(versions)
        gates = {old: {new: self.gate(old, new).as_dict() for new in versions if new != old} for old in versions}
        return {
            "people": probes.between_humans(self.pairs),
            "versions": versions,
            "gates": gates,
            "incomplete": incomplete,
            "duplicate_lines_ignored": self.cache.duplicates,
        }

    @staticmethod
    def _adjust(versions: dict[str, Any]) -> None:
        """Several bias tests are run at once: correct them together (Benjamini-Hochberg)."""
        tests = [
            (v[probe], name)
            for v in versions.values()
            for probe, name in (("swap", "place_p"), ("padding", "padding_p"))
            if probe in v
        ]
        for (result, name), q in zip(tests, stats.benjamini_hochberg([r[n] for r, n in tests]), strict=True):
            result[f"{name}_adjusted"] = q


def load_study(path: Path) -> Study:
    try:
        config = tomllib.loads(path.read_text(encoding="utf-8"))
        root = path.parent
        folder = root / config["paths"]["prompts"]
        versions = {
            name: Version(
                name,
                Judge(v["model"], v["prompt"], (folder / f"{v['prompt']}.txt").read_text(encoding="utf-8").strip()),
                v.get("reads", 1),
            )
            for name, v in config["judges"].items()
        }
        gate = dict(config["gate"])
        baseline, candidate = gate.pop("baseline"), gate.pop("candidate")
        study = Study(
            pairs=load_pairs(root / config["paths"]["pairs"]),
            cache=VerdictCache(root / config["paths"]["verdicts"]),
            versions=versions,
            policy=Policy(**gate),
            baseline=baseline,
            candidate=candidate,
        )
    except (OSError, KeyError, TypeError, ValueError) as e:
        raise ConfigError(f"{path.name}: {type(e).__name__}: {e}") from e
    study.version(baseline)
    study.version(candidate)
    return study
