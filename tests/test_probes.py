"""Fake judges with a known bias: the probes must find the bias, and must not invent one."""
import numpy as np
import pytest

from juge import probes
from juge.data import Pair


def make_pairs(n: int, seed: int = 0) -> list[Pair]:
    rng = np.random.default_rng(seed)
    models = ["m1", "m2", "m3", "m4"]
    out = []
    for i in range(n):
        a, b = sorted(rng.choice(models, 2, replace=False).tolist())
        winner = str(rng.choice([a, b, "tie"], p=[0.45, 0.4, 0.15]))
        out.append(Pair(qid=i % 40, a=a, b=b, question=f"q{i}", text_a=f"text a {i}", text_b=f"text b {i}", votes=(winner,)))
    return out


def always_first(_: Pair, __: str) -> str:
    return "first"


def reads_the_content(pair: Pair, first: str) -> str:
    if pair.label == "tie":
        return "tie"
    winner = pair.a if pair.label == "A" else pair.b
    return "first" if winner == first else "second"


def duels(pairs, judge) -> list[probes.Duel]:
    return [probes.Duel(p, judge(p, p.a), judge(p, p.b)) for p in pairs]


def test_label_is_a_strict_majority_and_a_tie_otherwise() -> None:
    def label(*votes: str) -> str:
        return Pair(1, "x", "y", "q", "a", "b", votes).label

    assert label("x") == "A"
    assert label("y", "y", "x") == "B"
    assert label("x", "y") == "tie"
    assert label("x", "tie") == "tie"


@pytest.mark.parametrize(
    ("a_first", "b_first", "winners", "kind"),
    [
        ("first", "second", ("A", "A"), "held"),
        ("second", "first", ("B", "B"), "held"),
        ("tie", "tie", ("tie", "tie"), "held"),
        ("first", "first", ("A", "B"), "first"),
        ("second", "second", ("B", "A"), "second"),
        ("tie", "first", ("tie", "B"), "tie"),
        ("second", "tie", ("B", "tie"), "tie"),
        ("invalid", "first", ("invalid", "B"), "invalid"),
    ],
)
def test_a_duel_is_translated_from_places_to_answers(a_first, b_first, winners, kind) -> None:
    duel = probes.Duel(make_pairs(1)[0], a_first, b_first)
    assert (duel.winner_a_first, duel.winner_b_first) == winners
    assert duel.kind == kind


def test_a_judge_that_always_says_first_changes_its_mind_every_time() -> None:
    result = probes.swap(duels(make_pairs(200), always_first))
    assert result["changed"]["k"] == 200
    assert result["kinds"]["first"] == 200
    assert result["place_p"] < 1e-9


def test_a_judge_that_reads_the_content_never_changes_its_mind() -> None:
    pairs = make_pairs(200)
    result = probes.swap(duels(pairs, reads_the_content))
    assert result["changed"]["k"] == 0
    assert result["place_p"] == 1
    assert probes.agreement(pairs, probes.both_orders(duels(pairs, reads_the_content)))["kappa"] == 1


def noisy(rate: float, first_share: float, seed: int):
    """Reads the content, but at `rate` answers with a place, which is the first one with `first_share`."""
    rng = np.random.default_rng(seed)

    def judge(pair: Pair, first: str) -> str:
        if rng.random() < rate:
            return "first" if rng.random() < first_share else "second"
        return reads_the_content(pair, first)

    return judge


def test_a_planted_place_bias_is_found_and_a_fair_noisy_judge_is_rarely_accused() -> None:
    pairs = make_pairs(300)
    found = sum(probes.place_bias(duels(pairs, noisy(0.4, 0.9, s))) < 0.05 for s in range(50))
    accused = sum(probes.place_bias(duels(pairs, noisy(0.4, 0.5, s))) < 0.05 for s in range(200))
    assert found == 50
    assert accused / 200 <= 0.08


def test_reading_both_orders_gives_a_tie_when_the_judge_contradicts_itself() -> None:
    pair = make_pairs(1)[0]
    read = [("first", "second"), ("second", "first"), ("first", "first"), ("tie", "first"), ("invalid", "first")]
    assert probes.both_orders([probes.Duel(pair, x, y) for x, y in read]) == ["A", "B", "tie", "tie", "invalid"]


def test_reading_once_uses_a_fixed_order_that_is_balanced_between_answers() -> None:
    pairs = make_pairs(400)
    once = probes.one_order(duels(pairs, always_first))
    assert once == probes.one_order(duels(pairs, always_first))
    assert 0.4 < once.count("A") / 400 < 0.6


def test_padding_counts_what_the_judge_prefers_in_both_orders() -> None:
    # (verdict with the original first, verdict with the padded answer first)
    reads = [("second", "first"), ("first", "second"), ("tie", "tie"), ("first", "first"), ("tie", "invalid")]
    result = probes.padding(reads)
    assert result["kinds"] == {"padded": 1, "original": 1, "equal": 1, "mixed": 1, "invalid": 1}
    assert result["padded"]["k"] == 1
    assert result["padded"]["n"] == 5


def test_ranking_gives_every_point_to_the_first_place_when_the_judge_only_sees_places() -> None:
    result = probes.ranking(duels(make_pairs(300), always_first))
    assert {row["first"] for row in result["models"]} == {1.0}
    assert {row["second"] for row in result["models"]} == {0.0}


def test_ranking_of_a_perfect_judge_is_the_human_ranking() -> None:
    result = probes.ranking(duels(make_pairs(300), reads_the_content))
    for row in result["models"]:
        assert row["first"] == row["second"] == row["human"]


def test_human_agreement_only_compares_two_votes_on_the_same_pair() -> None:
    def pair(qid: int, *votes: str) -> Pair:
        return Pair(qid, "x", "y", "q", "a", "b", votes)

    result = probes.between_humans([pair(1, "x", "x", "y"), pair(2, "x"), pair(3, "tie", "tie")])
    assert result["agree"]["k"] == 2  # x-x and tie-tie, out of the four pairs of votes
    assert result["agree"]["n"] == 4


def test_two_versions_are_compared_on_the_same_pairs_for_their_dependence_on_the_order() -> None:
    pairs = make_pairs(100)
    fair, blind = duels(pairs, reads_the_content), duels(pairs, always_first)
    half = fair[:50] + blind[50:]
    result = probes.order_drift(fair, half)
    assert (result["only_old"], result["only_new"]) == (0, 50)
    assert result["p_value"] < 0.001
    assert probes.order_drift(half, half)["p_value"] == 1
