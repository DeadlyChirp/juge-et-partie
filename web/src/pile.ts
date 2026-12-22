import { allDuels, readable, version } from './data.ts';
import { deskIndex, deskVersion, layDown } from './desk.ts';
import { h } from './dom.ts';
import { num, pct, say } from './i18n.ts';
import { judgeName } from './names.ts';
import type { Duel, Kind } from './types.ts';

const ORDER: Kind[] = ['first', 'second', 'tie', 'invalid', 'held'];

const label = (k: Kind): string => ({
  first: say('La première copie lue gagne les deux fois', 'The first paper read wins both times'),
  second: say('La seconde copie lue gagne les deux fois', 'The second paper read wins both times'),
  tie: say('Ex æquo dans un ordre, une gagnante dans l’autre', 'A tie in one order, a winner in the other'),
  invalid: say('Au moins une réponse illisible', 'At least one unreadable answer'),
  held: say('Même verdict dans les deux ordres', 'Same verdict in both orders'),
})[k];

/** All duels as small papers, sorted by what the judge did. Any of them can be put on the desk. */
export function pile(): HTMLElement {
  let chosen = deskVersion();
  const heap = h('div', { class: 'heap' });

  const draw = (duels: Duel[]): void => {
    heap.replaceChildren(...ORDER.flatMap((kind) => {
      const members = duels.map((d, i) => ({ d, i })).filter(({ d }) => d.reads[chosen]!.kind === kind);
      if (!members.length) return [];
      const minis = members.map(({ d, i }, j) => h('button', {
        type: 'button', class: `mini mini-${kind}${i === deskIndex() ? ' is-on' : ''}`, tabindex: j === 0 ? 0 : -1,
        'aria-label': say(`Duel ${i + 1} : ${d.a.model} contre ${d.b.model}`, `Duel ${i + 1}: ${d.a.model} against ${d.b.model}`),
        title: d.question.slice(0, 110), onClick: () => layDown(i, d, chosen),
      }));
      return [h('div', { class: 'heap-group', role: 'group', 'aria-label': label(kind), onKeydown: walk },
        h('p', { class: 'heap-label' }, h('b', {}, num(members.length)), ' ', label(kind)),
        h('div', { class: 'heap-papers' }, ...minis))];
    }));
  };
  const load = (): void => {
    heap.setAttribute('aria-busy', 'true');
    allDuels().then(draw, () => {
      heap.replaceChildren(h('p', {}, say('Les duels n’ont pas pu être chargés. ', 'The duels could not be loaded. ')),
        h('button', { type: 'button', class: 'button', onClick: load }, say('Réessayer', 'Try again')));
    }).finally(() => heap.removeAttribute('aria-busy'));
  };

  const rows = readable.map((name) => {
    const { changed } = version(name).swap!;
    return h('label', { class: 'choice' },
      h('input', { type: 'radio', name: 'judge', value: name, checked: name === chosen, onChange: () => { chosen = name; load(); } }),
      h('span', { class: 'choice-name' }, judgeName(name)),
      h('span', { class: 'bar', 'aria-hidden': 'true' },
        h('i', { style: `width:${100 * changed.rate}%` }),
        h('em', { style: `left:${100 * changed.low}%;width:${100 * (changed.high - changed.low)}%` })),
      h('span', { class: 'choice-value' }, h('b', {}, pct(changed.rate)), ' ',
        h('small', {}, say(`${num(100 * changed.low)} à ${pct(changed.high)}`, `${num(100 * changed.low)} to ${pct(changed.high)}`))));
  });

  const direct = version('granite-v1').swap!.changed;
  const explains = version('granite-v2').swap!.changed;
  const same = { v1: version('granite-v1').agreement.agree.rate, v2: version('granite-v2').agreement.agree.rate };
  load();
  return h('section', { class: 'part' },
    h('h2', {}, say('On lui demande de se justifier. C’est pire.', 'Asked to give its reasons, it gets worse.')),
    h('p', { class: 'intro' }, say(
      `Part des duels où le verdict dépend de l’ordre des copies. Granite passe de ${pct(direct.rate)} à ${pct(explains.rate)} quand la consigne lui demande d’écrire d’abord une ou deux phrases de justification. Les deux consignes lui disent pourtant que l’ordre ne doit pas compter. Son accord avec les humains, lui, bouge à peine (${pct(same.v1)}, puis ${pct(same.v2)}) : en ne regardant que lui, on ne verrait rien.`,
      `Share of duels where the verdict depends on the order of the papers. Granite goes from ${pct(direct.rate)} to ${pct(explains.rate)} when the prompt asks for one or two sentences of reasons first. Both prompts tell it that the order must not matter. Its agreement with people hardly moves (${pct(same.v1)}, then ${pct(same.v2)}): looking only at that, you would see nothing.`)),
    h('fieldset', { class: 'choices' }, h('legend', {}, say('Choisissez un juge (trait fin : intervalle à 95 %)', 'Pick a judge (thin line: 95% interval)')), ...rows),
    h('p', { class: 'heap-help' }, say(`Voici ses ${num(explains.n)} duels. Touchez une petite copie pour la poser sur le bureau.`, `Here are its ${num(explains.n)} duels. Touch a small paper to put it on the desk.`)),
    heap);
}

/** Arrow keys walk through one group, so that 300 papers do not need 300 presses on Tab. */
function walk(e: KeyboardEvent): void {
  const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
  if (!step) return;
  const all = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('.mini')];
  const next = all[all.indexOf(document.activeElement as HTMLElement) + step];
  if (!next) return;
  e.preventDefault();
  all.forEach((b) => { b.tabIndex = -1; });
  next.tabIndex = 0;
  next.focus();
}
