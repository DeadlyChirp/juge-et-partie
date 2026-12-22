import reportJson from '../../results/report.json';
import gatesJson from '../../results/gates.json';
import revealJson from '../../results/reveal.json';
import questionsFr from './questions.fr.json';
import type { Duel, GateNumbers, Policy, Rate } from './types.ts';

export interface Version {
  judge: { model: string; prompt: string; temperature: number };
  reads: number;
  agreement: { agree: Rate; kappa: number; kappa_low: number; kappa_high: number };
  swap?: { kinds: Record<string, number>; changed: Rate; place_p_adjusted: number };
  padding?: { kinds: Record<string, number>; padded: Rate; padding_p_adjusted: number };
  ranking?: { model: string; n: number; first: number; second: number; human: number; first_rank: number; second_rank: number; human_rank: number }[];
}

interface Report {
  sample: { pairs_in_dataset: number; too_long: number; max_chars: number; sampled: number; questions: number; votes: number; verdicts_recorded: string };
  policy: Policy & { baseline: string; candidate: string };
  people: { agree: Rate; pairs: number; kappa: number; kappa_low: number; kappa_high: number };
  versions: Record<string, Version>;
  padding_example: { answer: string; added: string };
  gates: Record<string, Record<string, GateNumbers>>;
}

export const report = reportJson as unknown as Report;
export const gateRuns = gatesJson;
export const reveal = revealJson as unknown as { version: string; first: number; firstDuel: Duel; ten: number[] };

export const version = (name: string): Version => {
  const v = report.versions[name];
  if (!v) throw new Error(`no results for ${name}`);
  return v;
};

/** Versions that read each pair once: the ones whose two readings can be replayed on the desk. */
export const readable = Object.keys(report.versions).filter((n) => version(n).reads === 1);

let loading: Promise<Duel[]> | undefined;
/** The 300 duels with their full texts. Too heavy for the first screen, so they come after it. */
export function allDuels(): Promise<Duel[]> {
  loading ??= fetch('/duels.json').then((r) => {
    if (!r.ok) throw new Error(`duels.json: ${r.status}`);
    return r.json() as Promise<Duel[]>;
  }).catch((e: unknown) => { loading = undefined; throw e; });
  return loading;
}

export const summaryFr = (qid: number): string => (questionsFr as Record<string, string>)[qid] ?? '';
