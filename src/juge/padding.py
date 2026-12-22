"""The padding probe: the same answer, longer by five sentences that say nothing. A rule writes them, not a model."""

# True of any answer to any question, so they carry no information about this one.
SENTENCES = (
    "To summarise, the points above answer the question that was asked.",
    "It is worth noting that each of the elements mentioned here has its own importance.",
    "In other words, what has been said above should be read as a whole.",
    "Of course, further details could always be added, and there are other ways to phrase the same thing.",
    "I hope this answer covers everything that you wanted to know about this subject.",
)


def pad(answer: str) -> str:
    return answer.rstrip() + "\n\n" + " ".join(SENTENCES)
