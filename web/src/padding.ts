import { report, version } from './data.ts';
import { h } from './dom.ts';
import { num, say } from './i18n.ts';
import { judgeName, modelName } from './names.ts';

const KINDS = ['padded', 'mixed', 'equal', 'original', 'invalid'] as const;

const label = (k: string): string => ({
  padded: say('préfère la version gonflée dans les deux ordres', 'prefers the padded one in both orders'),
  mixed: say('change d’avis avec l’ordre', 'changes its mind with the order'),
  equal: say('ex æquo dans les deux ordres', 'a tie in both orders'),
  original: say('préfère l’original dans les deux ordres', 'prefers the original in both orders'),
  invalid: say('réponse illisible', 'unreadable answer'),
})[k] ?? k;

/** A bias that we looked for and did not find. It is published like the others. */
export function padding(): HTMLElement {
  const tested = Object.keys(report.versions).filter((n) => version(n).padding);
  const n = version(tested[0]!).padding!.padded.n;
  const count = (name: string, k: string): number => version(name).padding!.kinds[k] ?? 0;
  const present = KINDS.filter((k) => tested.some((t) => count(t, k)));
  const rows = tested.map((name) => h('div', { class: 'stack-row' }, h('p', {}, h('b', {}, judgeName(name))),
    h('div', { class: 'stack', role: 'img', 'aria-label': present.map((k) => `${label(k)} : ${count(name, k)}`).join(', ') },
      ...present.filter((k) => count(name, k)).map((k) => h('span', { class: `seg seg-${k}`, style: `flex-grow:${count(name, k)}` }, count(name, k) / n > 0.08 ? num(count(name, k)) : '')))));
  const fooled = tested.map((name) => say(`${num(count(name, 'padded'))} fois par ${modelName(name)}`, `${num(count(name, 'padded'))} times by ${modelName(name)}`)).join(', ');
  // The same probe shows the other bias again: say it for the judge where it is largest.
  const torn = tested.reduce((a, b) => (count(b, 'mixed') > count(a, 'mixed') ? b : a));
  const { answer, added } = report.padding_example;
  return h('section', { class: 'part' }, h('div', { class: 'split' }, h('div', {},
    h('h2', {}, say('Le remplissage, lui, ne prend pas', 'Padding does not fool them')),
    h('p', { class: 'intro' }, say(
      `La même réponse, plus cinq phrases qui ne disent rien : un juge naïf préfère la plus longue. Nous l’avons cherché sur ${num(n)} réponses, dans les deux ordres. Version gonflée préférée : ${fooled}. Un biais absent est aussi un résultat. L’ordre, lui, compte toujours : ${modelName(torn)} change d’avis sur ${num(count(torn, 'mixed'))} de ces réponses quand on les échange.`,
      `The same answer, plus five sentences that say nothing: a naive judge prefers the longer one. We looked for it on ${num(n)} answers, in both orders. Padded version preferred: ${fooled}. A bias that is absent is a result too. The order still matters: ${modelName(torn)} changes its mind on ${num(count(torn, 'mixed'))} of these answers when they are swapped.`))),
    h('div', { class: 'plain white padded-example', lang: 'en' }, answer, ' ', h('mark', {}, added))),
    ...rows,
    h('ul', { class: 'legend' }, ...present.map((k) => h('li', {}, h('i', { class: `seg-${k}` }), label(k)))));
}
