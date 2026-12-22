import { gate } from './gate.ts';
import { notes } from './notes.ts';
import { padding } from './padding.ts';
import { pile } from './pile.ts';
import { ranking } from './ranking.ts';
import { ten } from './ten.ts';

export const below = (): HTMLElement[] => [pile(), ten(), padding(), ranking(), gate(), notes()];
