import type { GateNumbers, Policy } from './types.ts';

/** Share of equal labels. */
export function agreement(a: readonly string[], b: readonly string[]): number {
  return a.filter((x, i) => x === b[i]).length / a.length;
}

/** Cohen's kappa, same definition as juge.stats.kappa in Python (a shared fixture checks both). */
export function kappa(a: readonly string[], b: readonly string[]): number {
  const share = (list: readonly string[], label: string) => list.filter((x) => x === label).length / list.length;
  const chance = [...new Set([...a, ...b])].reduce((sum, label) => sum + share(a, label) * share(b, label), 0);
  return chance === 1 ? 1 : (agreement(a, b) - chance) / (1 - chance);
}

export type Refusal = 'worse' | 'unsure' | 'kappa' | 'order';

/** The rule of src/juge/gate.py. The numbers come from Python, only the thresholds move in the browser. */
export function refusals(g: GateNumbers, policy: Policy): Refusal[] {
  const out: Refusal[] = [];
  if (g.p_value < policy.alpha && g.table.only_old > g.table.only_new) out.push('worse');
  else if (g.difference_low < -policy.max_loss) out.push('unsure');
  if (g.kappa_new_low < policy.min_kappa_low) out.push('kappa');
  if (g.changed > policy.max_changed) out.push('order');
  return out;
}
