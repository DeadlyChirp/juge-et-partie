import { readable, reveal, version } from './data.ts';
import { h } from './dom.ts';
import { num, pct, say } from './i18n.ts';
import { judgeName } from './names.ts';

/** Average points of each model, when its paper is read first and when it is read second. */
export function ranking(): HTMLElement {
  const box = h('div');
  const finding = h('p', { class: 'takeaway' });
  const draw = (name: string): void => {
    const rows = version(name).ranking!;
    const best = rows[0]!; // The rows are sorted by the human opinion.
    const lowest = rows.filter((r) => r !== best && r.first > best.second).at(-1);
    const sameOrder = rows.every((r) => r.first_rank === r.second_rank);
    const dot = (cls: string, x: number) => h('i', { class: `dot ${cls}`, style: `left:${100 * x}%` });
    const key = (cls: string, text: string) => h('li', {}, h('i', { class: cls }), text);
    finding.replaceChildren(
        lowest ? h('b', {}, say(
          `${lowest.model} lu en premier (${pct(lowest.first)}) fait mieux que ${best.model} lu en second (${pct(best.second)}). `,
          `${lowest.model} read first (${pct(lowest.first)}) scores higher than ${best.model} read second (${pct(best.second)}). `)) : '',
        sameOrder ? say('Le classement des six reste pourtant le même dans les deux cas : en ne regardant que lui, on ne verrait rien.', 'Yet the ranking of the six stays the same in both cases: looking only at the ranking, you would see nothing.')
          : say('Le classement des six change aussi d’un cas à l’autre.', 'The ranking of the six also changes from one case to the other.'));
    box.replaceChildren(
      h('div', { class: 'graph' },
        ...rows.map((r) => h('div', { class: 'graph-row' }, h('span', { class: 'graph-name' }, r.model),
          h('div', { class: 'graph-track', role: 'img', 'aria-label': say(
            `lu en premier ${pct(r.first)}, lu en second ${pct(r.second)}, humains ${pct(r.human)}`,
            `read first ${pct(r.first)}, read second ${pct(r.second)}, people ${pct(r.human)}`) },
            h('u', { style: `left:${100 * Math.min(r.first, r.second)}%;width:${100 * Math.abs(r.first - r.second)}%` }),
            dot('dot-human', r.human), dot('dot-second', r.second), dot('dot-first', r.first)))),
        h('div', { class: 'graph-axis', 'aria-hidden': 'true' }, ...[0, 25, 50, 75, 100].map((t) => h('span', { style: `left:${t}%` }, t === 100 ? pct(1) : num(t))))),
      h('ul', { class: 'legend' }, key('dot-first', say('juge, copie lue en premier', 'judge, paper read first')),
        key('dot-second', say('juge, copie lue en second', 'judge, paper read second')), key('dot-human', say('experts humains', 'human experts'))));
  };
  draw(reveal.version);
  return h('section', { class: 'part' }, h('div', { class: 'split' }, h('div', {},
    h('h2', {}, say('Passer en premier rapporte des points', 'Going first earns points')),
    h('p', { class: 'intro' }, say(
      'On compare souvent une nouvelle version à l’ancienne, toujours dans le même ordre. Voici ce que l’ordre fait aux six modèles du jeu de données. L’échelle est la part de points gagnés : 1 par victoire, 0,5 par ex æquo.',
      'Teams often compare a new version with the old one, always in the same order. This is what the order does to the six models of the dataset. The scale is the share of points won: 1 for a win, 0.5 for a tie.'))),
    h('div', {}, h('label', { class: 'field' }, say('Juge', 'Judge'), ' ', h('select', { onChange: (e: Event) => draw((e.target as HTMLSelectElement).value) },
      ...readable.map((n) => h('option', { value: n, selected: n === reveal.version }, judgeName(n))))), finding)),
    box);
}
