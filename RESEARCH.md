# Juge et partie: prior art and facts (2026-12-22)

Method: ~20 fetches/searches. "Not verified" = page did not state it; check before shipping.

## 1. What exists
| Tool | Licence | Tests the judge? | CI gate? |
|---|---|---|---|
| MT-Bench / FastChat https://github.com/lm-sys/FastChat | Apache-2.0 (verified, /blob/main/LICENSE) | Paper measured position/verbosity/self bias once; repo is a benchmark, not a reusable audit | No |
| JudgeBench https://github.com/ScalerLab/JudgeBench | Not stated on page | Benchmark of judges on 620 hard pairs, runs each pair in both orders by default; no bias metrics listed | No |
| RewardBench (AI2) https://github.com/allenai/reward-bench | Not verified | Leaderboard for reward models | No |
| CALM "Justice or Prejudice" https://arxiv.org/abs/2410.02736 , site https://llm-judge-bias.github.io/ | Not verified | Yes: 12 bias types by automated injection (ICLR 2025) | No |
| Judge's Verdict https://arxiv.org/abs/2510.09738 | Paper (CC licence not verified) | Yes: agreement with humans, kappa, "human-likeness" z-score, 54 judges; human-human kappa 0.801 | No |
| Prometheus 2 https://arxiv.org/abs/2405.01535 | Not verified | It is a judge model, not an auditor | No |
| promptfoo https://github.com/promptfoo/promptfoo | MIT (verified) | README does not mention judge testing or human-label agreement | CI/CD integration advertised; thresholds not verified |
| DeepEval https://github.com/confident-ai/deepeval , Ragas https://github.com/explodinggradients/ragas | Not verified | Use judges as metrics; not an audit of the judge (not verified on page) | DeepEval advertises CI use (not verified) |
| judgy https://pypi.org/project/judgy/ (repo ai-evals-course/judgy) | Not verified | Corrects a success rate using judge TPR/TNR with bootstrap CI; not bias probes | No |
| **judgekit** https://github.com/mohammadi-hadi/judgekit | MIT (verified) | Yes: kappa/rho/exact agreement, position, verbosity, self-preference, swap flip rate, calibration, bootstrap CIs | Yes: `--fail-on-flags` exit code. McNemar not mentioned. No web demo |
| **judgecal** https://pypi.org/project/judgecal/ | Not verified | Yes: 5 bias probes, clustered bootstrap CI, McNemar, BH-FDR, power/MDE, planted-bias mock judge | Yes: `judgecal validate` for CI |
| Braintrust / LangSmith / Arize align evals | Hosted products | Not fetched; no claim made | Not fetched |
| "How to Correctly Report LLM-as-a-Judge Evaluations" https://arxiv.org/abs/2511.21140 (code github.com/UW-Madison-Lee-Lab/LLM-judge-reporting) | Not verified | Bias-corrected estimate + CI from calibration set | No |

WARNING: judgekit and judgecal already cover most of the stats and CI-gate list. "First tool that does X" is NOT claimable.
Recent evidence that some old biases fade: a 2026 study reports position bias negligible on tested current models, style bias dominant (https://arxiv.org/pdf/2604.23178); another found high test-retest reliability can coexist with severe position bias (https://arxiv.org/pdf/2606.19544). So the harness must measure, not assume.

## 2. Honest difference
Existing audits (judgekit, judgecal) are libraries for researchers; none we found ships a public, interactive page where a visitor feels the flip, using recorded real verdicts. Our claim: judge drift between model/prompt versions as a paired test (McNemar) plus a CI gate, and a French human-labelled set, shown with a live "swap and watch it change its mind" demo. Do not claim novelty of the metrics.

## 3. Datasets with human pairwise labels
- **lmsys/mt_bench_human_judgments**: CC-BY-4.0, 3.36k `human` + 2.4k `gpt4_pair` rows, 1.39 MB, cols question_id, model_a/b, winner, judge, conversation_a/b, turn. Files: https://huggingface.co/datasets/lmsys/mt_bench_human_judgments/tree/main ; parquet: https://huggingface.co/datasets/lmsys/mt_bench_human_judgments/tree/refs%2Fconvert%2Fparquet/default (exact filenames not verified).
- **lmarena-ai/arena-human-preference-55k**: card says apache-2.0, 57,477 rows, cols prompt, response_a/b, winner_model_a/b/tie. https://huggingface.co/datasets/lmarena-ai/arena-human-preference-55k (parquet branch: .../tree/refs%2Fconvert%2Fparquet/default). Caveat: user prompts are real people's text; check upstream terms before showing excerpts.
- **nvidia/HelpSteer3** (preference subset): CC-BY-4.0, 40.5k rows, `overall_preference` -3..3 with up to 3 annotators; 28 language values, French not confirmed on page. https://huggingface.co/datasets/nvidia/HelpSteer3
- **French: compar:IA (Ministère de la Culture)**: Etalab 2.0 (open licence, third-party-claims caveat on model outputs), mostly French. `comparia-votes` (150k+ votes; cols include model_a_name, model_b_name, chosen_model_name, both_equal, conversation_a/b, opening_msg) https://huggingface.co/datasets/ministere-culture/comparia-votes ; `comparia-reactions` (80k+ message reactions) https://huggingface.co/datasets/ministere-culture/comparia-reactions ; `comparia-conversations` has no vote field https://huggingface.co/datasets/ministere-culture/comparia-conversations . **All three are gated: HF login + accepting conditions needed, so no anonymous direct URL.** Check the conditions before redistributing excerpts on a public page; Etalab 2.0 allows reuse with attribution.

Recommendation: English = `lmsys/mt_bench_human_judgments` (CC-BY-4.0, tiny, has human-human protocol and GPT-4 verdicts to compare). French = `ministere-culture/comparia-votes` (best fit; user must accept the gate with their own HF account; I did not).

## 4. Statistics
- Human-human agreement, MT-Bench (https://arxiv.org/html/2306.05685, Table 5): 63% (turn 1) and 67% (turn 2) with ties (random 33%); 81% and 82% without ties (random 50%). GPT-4 pair vs human: 66% with ties, 85% without.
- Position bias, default prompt (same paper, Table 2): consistency GPT-4 65.0%, GPT-3.5 46.2%, Claude-v1 23.8%; Claude biased toward first answer 75%. Verbosity "repetitive list" attack failure: Claude-v1 91.3%, GPT-3.5 91.3%, GPT-4 8.7% (Table 3).
- Chance-corrected agreement is needed because raw agreement overstates ability (exact-match exceeded kappa by ~34-41 points on MT-Bench in https://arxiv.org/pdf/2606.19544). Judge's Verdict uses Cohen's kappa; human baseline 0.801 (https://arxiv.org/abs/2510.09738).
- Recommendation (my judgement, standard methods, pages NOT fetched): pairwise with ties = 3 classes {A, B, tie}; use Cohen's kappa, and weighted kappa (tie between A and B) since ties are ordinal; Krippendorff's alpha if >2 raters. Report the S1 (with ties) and S2 (without ties) agreement like MT-Bench. sklearn: https://scikit-learn.org/stable/modules/generated/sklearn.metrics.cohen_kappa_score.html
- Kappa CI: percentile or BCa bootstrap resampling items (cluster by question/prompt, not by row, since rows share prompts); scipy: https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.bootstrap.html . judgecal also uses clustered bootstrap (https://pypi.org/project/judgecal/).
- Paired drift between judge versions: McNemar on per-item correct/incorrect (vs human) for the two versions, exact binomial test on discordant pairs when n discordant < 25; statsmodels: https://www.statsmodels.org/stable/generated/statsmodels.stats.contingency_tables.mcnemar.html . For flip rate under swap, same paired design. Correct for multiple probes with BH-FDR (as judgecal does).
- Pick CI-gate threshold on the CI lower bound of kappa and a minimum detectable effect, not the point estimate.
