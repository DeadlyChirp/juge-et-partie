"""Every statistic is checked against a published worked example or an independent library."""
import numpy as np
import pytest
from sklearn.metrics import cohen_kappa_score
from statsmodels.stats.contingency_tables import mcnemar
from statsmodels.stats.multitest import multipletests
from statsmodels.stats.proportion import proportion_confint

from juge import stats

LABELS = ("A", "tie", "B")


def random_labels(seed: int, n: int = 200) -> tuple[list[str], list[str]]:
    rng = np.random.default_rng(seed)
    a = rng.choice(LABELS, n, p=[0.5, 0.2, 0.3])
    b = np.where(rng.random(n) < 0.5, a, rng.choice(LABELS, n))
    return a.tolist(), b.tolist()


def test_kappa_matches_the_textbook_example() -> None:
    # 20 yes/yes, 5 yes/no, 10 no/yes, 15 no/no: kappa = 0.4 (Wikipedia, "Cohen's kappa").
    a = ["A"] * 25 + ["B"] * 25
    b = ["A"] * 20 + ["B"] * 5 + ["A"] * 10 + ["B"] * 15
    assert stats.kappa(a, b) == pytest.approx(0.4)


@pytest.mark.parametrize("seed", range(5))
def test_kappa_matches_scikit_learn(seed: int) -> None:
    a, b = random_labels(seed)
    assert stats.kappa(a, b) == pytest.approx(cohen_kappa_score(a, b, labels=LABELS))
    assert stats.kappa(a, b, weighted=True) == pytest.approx(cohen_kappa_score(a, b, labels=LABELS, weights="linear"))


def test_an_invalid_verdict_lowers_kappa_instead_of_vanishing() -> None:
    truth = ["A", "B", "tie", "A", "B", "tie"]
    broken = ["invalid", "B", "tie", "A", "B", "tie"]
    assert stats.kappa(truth, truth) == 1
    assert stats.kappa(truth, broken) < 1
    assert stats.kappa(truth, broken, weighted=True) < 1


def test_kappa_refuses_an_unknown_label() -> None:
    with pytest.raises(ValueError, match="first"):
        stats.kappa(["A"], ["first"])


@pytest.mark.parametrize(("k", "n"), [(0, 10), (3, 10), (63, 300), (300, 300)])
def test_wilson_matches_statsmodels(k: int, n: int) -> None:
    assert stats.wilson(k, n) == pytest.approx(proportion_confint(k, n, method="wilson"))


@pytest.mark.parametrize(("b", "c"), [(0, 0), (1, 5), (63, 6), (12, 12), (3, 17)])
def test_mcnemar_matches_statsmodels(b: int, c: int) -> None:
    expected = mcnemar([[10, b], [c, 10]], exact=True).pvalue if b + c else 1.0
    assert stats.mcnemar_exact(b, c) == pytest.approx(min(expected, 1.0))


# In the second list a larger p-value has a smaller raw correction, so the adjusted values must be made monotonic.
@pytest.mark.parametrize("p", [[0.01, 0.04, 0.03, 0.005, 0.8, 0.2], [0.011, 0.01, 0.02, 0.6, 0.012]])
def test_benjamini_hochberg_matches_statsmodels(p: list[float]) -> None:
    assert stats.benjamini_hochberg(p) == pytest.approx(multipletests(p, method="fdr_bh")[1].tolist())


def test_bootstrap_is_reproducible_and_moves_whole_questions() -> None:
    values = np.repeat([0.0, 1.0], 50)
    clusters = np.repeat(np.arange(10), 10)
    mean = lambda i: float(values[i].mean())  # noqa: E731
    lo, hi = stats.cluster_bootstrap(clusters, mean, seed=1)
    assert (lo, hi) == stats.cluster_bootstrap(clusters, mean, seed=1)
    # Ten questions, all-or-nothing answers: the honest interval is far wider than 100 independent rows suggest.
    row_lo, row_hi = stats.cluster_bootstrap(np.arange(100), mean, seed=1)
    assert hi - lo > 2 * (row_hi - row_lo)
