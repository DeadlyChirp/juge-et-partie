import { allDuels, readable, version, type Version } from './data.ts';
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
    const { changed, kinds } = version(name).swap!;
    return h('label', { class: 'choice' },
      h('input', { type: 'radio', name: 'judge', value: name, checked: name === chosen, onChange: () => { chosen = name; load(); } }),
      h('span', { class: 'choice-name' }, judgeName(name)),
      h('span', { class: 'bar', 'aria-hidden': 'true' },
        h('i', { style: `width:${100 * changed.rate}%` }),
        h('em', { style: `left:${100 * changed.low}%;width:${100 * (changed.high - changed.low)}%` })),
      h('span', { class: 'choice-value' }, h('b', {}, pct(changed.rate)), ' ',
        h('small', {}, say(`${num(100 * changed.low)} à ${pct(changed.high)}`, `${num(100 * changed.low)} to ${pct(changed.high)}`)),
        h('small', { class: 'sum' }, say(
          `${kinds.first} + ${kinds.second} + ${kinds.tie} + ${kinds.invalid} = ${changed.k} sur ${changed.n}`,
          `${kinds.first} + ${kinds.second} + ${kinds.tie} + ${kinds.invalid} = ${changed.k} of ${changed.n}`))));
  });

  const [g1, g2, q1, q2] = ['granite-v1', 'granite-v2', 'qwen-v1', 'qwen-v2'].map((n) => version(n)) as [Version, Version, Version, Version];
  const share = (v: Version): string => pct(v.swap!.changed.rate);
  const same = (v: Version): string => pct(v.agreement.agree.rate);
  const won = (v: Version, place: 'first' | 'second'): string => num(v.swap!.kinds[place]!);
  load();
  return h('section', { class: 'part' },
    h('div', { class: 'split' },
      h('div', {},
        h('h2', {}, say('Lui demander de se justifier n’arrange rien', 'Asking for reasons does not help')),
        h('p', { class: 'intro' }, say(
          `Écrire une ou deux phrases avant de trancher : un conseil courant. Chez Granite, la part des duels où l’ordre décide passe de ${share(g1)} à ${share(g2)}. Son accord avec les humains bouge à peine (${same(g1)}, puis ${same(g2)}) : en ne regardant que lui, on ne verrait rien.`,
          `Write one or two sentences before you decide: common advice. With Granite, the share of duels decided by the order goes from ${share(g1)} to ${share(g2)}. Its agreement with people hardly moves (${same(g1)}, then ${same(g2)}): looking only at that, you would see nothing.`))),
      h('p', { class: 'intro' }, say(
        `Chez Qwen, la part change peu (${share(q1)}, puis ${share(q2)}), mais la place préférée s’inverse : sans justification, la seconde gagne plus souvent les deux fois (${won(q1, 'second')} contre ${won(q1, 'first')}), avec, c’est la première (${won(q2, 'first')} contre ${won(q2, 'second')}). Les deux consignes disent pourtant que l’ordre ne doit pas compter.`,
        `With Qwen the share changes little (${share(q1)}, then ${share(q2)}), but the favourite place flips: without reasons the second one wins both times more often (${won(q1, 'second')} against ${won(q1, 'first')}), with reasons it is the first (${won(q2, 'first')} against ${won(q2, 'second')}). Yet both prompts say that the order must not matter.`))),
    h('fieldset', { class: 'choices' }, h('legend', {}, say('Part des duels où l’ordre décide : le gagnant change quand on échange les deux copies, ou une réponse devient illisible. Sous chaque part, le compte : la première place gagne dans les deux ordres + la seconde gagne dans les deux ordres + ex æquo + réponses illisibles. Choisissez un juge (trait fin : intervalle à 95 %).', 'Share of duels decided by the order: the winner changes when the two papers swap places, or an answer becomes unreadable. Under each share, the count: first place wins in both orders + second place wins in both orders + tie + unreadable answers. Pick a judge (thin line: 95% interval).')), ...rows),
    h('p', { class: 'heap-help' }, say(`Voici ses ${num(g2.swap!.changed.n)} duels. Touchez une petite copie pour la poser sur le bureau.`, `Here are its ${num(g2.swap!.changed.n)} duels. Touch a small paper to put it on the desk.`)),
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
