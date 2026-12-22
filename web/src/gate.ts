import { gateRuns, report } from './data.ts';
import { h } from './dom.ts';
import { getLang, num, pct, say } from './i18n.ts';
import { judgeName } from './names.ts';
import { refusals, type Refusal } from './stats.ts';

const signed = (x: number): string => `${x < 0 ? '−' : '+'}${num(Math.abs(100 * x), 1)}`;
const pValue = (p: number): string => (p < 0.001 ? (getLang() === 'fr' ? 'p < 0,001' : 'p < 0.001') : `p = ${num(p, 3)}`);

/** The rule that decides whether a new judge version may replace the old one, with its thresholds in the visitor's hands. */
export function gate(): HTMLElement {
  const names = Object.keys(report.versions);
  const policy = { ...report.policy };
  let old = gateRuns[0]!.baseline;
  let next = gateRuns[0]!.candidate;
  const sheet = h('div', { class: 'record', 'aria-live': 'polite' });

  const why = (r: Refusal): string => {
    const g = report.gates[old]![next]!;
    return {
      worse: say(`Moins souvent d’accord avec les humains : ${g.table.only_old} paires perdues, ${g.table.only_new} gagnées (McNemar exact, ${pValue(g.p_value)}).`, `Agrees less often with people: ${g.table.only_old} pairs lost, ${g.table.only_new} won (exact McNemar, ${pValue(g.p_value)}).`),
      unsure: say(`Impossible d’exclure une perte de ${num(-100 * g.difference_low, 1)} points : trop peu de données pour l’accepter.`, `A loss of ${num(-100 * g.difference_low, 1)} points cannot be ruled out: not enough data to accept it.`),
      kappa: say(`Hasard retiré, son accord avec les humains pourrait être de ${num(g.kappa_new_low, 2)} : autant tirer à pile ou face.`, `With chance removed, its agreement with people could be ${num(g.kappa_new_low, 2)}: a coin would do as well.`),
      order: say(`Le verdict dépend de l’ordre dans ${pct(g.changed)} des duels.`, `The verdict depends on the order in ${pct(g.changed)} of duels.`),
    }[r];
  };

  const draw = (): void => {
    if (old === next) {
      sheet.replaceChildren(h('p', {}, say('Choisissez deux versions différentes.', 'Pick two different versions.')));
      return;
    }
    const g = report.gates[old]![next]!;
    const reasons = refusals(g, policy);
    const code = reasons.length ? 1 : 0;
    const t = g.table;
    const row = (name: string, a: number, b: number) => h('tr', {}, h('th', { scope: 'row' }, name), h('td', {}, num(a)), h('td', {}, num(b)));
    sheet.replaceChildren(
      h('table', {},
        h('caption', {}, say(`${num(g.n)} paires notées par des humains, jugées par les deux versions. Juste : même avis que les humains.`, `${num(g.n)} pairs marked by people, judged by both versions. Right: same opinion as people.`)),
        h('thead', {}, h('tr', {}, h('td'), h('th', { scope: 'col' }, say('nouveau juste', 'new is right')), h('th', { scope: 'col' }, say('nouveau faux', 'new is wrong')))),
        h('tbody', {}, row(say('ancien juste', 'old is right'), t.both, t.only_old), row(say('ancien faux', 'old is wrong'), t.only_new, t.neither))),
      h('div', { class: 'record-verdict' },
        h('span', { class: `stamp stamp-1${code ? '' : ' is-pass'}` }, h('b', {}, code ? say('Refusé', 'Refused') : say('Admis', 'Accepted')), h('small', {}, say(`code de sortie ${code}`, `exit code ${code}`))),
        h('ul', {}, ...reasons.map((r) => h('li', {}, why(r))), code ? null : h('li', {}, say(
          `Accord avec les humains : ${signed(g.difference)} points (intervalle à 95 % : ${signed(g.difference_low)} à ${signed(g.difference_high)}).`,
          `Agreement with people: ${signed(g.difference)} points (95% interval: ${signed(g.difference_low)} to ${signed(g.difference_high)}).`)))));
  };

  const pick = (text: string, value: string, set: (v: string) => void) => h('label', { class: 'field' }, text, ' ',
    h('select', { onChange: (e: Event) => { set((e.target as HTMLSelectElement).value); draw(); } }, ...names.map((n) => h('option', { value: n, selected: n === value }, judgeName(n)))));
  const slider = (text: string, key: 'max_loss' | 'max_changed', max: number) => {
    const out = h('output', {}, pct(policy[key]));
    const move = (e: Event): void => { policy[key] = Number((e.target as HTMLInputElement).value); out.textContent = pct(policy[key]); draw(); };
    return h('label', { class: 'field' }, h('span', {}, text, ' ', out), h('input', { type: 'range', min: 0, max, step: 0.01, value: policy[key], onInput: move }));
  };
  draw();
  return h('section', { class: 'part' }, 
    h('h2', {}, say('La barrière : ce nouveau juge peut-il remplacer l’ancien ?', 'The gate: may this new judge replace the old one?')),
    h('p', { class: 'intro' }, say(
      'Changer une consigne ou un modèle, c’est changer de juge. Les deux versions notent donc les mêmes copies. La mise en production s’arrête si la nouvelle est pire, ou si l’on ne peut pas le savoir. Bougez les seuils.',
      'A new prompt or a new model makes a new judge. So both versions mark the same papers. The release stops if the new one is worse, or if nobody can tell. Move the thresholds.')),
    h('div', { class: 'controls' },
      pick(say('Ancien', 'Old'), old, (v) => { old = v; }), pick(say('Nouveau', 'New'), next, (v) => { next = v; }),
      slider(say('Perte d’accord acceptée', 'Accepted loss of agreement'), 'max_loss', 0.2),
      slider(say('Duels décidés par l’ordre, au plus', 'Duels decided by the order, at most'), 'max_changed', 1)),
    sheet,
    h('p', { class: 'intro' }, say('Dans la CI, la même règle tourne sur les verdicts enregistrés, sans appeler de modèle. Sortie réelle de la commande, avec les seuils du dépôt :', 'In CI the same rule runs on the recorded verdicts, without calling a model. Real output of the command, with the thresholds of the repository:')),
    h('div', { class: 'runs' }, ...gateRuns.map((r) => h('details', {}, h('summary', {}, h('code', {}, r.command), ' ', h('span', {}, say(`code ${r.exit_code}`, `exit ${r.exit_code}`))), h('pre', { tabindex: 0 }, r.output)))));
}
