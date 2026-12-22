import { say } from './i18n.ts';

export const modelName = (name: string): string => (name.startsWith('granite') ? 'Granite 4 micro' : 'Qwen 3.5 4B');

/** How a visitor reads the name of a judge version. */
export function judgeName(name: string): string {
  const v = name.split('-')[1]!;
  const how: Record<string, string> = {
    v1: say('sans justification', 'without reasons'),
    v2: say('avec justification', 'with reasons'),
    v3: say('lecture dans les deux ordres', 'reading both orders'),
  };
  return `${modelName(name)}, ${how[v] ?? v}`;
}
