"""Recorded verdicts: append-only JSONL files, one line per verdict, found again by the hash of the exact input."""
from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any

from juge.judges import Judge, sha256


class StalePrompt(ValueError):
    pass


def key(judge: Judge, question: str, first: str, second: str) -> str:
    return sha256(json.dumps([judge.identity, question, first, second], sort_keys=True))


class VerdictCache:
    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.duplicates = 0
        self._records: dict[str, tuple[str, str]] = {}  # key: (verdict, raw text of the model)
        self._prompts: dict[tuple[str, str], set[str]] = {}
        self._lock = threading.Lock()
        for path in sorted(folder.glob("*.jsonl")):
            with path.open(encoding="utf-8") as f:
                for record in map(json.loads, f):
                    self._remember(record)

    def _remember(self, record: dict[str, Any]) -> None:
        judge = record["judge"]
        self._prompts.setdefault((judge["model"], judge["prompt"]), set()).add(judge["prompt_sha"])
        if record["key"] in self._records:
            self.duplicates += 1  # Two collectors overlapped once: the first line is the one that counts.
        else:
            self._records[record["key"]] = (record["verdict"], record["raw"])

    def get(self, judge: Judge, question: str, first: str, second: str) -> str | None:
        found = self._records.get(key(judge, question, first, second))
        return found[0] if found else None

    def raw(self, judge: Judge, question: str, first: str, second: str) -> str:
        """The text the model wrote, for people who want to read its reasons."""
        return self._records[key(judge, question, first, second)][1]

    def check(self, judge: Judge) -> None:
        """Refuses a prompt that was edited but kept its name: its old verdicts belong to another judge."""
        known = self._prompts.get((judge.model, judge.prompt_name), set())
        current = judge.identity["prompt_sha"]
        if known - {current}:
            raise StalePrompt(f"prompt {judge.prompt_name} was edited after verdicts were recorded: give it a new name")

    def append(
        self, judge: Judge, probe: str, about: dict[str, Any], question: str, first: str, second: str, verdict: str, raw: str
    ) -> None:
        record = {
            "key": key(judge, question, first, second),
            "judge": judge.identity,
            "probe": probe,
            **about,
            "verdict": verdict,
            "raw": raw,
        }
        path = self.folder / f"{judge.model.replace(':', '_')}--{judge.prompt_name}--{probe}.jsonl"
        with self._lock:
            with path.open("a", encoding="utf-8", newline="\n") as f:
                f.write(json.dumps(record, ensure_ascii=False) + "\n")
            self._remember(record)
