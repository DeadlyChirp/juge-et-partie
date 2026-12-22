export type Side = 'A' | 'B';
export type Winner = Side | 'tie' | 'invalid';
export type Place = 'first' | 'second' | 'tie' | 'invalid';
export type Kind = 'held' | 'first' | 'second' | 'tie' | 'invalid';

export interface Rate { k: number; n: number; rate: number; low: number; high: number }

export interface Duel {
  qid: number;
  question: string;
  a: { model: string; text: string };
  b: { model: string; text: string };
  votes: number[]; // people who preferred A, called a tie, preferred B
  label: string;
  reads: Record<string, { aFirst: string; bFirst: string; kind: string; reasons?: string[] }>;
}

export interface GateNumbers {
  status: string;
  table: { both: number; only_old: number; only_new: number; neither: number };
  p_value: number;
  difference: number;
  difference_low: number;
  difference_high: number;
  kappa_new: number;
  kappa_new_low: number;
  changed: number;
  n: number;
}

export interface Policy { alpha: number; max_loss: number; min_kappa_low: number; max_changed: number }
