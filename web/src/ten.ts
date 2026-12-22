import { allDuels, report, reveal, summaryFr, version } from './data.ts';
import { h } from './dom.ts';
import { getLang, num, pct, say } from './i18n.ts';
import { judgeName } from './names.ts';
import { agreement, kappa } from './stats.ts';
import type { Duel } from './types.ts';

const answers: string[] = [];

/** One reading of the judge, white paper first: what production would get. */
const judgeSays = (d: Duel): string => {
  const place = d.reads[reveal.version]!.aFirst;
  return place === 'first' ? 'A' : place === 'second' ? 'B' : place;
};

const paperOf = (side: string): string =>
  side === 'A' ? say('blanche', 'white') : side === 'B' ? say('jaune', 'yellow') : side === 'tie' ? say('ex æquo', 'tie') : say('illisible', 'unreadable');

/** The visitor marks ten pairs, then sees where people, the judge and themselves agree. Nothing leaves the browser. */
export function ten(): HTMLElement {
  const box = h('div', { class: 'ten' });
  const start = (): void => {
    allDuels().then((duels) => step(box, reveal.ten.map((i) => duels[i]!)), () => {
      box.replaceChildren(h('p', {}, say('Les copies n’ont pas pu être chargées. Vérifiez la connexion.', 'The papers could not be loaded. Check your connection.')),
        h('button', { type: 'button', class: 'button', onClick: start }, say('Réessayer', 'Try again')));
    });
  };
  start();
  return h('section', { class: 'part' },
    h('h2', {}, say('À vous de juger, sans voir le juge', 'Your turn, without seeing the judge')),
    h('p', { class: 'intro' }, say(
      'Dix paires courtes, déjà notées par des experts humains. Dites laquelle répond le mieux, ou « ex æquo » si elles se valent, même dans l’erreur. À la fin, vous comparez vos choix aux leurs et à ceux du juge.',
      'Ten short pairs that human experts already marked. Say which one answers best, or “tie” if they are as good, or as wrong, as each other. At the end, compare your choices with theirs and with the judge’s.')),
    box);
}

function step(box: HTMLElement, duels: Duel[]): void {
  const i = answers.length;
  const d = duels[i];
  if (!d) { result(box, duels); return; }
  const choose = (side: string) => () => {
    answers.push(side);
    step(box, duels);
    box.querySelector<HTMLElement>('[tabindex="-1"]')?.focus({ preventScroll: true });
  };
  const paper = (color: string, text: string) => h('div', { class: `plain ${color}`, lang: 'en' }, text);
  const pick = (color: string, side: string, text: string) => h('button', { type: 'button', class: `pick ${color}`, onClick: choose(side) }, text);
  box.replaceChildren(
    h('p', { class: 'ten-head', tabindex: -1 }, h('b', {}, say(`Paire ${i + 1} sur ${duels.length}`, `Pair ${i + 1} of ${duels.length}`))),
    getLang() === 'fr' ? h('p', { class: 'subject-short' }, say(summaryFr(d.qid), '')) : '',
    h('p', { class: 'ten-question', lang: 'en' }, d.question),
    h('div', { class: 'ten-pair' }, paper('white', d.a.text), paper('yellow', d.b.text)),
    h('div', { class: 'ten-buttons', role: 'group', 'aria-label': say('Votre choix', 'Your choice') },
      pick('white', 'A', say('La blanche', 'White')), pick('', 'tie', say('Ex æquo', 'Tie')), pick('yellow', 'B', say('La jaune', 'Yellow'))));
}

function result(box: HTMLElement, duels: Duel[]): void {
  const people = duels.map((d) => d.label);
  const judge = duels.map(judgeSays);
  const n = duels.length;
  const everywhere = version(reveal.version).agreement.agree;
  const same = (list: string[]) => Math.round(agreement(list, people) * n);
  const cell = (side: string, truth: string) => h('td', { class: side === truth ? '' : 'is-off' }, h('i', { class: `chip chip-${side}`, 'aria-hidden': 'true' }), paperOf(side));
  const heads = ['', say('Vous', 'You'), say('Juge', 'Judge'), say('Experts', 'Experts')];
  const again = h('button', { type: 'button', class: 'button', onClick: () => { answers.length = 0; step(box, duels); } }, say('Recommencer', 'Start again'));
  box.replaceChildren(h('div', { class: 'split ten-result' }, h('div', {},
    h('p', { class: 'takeaway', tabindex: -1 }, h('b', {}, say(
      `D’accord avec les experts : vous, ${same(answers)} fois sur ${n}. Le juge, ${same(judge)} fois sur ${n}.`,
      `In agreement with the experts: you, ${same(answers)} times out of ${n}. The judge, ${same(judge)} times out of ${n}.`))),
    h('p', { class: 'intro' }, say(
      `Votre kappa, c’est-à-dire l’accord une fois le hasard retiré : ${num(kappa(answers, people), 2)}. Celui du juge : ${num(kappa(judge, people), 2)}. Le juge est ici ${judgeName(reveal.version)}. Dix paires courtes, c’est un jeu, pas une mesure : sur les ${num(everywhere.n)} paires, il n’est d’accord avec les experts que dans ${pct(everywhere.rate)} des cas. Et deux experts qui notent la même paire ne sont d’accord que dans ${pct(report.people.agree.rate)} des cas : on ne peut pas demander 100 % à un juge.`,
      `Your kappa, agreement once chance is removed: ${num(kappa(answers, people), 2)}. The judge’s: ${num(kappa(judge, people), 2)}. The judge here is ${judgeName(reveal.version)}. Ten short pairs make a game, not a measurement: over all ${num(everywhere.n)} pairs it agrees with the experts in only ${pct(everywhere.rate)} of cases. And two experts who mark the same pair agree in only ${pct(report.people.agree.rate)} of cases: nobody can ask a judge for 100%.`)), again),
    h('table', { class: 'ten-table' },
      h('thead', {}, h('tr', {}, ...heads.map((t) => (t ? h('th', { scope: 'col' }, t) : h('td'))))),
      h('tbody', {}, ...duels.map((_, i) => h('tr', {}, h('th', { scope: 'row' }, String(i + 1)),
        cell(answers[i]!, people[i]!), cell(judge[i]!, people[i]!), cell(people[i]!, people[i]!)))))));
}
