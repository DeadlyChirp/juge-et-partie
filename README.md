# Juge et partie

Many teams ship an AI feature because another AI, the judge, says that its answers are good. The judge is a model too, so it needs a test of its own. This harness asks four questions about a judge:

1. Does it agree with people?
2. Does it change its mind when only the order of the two answers changes?
3. Does it prefer the same answer with padding?
4. Is the new version worse than the one in production? If it is, or if nobody can tell, the build fails.

The page (`web/`) lets a visitor cause the order bias by hand: two exam papers, one stamp, swap them. Every verdict on it is a recorded output of a real model.

Personal project by Thanh Long TANG, built with AI assistance in December 2026.

## Results

<!-- results: written by scripts/build_results.py -->
| Judge | winner depends on the order | first read wins twice | second read wins twice | agrees with people | kappa (95% interval) |
|---|---:|---:|---:|---:|---:|
| Granite 4 micro, direct verdict (`granite-v1`) | 39.7% (34 to 45) | 63 | 6 | 46.7% (41 to 52) | 0.20 (0.12 to 0.29) |
| Granite 4 micro, reasons first (`granite-v2`) | 59.7% (54 to 65) | 157 | 0 | 44.7% (39 to 50) | 0.18 (0.10 to 0.25) |
| Granite 4 micro, both orders (`granite-v3`) | cannot, by design |  |  | 51.0% (45 to 57) | 0.26 (0.18 to 0.36) |
| Qwen 3.5 4B, direct verdict (`qwen-v1`) | 20.3% (16 to 25) | 18 | 39 | 55.0% (49 to 61) | 0.33 (0.26 to 0.40) |
| Qwen 3.5 4B, reasons first (`qwen-v2`) | 23.0% (19 to 28) | 51 | 9 | 55.7% (50 to 61) | 0.34 (0.28 to 0.41) |
| Qwen 3.5 4B, both orders (`qwen-v3`) | cannot, by design |  |  | 61.0% (55 to 66) | 0.42 (0.34 to 0.50) |

300 pairs, 80 questions, temperature 0, verdicts recorded on 2026-12-22. Two human experts who marked the same pair agree in 62.2% (57 to 67) of cases, kappa 0.42 (0.32 to 0.52).

Reasons first, `granite`: 82 pairs start to depend on the order and 22 stop (exact McNemar, p = 3e-09).
Reasons first, `qwen`: 35 pairs start to depend on the order and 27 stop (exact McNemar, p = 0.4).

Padding: the padded version of the same answer wins in both orders for `granite-v1` 3 of 234, `qwen-v1` 1 of 234 answers.
<!-- end of results -->

What we read in it:

- Asking for reasons first, a common prompt improvement, did not help. With Granite many more pairs depend on the order. With Qwen the share hardly changes, but its favourite place flips from the second to the first. Both prompts say that the order must not matter.
- Agreement with people barely moves when Granite gets the new prompt. Without the order swap, nobody would have seen the change.
- The reasons are not evidence. On question 101 the judge writes that the paper read second is wrong, in both orders, and describes the papers backwards to do so.
- Reading both orders and answering "tie" when the judge contradicts itself removes the dependence on the order by construction. It costs two calls instead of one.
- Padding did not fool either judge. We publish that as well.

All measures: `results/report.json`. Real outputs of the gate with their exit codes: `results/gates.json`.

## Run it

Python 3.12 and [uv](https://docs.astral.sh/uv/), Node 24 and pnpm.

```bash
uv sync
uv run juge gate                                                         # exit code 0, 1 or 2
uv run juge gate --baseline granite-v1 --candidate granite-v2            # a known-bad version: exit code 1
uv run python scripts/build_results.py                                   # recomputes every published number
uv run pytest && uv run mypy

pnpm install
pnpm dev                                                                 # http://127.0.0.1:8831
pnpm typecheck && pnpm test && pnpm build && pnpm e2e
```

None of these commands calls a model: they replay the verdicts of `data/verdicts/`. To test another judge, add it to `juge.toml`, then:

```bash
uv run juge run --judge my-judge --probe swap --url http://localhost:11434                   # Ollama
JUGE_API_KEY=... uv run juge run --judge my-judge --backend openai --url https://example.com  # any OpenAI-compatible API
```

`juge run` only asks for what is missing, so it can be stopped and started again.

## How it works

```
data/pairs.jsonl       300 pairs of answers with their human votes (MT-Bench, CC BY 4.0)
data/verdicts/*.jsonl  one line per verdict, append-only, keyed by hash(judge + exact input)
juge.toml              judge versions and the policy of the gate
src/juge/
  judges.py            a judge = model + prompt + temperature; backends: Ollama, OpenAI-compatible, replay
  cache.py             finds a verdict again; refuses a prompt that was edited under the same name
  probes.py            order swap, padding, agreement, points per place, agreement between humans
  stats.py             kappa, Wilson, exact McNemar, Benjamini-Hochberg, bootstrap by question (numpy only)
  gate.py              worse / not worse / not enough data
  cli.py               juge run | report | gate
web/                   static page, TypeScript without a framework, reads results/*.json
```

### The gate

Both versions judged the same pairs, so they are compared pair by pair. A version is accepted only if all of this holds:

- the exact McNemar test does not show that it loses more pairs than it wins;
- the 95% interval of the difference rules out a loss larger than `max_loss` ("not significant" is not "equal");
- the lower bound of kappa with people is above `min_kappa_low`;
- the share of pairs whose winner depends on the order is under `max_changed`.

Exit code 0 means accepted, 1 refused, 2 wrong configuration or missing verdicts. "Not enough data" is a refusal, and the report says so. In CI a second job runs the gate on a version known to be worse and fails if the gate lets it through.

## Decisions

- **CI replays recorded verdicts.** Free, fast, deterministic. The price: a new prompt must be run locally first. An edited prompt changes the key, so old verdicts cannot be reused by accident.
- **An unreadable answer is a verdict.** It has its own class, counts as a disagreement, and is never dropped.
- **Intervals redraw questions, not pairs.** Pairs that share a question are not independent. The Wilson intervals of simple rates do not have this correction; for the order swap the corrected interval is in `report.json` as `changed_by_question`, and it is a little wider.
- **One reading, in an order fixed by a hash,** is what we compare with people, because that is what production gets. Reading both orders is a separate version (`v3`).
- **No pandas, no scikit-learn at run time.** The statistics take fewer than 100 lines. Tests compare them with scikit-learn and statsmodels.

## Limits

- Two small open models on one PC. This says nothing about large models: measure yours.
- English only, first turn only, 300 of 910 pairs. A French set with human votes exists (compar:IA) but sits behind an access request, so it is not used.
- The human label is a majority of few votes, often one. Experts themselves often disagree, see above.
- McNemar's test assumes independent pairs, and some pairs share a question. The bootstrap interval of the difference does take it into account.
- One reading per order at temperature 0: we do not measure how much a judge varies from run to run.
- The thresholds in `juge.toml` are a policy, chosen by hand.

## Prior art

[judgekit](https://github.com/mohammadi-hadi/judgekit) and [judgecal](https://pypi.org/project/judgecal/) already cover most of these metrics, and the bias itself was measured in the [MT-Bench paper](https://arxiv.org/abs/2306.05685). What this project adds is small: a paired comparison between two judge versions with a "not enough data" answer, wired to CI, and a page where the visitor causes the bias.

## Deployment

`wrangler.jsonc` serves `dist/` as static assets on Cloudflare Workers. There is no Worker code, no secret and no model call.

## Licence

Code: MIT. Data: see [DATA.md](DATA.md).
