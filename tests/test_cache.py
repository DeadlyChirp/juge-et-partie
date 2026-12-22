import json
from pathlib import Path

import pytest

from juge.cache import StalePrompt, VerdictCache
from juge.data import Pair, load_pairs
from juge.judges import Judge, MissingVerdict, Replay
from juge.padding import pad

ROOT = Path(__file__).parents[1]


def judge(prompt: str = "You are a judge.") -> Judge:
    return Judge(model="fake:1b", prompt_name="v1", prompt=prompt)


def test_a_verdict_written_once_is_read_back_by_its_exact_input(tmp_path: Path) -> None:
    cache = VerdictCache(tmp_path)
    cache.append(judge(), "swap", {"qid": 1}, "q", "one", "two", "first", "{raw}")
    again = VerdictCache(tmp_path)
    assert again.raw(judge(), "q", "one", "two") == "{raw}"
    assert again.get(judge(), "q", "one", "two") == "first"
    assert again.get(judge(), "q", "two", "one") is None


def test_the_first_of_two_lines_with_the_same_key_wins_and_the_other_is_counted(tmp_path: Path) -> None:
    cache = VerdictCache(tmp_path)
    cache.append(judge(), "swap", {}, "q", "one", "two", "first", "{}")
    cache.append(judge(), "swap", {}, "q", "one", "two", "second", "{}")
    again = VerdictCache(tmp_path)
    assert again.get(judge(), "q", "one", "two") == "first"
    assert again.duplicates == 1


def test_a_prompt_edited_under_the_same_name_is_refused(tmp_path: Path) -> None:
    cache = VerdictCache(tmp_path)
    cache.append(judge(), "swap", {}, "q", "one", "two", "first", "{}")
    with pytest.raises(StalePrompt, match="v1"):
        cache.check(judge("You are a kind judge."))
    cache.check(judge())


def test_replay_never_invents_a_missing_verdict(tmp_path: Path) -> None:
    with pytest.raises(MissingVerdict, match="juge run"):
        Replay(VerdictCache(tmp_path)).ask(judge(), "q", "one", "two")


def test_the_verdicts_recorded_by_the_first_collector_are_all_reachable() -> None:
    """The package replaced a one-file script: every recorded line must still be found under its key."""
    cache = VerdictCache(ROOT / "data/verdicts")
    pairs = {(p.qid, p.a, p.b): p for p in load_pairs(ROOT / "data/pairs.jsonl")}

    def text(p: Pair, name: str) -> str:
        model = name.removesuffix("+padding")
        answer = p.text_a if model == p.a else p.text_b
        return answer if name == model else pad(answer)

    lines = [json.loads(line) for f in sorted((ROOT / "data/verdicts").glob("*.jsonl")) for line in f.open(encoding="utf-8")]
    assert lines
    for r in lines:
        name = r["judge"]["prompt"]
        j = Judge(r["judge"]["model"], name, (ROOT / f"prompts/{name}.txt").read_text(encoding="utf-8").strip())
        p = pairs[r["qid"], *r["pair"]]
        assert cache.get(j, p.question, text(p, r["first"]), text(p, r["second"])) is not None
