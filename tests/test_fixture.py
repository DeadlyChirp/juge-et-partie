"""The browser recomputes kappa for the visitor. Both sides are held to the same file."""
import json
from pathlib import Path

import pytest

from juge import stats

FIXTURE = json.loads((Path(__file__).parent / "fixtures/kappa.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", FIXTURE)
def test_the_shared_fixture_holds_in_python(case: dict) -> None:
    assert stats.kappa(case["a"], case["b"]) == pytest.approx(case["kappa"], abs=1e-12)
    assert sum(x == y for x, y in zip(case["a"], case["b"], strict=True)) / len(case["a"]) == case["agreement"]
