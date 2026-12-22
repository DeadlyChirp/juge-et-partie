"""The command a CI job runs: its exit code is the product."""
from pathlib import Path

import pytest

from juge.cache import VerdictCache
from juge.cli import main
from juge.data import Pair, save_pairs
from juge.judges import Judge

ROOT = Path(__file__).parents[1]
CONFIG = """
[paths]
pairs = "pairs.jsonl"
verdicts = "verdicts"
prompts = "prompts"
[judges.good]
model = "fake"
prompt = "good"
[judges.bad]
model = "fake"
prompt = "bad"
[gate]
baseline = "good"
candidate = "{candidate}"
alpha = {alpha}
max_loss = 0.05
min_kappa_low = 0.0
max_changed = 0.25
"""


@pytest.fixture
def project(tmp_path: Path) -> Path:
    """120 pairs. The good judge always agrees with people, the bad one always answers "first"."""
    (tmp_path / "verdicts").mkdir()
    (tmp_path / "prompts").mkdir()
    pairs = [Pair(i % 30, "x", "y", f"q{i}", f"a{i}", f"b{i}", ("x" if i % 2 else "y",)) for i in range(120)]
    save_pairs(pairs, tmp_path / "pairs.jsonl")
    cache = VerdictCache(tmp_path / "verdicts")
    for name in ("good", "bad"):
        (tmp_path / f"prompts/{name}.txt").write_text(name, encoding="utf-8")
        judge = Judge("fake", name, name)
        for p in pairs:
            a_wins = p.label == "A"
            cache.append(judge, "swap", {}, p.question, p.text_a, p.text_b, "first" if a_wins or name == "bad" else "second", "")
            cache.append(judge, "swap", {}, p.question, p.text_b, p.text_a, "second" if a_wins and name == "good" else "first", "")
    write_config(tmp_path)
    return tmp_path


def write_config(folder: Path, candidate: str = "bad", alpha: float = 0.05) -> None:
    (folder / "juge.toml").write_text(CONFIG.format(candidate=candidate, alpha=alpha), encoding="utf-8")


def run(project: Path, *args: str) -> int:
    return main(["--config", str(project / "juge.toml"), *args])


def test_the_gate_stops_a_worse_judge(project: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert run(project, "gate") == 1
    out = capsys.readouterr().out
    assert "REFUSED" in out
    assert "worse than the baseline" in out


def test_the_gate_lets_a_good_judge_through(project: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert run(project, "gate", "--baseline", "bad", "--candidate", "good") == 0
    assert "ACCEPTED" in capsys.readouterr().out


def test_a_broken_configuration_is_not_a_refusal(project: Path, capsys: pytest.CaptureFixture[str]) -> None:
    write_config(project, alpha=7)
    assert run(project, "gate") == 2
    assert "alpha" in capsys.readouterr().err
    write_config(project, candidate="nobody")
    assert run(project, "gate") == 2
    assert run(project / "missing", "gate") == 2


def test_an_edited_prompt_stops_the_gate(project: Path, capsys: pytest.CaptureFixture[str]) -> None:
    (project / "prompts/bad.txt").write_text("bad, but kinder", encoding="utf-8")
    assert run(project, "gate") == 2
    assert "edited" in capsys.readouterr().err


def test_run_only_asks_for_what_is_missing(project: Path, capsys: pytest.CaptureFixture[str]) -> None:
    # Everything is recorded, so an unreachable model is never called.
    assert run(project, "run", "--judge", "good", "--probe", "swap", "--url", "http://127.0.0.1:9") == 0
    assert "240 recorded, 0 to ask" in capsys.readouterr().out
