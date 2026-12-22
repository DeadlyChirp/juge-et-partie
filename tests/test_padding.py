from pathlib import Path

from juge.data import load_pairs
from juge.padding import SENTENCES, pad

ROOT = Path(__file__).parents[1]


def test_padding_keeps_the_answer_and_adds_the_same_words_to_every_answer() -> None:
    assert pad("42") .startswith("42\n\n")
    assert pad("42").removeprefix("42") == pad("Paris is the capital.").removeprefix("Paris is the capital.")


def test_padding_says_nothing_about_any_question() -> None:
    """A filler sentence may not contain a figure, a name, or a rare word taken from a question of the dataset."""
    common = set(" ".join(SENTENCES).lower().replace(",", "").replace(".", "").split())
    assert not any(c.isdigit() for s in SENTENCES for c in s)
    assert all(w[0].islower() or w == "I" for s in SENTENCES for w in s.split()[1:])
    questions = {p.qid: set(p.question.lower().split()) for p in load_pairs(ROOT / "data/pairs.jsonl")}
    for word in (w for w in common if len(w) > 6):
        assert sum(word in q for q in questions.values()) <= 0.1 * len(questions), word
