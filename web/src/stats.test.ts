import { expect, test } from 'vitest';
import fixture from '../../tests/fixtures/kappa.json';
import report from '../../results/report.json';
import { agreement, kappa, refusals } from './stats.ts';
import type { GateNumbers, Policy } from './types.ts';

test('the page computes the same agreement and kappa as the Python package', () => {
  expect(fixture.length).toBeGreaterThan(3);
  for (const c of fixture) {
    expect(agreement(c.a, c.b)).toBeCloseTo(c.agreement, 12);
    expect(kappa(c.a, c.b)).toBeCloseTo(c.kappa, 12);
  }
});

test('with the thresholds of juge.toml, the page takes the same decision as the command for every pair of versions', () => {
  const policy = report.policy as Policy;
  const gates = Object.values(report.gates as unknown as Record<string, Record<string, GateNumbers & { exit_code: number }>>);
  const decisions = gates.flatMap((row) => Object.values(row)).map((g) => [refusals(g, policy).length > 0 ? 1 : 0, g.exit_code]);
  expect(decisions.some(([, code]) => code === 0) && decisions.some(([, code]) => code === 1)).toBe(true);
  for (const [page, command] of decisions) expect(page).toBe(command);
});
