"""The gate must tell apart: worse, not worse, not enough data to tell, and a broken configuration."""
import numpy as np
import pytest

from juge.gate import Policy, decide

POLICY = Policy(alpha=0.05, max_loss=0.10, min_kappa_low=0.0, max_changed=0.5)
TRUTH = np.random.default_rng(0).choice(["A", "B", "tie"], 400, p=[0.45, 0.4, 0.15]).tolist()
OTHER = {"A": "B", "B": "A", "tie": "A"}


def version(accuracy: float, seed: int, n: int = 400) -> list[str]:
    right = np.random.default_rng(seed).random(n) < accuracy
    return [t if ok else OTHER[t] for t, ok in zip(TRUTH[:n], right, strict=True)]


def gate(old: list[str], new: list[str], changed: float = 0.1, policy: Policy = POLICY):
    n = len(old)
    return decide(TRUTH[:n], old, new, changed, list(range(n)), policy)


def test_the_same_judge_passes() -> None:
    old = version(0.7, 1)
    result = gate(old, old)
    assert (result.status, result.exit_code) == ("not worse", 0)
    assert result.table == {"both": old_right(old), "only_old": 0, "only_new": 0, "neither": 400 - old_right(old)}


def old_right(old: list[str]) -> int:
    return sum(a == b for a, b in zip(TRUTH, old, strict=True))


def test_a_clearly_worse_judge_fails() -> None:
    result = gate(version(0.8, 1), version(0.5, 2))
    assert (result.status, result.exit_code) == ("worse", 1)
    assert result.p_value < 0.05


def test_a_better_judge_passes() -> None:
    assert gate(version(0.5, 1), version(0.8, 2)).exit_code == 0


def test_too_little_data_is_said_and_does_not_pass() -> None:
    result = gate(version(0.7, 1, 25), version(0.65, 2, 25))
    assert (result.status, result.exit_code) == ("not enough data", 1)


def test_an_equal_judge_that_depends_on_the_order_too_much_fails() -> None:
    old = version(0.7, 1)
    result = gate(old, old, changed=0.6)
    assert result.exit_code == 1
    assert any("order" in reason for reason in result.reasons)


def test_a_judge_at_chance_level_fails_the_floor() -> None:
    coin = np.random.default_rng(9).choice(["A", "B", "tie"], 400).tolist()
    result = gate(coin, coin)
    assert result.exit_code == 1
    assert any("kappa" in reason for reason in result.reasons)


@pytest.mark.parametrize("bad", [{"alpha": 0}, {"alpha": 1.2}, {"max_loss": -0.1}, {"max_changed": 2}, {"min_kappa_low": 3}])
def test_a_policy_out_of_range_is_refused(bad: dict[str, float]) -> None:
    with pytest.raises(ValueError, match=next(iter(bad))):
        Policy(**{"alpha": 0.05, "max_loss": 0.1, "min_kappa_low": 0.0, "max_changed": 0.5, **bad})
