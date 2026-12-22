# Data

## MT-Bench human judgments
- Source: https://huggingface.co/datasets/lmsys/mt_bench_human_judgments (LMSYS), parquet export of the `human` split.
- Licence: CC BY 4.0, https://creativecommons.org/licenses/by/4.0/
- Paper: Zheng et al., "Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena", https://arxiv.org/abs/2306.05685
- What we use: first turn only. Votes are grouped by question and pair of models: 910 pairs.
- `data/pairs.jsonl`: 300 of these pairs, drawn by `scripts/build_pairs.py` with a fixed seed, one question after the other in turn, so that all 80 questions are present. Texts and votes are not modified. `web/public/duels.json` holds the same pairs with the recorded verdicts, for the page.
- A limit of 9,000 characters (question and both answers) protects the 4,096-token context of the local judges. No pair of the dataset reaches it, so nothing was left out. The numbers are in `data/pairs.meta.json`.
- `data/raw/` is not committed. `uv run --extra data python scripts/build_pairs.py --download` fetches it again.

The French one-line summaries of the 80 questions (`web/src/questions.fr.json`) were written for this page. They are a reading aid; the judge never saw them.

## Recorded verdicts
- `data/verdicts/<model>--<prompt>--<probe>.jsonl`, written on 22 December 2026 by local models through Ollama: `granite4:micro-h` and `qwen3.5:4b-q4_K_M`, temperature 0, seed 1, context 4,096 tokens, at most 220 new tokens, output constrained to JSON.
- One line per verdict, append-only. The key is the SHA-256 of the judge (model, prompt name, prompt hash, temperature) and of the exact input.
- The same key can appear twice, for two reasons: two collectors overlapped once, and different pairs sometimes contain the same text. The first line counts.
- An output that cannot be parsed is recorded as `invalid`. It stays in every total and counts as a disagreement.
- The files were first written by a one-file collector (`collect.py`, now replaced by `juge run`). `tests/test_cache.py` checks that every recorded line is still found under the key that the package computes.
