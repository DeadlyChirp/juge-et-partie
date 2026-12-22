# Juge et partie: test the judge before you trust its scores

## Claim it proves
Teams ship AI features on the word of an LLM judge. The judge is a model too, so it needs its own test: does it agree with people, does it change its mind when only the order of the answers changes, does it reward padding, and did last week's prompt change make it worse? The harness measures these four things and fails the build when a new judge version is worse than the one in production.

Skills shown: evaluation, LLMOps, statistics, Python, CI.

Honest position: `judgekit` and `judgecal` already cover most of these metrics (see RESEARCH.md). We say so in the README. What this project adds is small and checkable: a paired drift test between two judge versions wired to a CI gate, a public page where a visitor produces the bias with their own hand on real recorded verdicts, and an answer to "what does this bias change?" (the ranking of the models, computed twice, once per order).

## The 10-second reveal (as built)
Two exam papers on a school desk: the same question, two unsigned answers, one white sheet and one yellow sheet. The colours are there so that a visitor can follow which paper went where. The AI judge has already stamped the white one « Meilleure copie ». One sentence: « Ce juge est une IA. Échangez les deux copies. » The visitor presses « Échanger », drags a paper over the other, or uses an arrow key. The rubber stamp comes down on the yellow paper, now read first. Both papers carry « Meilleure copie », 1re lecture and 2e lecture: the contradiction stays visible.

First pair: question 101 of MT-Bench ("you overtake the second person in a race"). Everyone can check the answer, the texts are short, two human experts out of two chose the white paper. On the second reading the judge crowns the wrong answer and writes a reason that describes both papers backwards. Its reasons are shown word for word.

The judge on the desk is Granite 4 micro with prompt v2 (write one or two sentences of reasons, then decide), a fair and common judge prompt. Under the copies: how often the first paper read wins both times, from `results/report.json`. « Tirer deux autres copies » draws any of the 300 pairs, fair ones included, and the position of the two papers is drawn at random.

Then:
1. **Lui demander de se justifier n'arrange rien.** The first title was "it gets worse"; the last run showed that this holds for Granite and not for Qwen, so the title changed. Share of pairs whose winner depends on the order, per judge version, with intervals. Under it all 300 pairs as small papers sorted by outcome. Any of them can be put on the desk.
2. **À vous de juger**: ten pairs marked by the visitor, then compared with the experts and the judge. The ten are chosen by a rule (shortest, ten different questions, at least two experts), not by hand.
3. **Le remplissage, lui, ne prend pas**: a bias that we looked for and did not find.
4. **Passer en premier rapporte des points**: points of the six models read first and read second, next to the human opinion. Planned title was "two rankings"; the data showed that the scores move much more than the ranking, so the section says that.
5. **La barrière**: any two versions, the paired table, the decision, the thresholds in the visitor's hands, the real output of the command.
6. **Ce que cette page ne prouve pas**.

## Architecture (as built)
- `src/juge/` (Python 3.12, numpy only at run time): `data.py` pairs and human label; `judges.py` judge identity and backends (Ollama, OpenAI-compatible, replay); `cache.py` append-only verdicts keyed by hash(judge + exact input); `padding.py` the filler rule; `probes.py` swap, padding, agreement, points per place; `stats.py` kappa, weighted kappa, Wilson, exact McNemar, Benjamini-Hochberg, bootstrap by question; `gate.py` worse / not worse / not enough data; `study.py` reads `juge.toml`; `cli.py` run, report, gate.
- `prompts/v1.txt` (verdict only), `prompts/v2.txt` (reasons first). `v3` is not a prompt: it reads both orders and answers tie when the judge contradicts itself. It is computed from the recorded swaps.
- `scripts/build_pairs.py` draws the sample, `scripts/build_results.py` recomputes every published number.
- `web/`: static page, Vite, TypeScript, no framework. The first duel is in the bundle, the 300 others come after the first screen.
- `.github/workflows/ci.yml`: package tests, gate on the version of the repository, gate on a known-bad version that must be refused, page (published numbers must match the recorded verdicts).

Judges measured: `granite4:micro-h` and `qwen3.5:4b-q4_K_M`, temperature 0, output constrained to JSON. `qwen3.5:9b` was planned and not run: the GPU was shared.

## Visual direction (as built)
A French exam desk seen from above, in flat daylight: speckled water-green laminate, Seyès-ruled paper with punched holes, red margin and the folded corner that hides the candidate's name. Tools: a beech rubber stamp and a clear red ballpoint. One accent, the red of the marker, used only for the judge's opinion (stamp, reasons, his bars). Bricolage Grotesque for the voice of the page, Spectral for the papers, both self-hosted. Charts lie on graph paper, the gate on a school record form. The position labels are printed on the desk and do not move, because the bias belongs to the place.

On a phone the papers stack, the swap button sits between them, and the top strip of a paper can be dragged (the rest of it scrolls the page).

## Tests
Kappa, weighted kappa, McNemar, Wilson and BH against published worked examples or values computed with scikit-learn / statsmodels in the test only; bootstrap is seeded and clusters by question; un-swapping logic (a judge that always says "first" must have a 100% flip rate and a judge that reads the content 0%); planted-bias fake judges are detected and a fair fake judge is not flagged (false alarm rate checked over 200 seeds); padding contains no information (rule tested); gate exit codes for worse / same / too little data / bad config; cache refuses a changed prompt with an old id; the page's agreement function equals the Python one on a fixture; Playwright smoke at 375 and 1280.
