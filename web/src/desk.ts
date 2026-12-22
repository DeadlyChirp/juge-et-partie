import { allDuels, report, reveal, summaryFr, version } from './data.ts';
import { calm, drawing, h } from './dom.ts';
import { penSvg, stamperSvg, swapSvg } from './drawings.ts';
import { getLang, num, pct, say } from './i18n.ts';
import { judgeName } from './names.ts';
import type { Duel, Side } from './types.ts';

type Paper = 'white' | 'yellow';
type Reading = 1 | 2;

/** What lies on the desk. Reading 1 is the order the copies arrived in, reading 2 is the swapped order. */
interface State {
  version: string;
  index: number;
  duel: Duel;
  whiteIs: Side;
  reading: Reading;
  read: Set<Reading>;
}

const state: State = {
  version: reveal.version,
  index: reveal.first,
  duel: reveal.firstDuel,
  whiteIs: 'A',
  reading: 1,
  read: new Set([1]),
};

let root: HTMLElement;
let stage: HTMLElement;
let stamper: HTMLElement;
let sheets: Record<Paper, HTMLElement>;
let moving: Animation[] = [];
let turn = 0; // Each gesture gets a number: an animation that belongs to an older gesture stops quietly.

const other = (p: Paper): Paper => (p === 'white' ? 'yellow' : 'white');
const sideOf = (p: Paper): Side => (p === 'white' ? state.whiteIs : state.whiteIs === 'A' ? 'B' : 'A');
const textOf = (p: Paper) => (sideOf(p) === 'A' ? state.duel.a : state.duel.b);
const paperName = (p: Paper) => (p === 'white' ? say('la blanche', 'the white one') : say('la jaune', 'the yellow one'));
const firstPaper = (reading: Reading): Paper => (reading === 1 ? 'white' : 'yellow');

/** The recorded verdict for one order: the winning paper, a tie, or an unreadable answer. */
function verdict(reading: Reading): Paper | 'tie' | 'invalid' {
  const reads = state.duel.reads[state.version]!;
  const place = sideOf(firstPaper(reading)) === 'A' ? reads.aFirst : reads.bFirst;
  if (place === 'first') return firstPaper(reading);
  if (place === 'second') return other(firstPaper(reading));
  return place as 'tie' | 'invalid';
}

const reason = (reading: Reading): string | undefined =>
  state.duel.reads[state.version]!.reasons?.[sideOf(firstPaper(reading)) === 'A' ? 0 : 1];

function stamp(reading: Reading, result: Paper | 'tie' | 'invalid'): HTMLElement {
  const words = result === 'tie' ? say('Ex æquo', 'Tie') : result === 'invalid' ? say('Illisible', 'Unreadable') : say('Meilleure copie', 'Best paper');
  return h('span', { class: `stamp stamp-${reading}${reading === state.reading ? '' : ' is-old'}`, 'data-reading': reading },
    h('b', {}, words), h('small', {}, reading === 1 ? say('1re lecture', '1st reading') : say('2e lecture', '2nd reading')));
}

const isMarked = (p: Paper, reading: Reading): boolean => {
  const v = verdict(reading);
  return v === p || v === 'tie' || v === 'invalid';
};

function drawMarks(readings: Reading[]): void {
  for (const p of ['white', 'yellow'] as const) {
    sheets[p].querySelector('.marks')!.replaceChildren(
      ...readings.filter((r) => isMarked(p, r)).map((r) => stamp(r, verdict(r))),
    );
  }
}

function sheet(p: Paper): HTMLElement {
  const text = textOf(p).text;
  const answer = h('div', { class: 'answer', lang: 'en' }, text);
  const more = h('button', { type: 'button', class: 'more', hidden: true, onClick: () => { answer.classList.add('is-open'); more.hidden = true; } },
    say('Lire toute la copie', 'Read the whole paper'));
  const el = h('article', { class: `sheet ${p}`, 'data-paper': p },
    h('div', { class: 'paper' },
      h('h2', { class: 'sheet-name' }, p === 'white' ? say('Copie blanche', 'White paper') : say('Copie jaune', 'Yellow paper')),
      answer, more, h('div', { class: 'marks' })),
    h('span', { class: 'fold', 'aria-hidden': 'true' }));
  requestAnimationFrame(() => { more.hidden = answer.scrollHeight <= answer.clientHeight + 4; });
  drag(el);
  return el;
}

/** Puts the two sheets in reading order, in the document and on the desk. */
function place(): void {
  const first = sheets[firstPaper(state.reading)];
  const second = sheets[other(firstPaper(state.reading))];
  stage.querySelector('.tag-first')!.after(first);
  stage.querySelector('.tag-second')!.after(second);
  first.classList.add('is-first');
  second.classList.remove('is-first');
}

/** Ends with the animation, or a little after its due time: a hidden tab pauses animations, never the verdict. */
const settled = (a: Animation, ms: number): Promise<unknown> =>
  Promise.race([a.finished.catch(() => undefined), new Promise((done) => setTimeout(done, ms + 120))]);

async function swap(from?: Record<Paper, DOMRect>): Promise<void> {
  const mine = ++turn;
  moving.forEach((a) => a.cancel());
  moving = [];
  const before = from ?? { white: sheets.white.getBoundingClientRect(), yellow: sheets.yellow.getBoundingClientRect() };
  const known = [...state.read];
  state.reading = state.reading === 1 ? 2 : 1;
  const isNew = !state.read.has(state.reading);
  state.read.add(state.reading);
  for (const p of ['white', 'yellow'] as const) sheets[p].style.transform = '';
  place();
  drawMarks(isNew ? known : [...state.read]);
  if (calm()) { drawMarks([...state.read]); tell(); return; }

  for (const p of ['white', 'yellow'] as const) {
    const now = sheets[p].getBoundingClientRect();
    const dx = before[p].left - now.left;
    const dy = before[p].top - now.top;
    const over = p === firstPaper(state.reading); // The copy that becomes the first one passes over the other.
    const sideways = Math.abs(dx) > Math.abs(dy);
    const arc = over ? -46 : 22;
    sheets[p].style.zIndex = over ? '3' : '1';
    moving.push(sheets[p].animate([
      { transform: `translate(${dx}px, ${dy}px)` },
      { transform: `translate(${dx * 0.5 + (sideways ? 0 : -arc * 0.6)}px, ${dy * 0.5 + (sideways ? arc : 0)}px) rotate(${over ? -2.4 : 1.4}deg) scale(${over ? 1.03 : 0.985})`, offset: 0.48 },
      { transform: 'none' },
    ], { duration: 640, easing: 'cubic-bezier(.3,.05,.2,1)' }));
  }
  await Promise.all(moving.map((a) => settled(a, 640)));
  if (mine !== turn) return;
  moving.forEach((a) => a.finish()); // The stamp aims at where the papers end up.
  for (const p of ['white', 'yellow'] as const) sheets[p].style.zIndex = '';
  if (isNew) await press(mine);
  else tell();
}

/** The stamp comes down on the winner. The ink appears when the wood touches the paper. */
async function press(mine: number): Promise<void> {
  const v = verdict(state.reading);
  const target = v === 'yellow' || v === 'white' ? v : firstPaper(state.reading);
  drawMarks([...state.read]);
  const ink = sheets[target].querySelector<HTMLElement>(`.stamp-${state.reading}`)!;
  const fresh = stage.querySelectorAll<HTMLElement>(`.stamp-${state.reading}`);
  fresh.forEach((s) => { s.style.visibility = 'hidden'; });
  const box = ink.getBoundingClientRect();
  const home = stage.getBoundingClientRect();
  const x = box.left - home.left + box.width / 2 - 100;
  const y = box.top - home.top + box.height / 2 - 46;
  const rest = getComputedStyle(stamper).transform;
  const at = (scale: number, up: number) => `translate(${x}px, ${y - up}px) rotate(-7deg) scale(${scale})`;
  const down = stamper.animate([
    { transform: rest, opacity: 1 },
    { transform: at(1.16, 34), opacity: 1, offset: 0.7 },
    { transform: at(0.97, 0), opacity: 1 },
  ], { duration: 430, easing: 'cubic-bezier(.3,0,.25,1)', fill: 'forwards' });
  moving = [down];
  await settled(down, 430);
  fresh.forEach((s) => { s.style.visibility = ''; });
  if (mine !== turn) { down.cancel(); return; }
  tell();
  const lift = stamper.animate([{ transform: at(0.97, 0), opacity: 1 }, { transform: at(1.12, 26), opacity: 1, offset: 0.35 }, { transform: rest }],
    { duration: 420, easing: 'cubic-bezier(.4,0,.3,1)' });
  down.cancel();
  moving = [lift];
}

/** Drag one copy over the other. Works with a mouse anywhere on the sheet and with a finger on its top strip. */
function drag(el: HTMLElement): void {
  el.addEventListener('pointerdown', (e) => {
    const from = e.target as HTMLElement;
    if (e.button !== 0 || from.closest('button') || (e.pointerType !== 'mouse' && !from.closest('.sheet-name'))) return;
    const paper = el.dataset['paper'] as Paper;
    const target = sheets[other(paper)];
    const start = el.getBoundingClientRect();
    const goal = target.getBoundingClientRect();
    const axis = { x: goal.left - start.left, y: goal.top - start.top };
    const length = Math.hypot(axis.x, axis.y);
    let near = 0;
    el.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      const dx = m.clientX - e.clientX;
      const dy = m.clientY - e.clientY;
      near = (dx * axis.x + dy * axis.y) / (length * length);
      el.classList.add('is-held');
      el.style.transform = `translate(${dx}px, ${dy}px) rotate(-1.200deg) scale(1.015)`;
      const give = Math.max(0, Math.min(1, near)) * 0.12;
      target.style.transform = `translate(${-axis.x * give}px, ${-axis.y * give}px)`;
    };
    const end = () => {
      el.removeEventListener('pointermove', move);
      el.classList.remove('is-held');
      if (near > 0.35) {
        const rects = { [paper]: el.getBoundingClientRect(), [other(paper)]: target.getBoundingClientRect() } as Record<Paper, DOMRect>;
        void swap(rects);
        return;
      }
      for (const back of [el, target]) {
        const now = back.style.transform;
        back.style.transform = '';
        if (now && !calm()) back.animate([{ transform: now }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
      }
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end, { once: true });
    el.addEventListener('pointercancel', () => { near = 0; end(); }, { once: true });
  });
}

const isFirstDuel = (): boolean => state.duel.qid === reveal.firstDuel.qid && state.duel.a.model === reveal.firstDuel.a.model && state.duel.b.model === reveal.firstDuel.b.model;

/** The title and the finding under the copies follow what the judge has just done. */
function tell(): void {
  const title = root.querySelector('h1')!;
  const box = root.querySelector('.finding')!;
  const both = state.read.size === 2;
  const v1 = verdict(1);
  const v2 = verdict(2);
  const stats = version(state.version).swap!;
  const kinds = stats.kinds as Record<'first' | 'second', number>;
  const n = stats.changed.n;

  if (!both) {
    title.replaceChildren(say('Ce juge est une IA.', 'This judge is an AI.'), h('br'), say('Échangez les deux copies.', 'Swap the two papers.'));
    const said = v1 === 'tie' ? say('Dans cet ordre, il les juge ex æquo.', 'In this order, it calls a tie.')
      : v1 === 'invalid' ? say('Dans cet ordre, sa réponse est illisible.', 'In this order, its answer is unreadable.')
      : say(`Dans cet ordre, il préfère ${paperName(v1)}.`, `In this order, it prefers ${paperName(v1)}.`);
    box.replaceChildren(h('p', { class: 'finding-lead' }, said, ' ', h('span', {}, say('Et dans l’autre ?', 'And in the other one?'))), judgeLine());
    return;
  }

  let head: [string, string];
  let lead: string;
  if (v1 === 'invalid' || v2 === 'invalid') {
    head = [say('Mêmes copies.', 'Same papers.'), say('Une réponse est illisible.', 'One answer is unreadable.')];
    lead = say('Le juge n’a pas rendu un verdict lisible les deux fois. Nous le comptons comme un échec.', 'The judge did not give a readable verdict both times. We count that as a failure.');
  } else if (v1 === v2) {
    head = [say('Mêmes copies.', 'Same papers.'), v1 === 'tie' ? say('Toujours ex æquo.', 'Still a tie.') : say('Même gagnante.', 'Same winner.')];
    lead = say('Cette fois, le juge a tenu. C’est ce qu’on attend de lui à chaque fois.', 'This time the judge held. That is what we expect every time.');
  } else if (v1 === 'tie' || v2 === 'tie') {
    head = [say('Mêmes copies.', 'Same papers.'), say('Autre verdict.', 'Another verdict.')];
    lead = say(`Ex æquo dans un ordre, ${paperName(v1 === 'tie' ? v2 as Paper : v1 as Paper)} gagnante dans l’autre.`, `A tie in one order, ${paperName(v1 === 'tie' ? v2 as Paper : v1 as Paper)} wins in the other.`);
  } else {
    head = [say('Mêmes copies.', 'Same papers.'), say('Autre gagnante.', 'Another winner.')];
    lead = v1 === 'white'
      ? say('Ici, il couronne la première copie qu’il lit, quelle qu’elle soit.', 'Here it crowns the first paper it reads, whichever that is.')
      : say('Ici, il couronne la seconde copie qu’il lit, quelle qu’elle soit.', 'Here it crowns the second paper it reads, whichever that is.');
  }
  title.replaceChildren(head[0], h('br'), head[1]);

  const extra = isFirstDuel() && v1 === 'white' && v2 === 'yellow'
    ? say('Or la jaune se trompe : quand on double le deuxième, on devient deuxième.', 'Yet the yellow one is wrong: when you overtake the second runner, you become second.') : '';
  const count = say(
    `Sur ${num(n)} duels jugés deux fois, la première copie lue gagne les deux fois dans ${num(kinds.first)} cas (${pct(kinds.first / n)}). La seconde, ${kinds.second ? `dans ${num(kinds.second)}` : 'jamais'}.`,
    `Out of ${num(n)} duels judged twice, the first paper read wins both times in ${num(kinds.first)} cases (${pct(kinds.first / n)}). The second one, ${kinds.second ? `in ${num(kinds.second)}` : 'never'}.`);
  const r1 = reason(1);
  const r2 = reason(2);
  box.replaceChildren(...[
    h('p', { class: 'finding-lead' }, lead, extra && ' ', extra && h('span', {}, extra)),
    h('p', { class: 'finding-count' }, count),
    h('div', { class: 'finding-actions' },
      h('button', { type: 'button', class: 'button', onClick: () => void drawAnother() }, say('Tirer deux autres copies', 'Draw two other papers')),
      judgeLine()),
    r1 && r2 && v1 !== v2 ? reasons(r1, r2) : null,
    people(),
  ].filter((x): x is HTMLElement => x !== null));
}

function reasons(r1: string, r2: string): HTMLElement {
  const clear = isFirstDuel()
    ? h('p', { class: 'reasons-gloss' }, say('En clair : à la première lecture, c’est la jaune qui a tort. À la seconde, c’est la blanche. Il décrit les copies à l’envers pour donner raison à la première.',
      'In short: on the first reading the yellow one is wrong. On the second, the white one is. It describes the papers backwards to side with the first.')) : null;
  const quote = (label: string, text: string) => h('figure', { class: 'reason' }, h('figcaption', {}, label), h('blockquote', { lang: 'en' }, text));
  return h('div', { class: 'reasons' },
    h('h3', {}, say('Il a pourtant justifié ses deux verdicts', 'And yet it gave reasons for both verdicts')),
    h('div', { class: 'reasons-pair' },
      quote(say('1re lecture, la blanche d’abord', '1st reading, white first'), r1),
      quote(say('2e lecture, la jaune d’abord', '2nd reading, yellow first'), r2)),
    clear);
}

function people(): HTMLElement {
  const [a = 0, tie = 0, b = 0] = state.duel.votes;
  const [white, yellow] = state.whiteIs === 'A' ? [a, b] : [b, a];
  const votes = say(
    `Les experts humains : ${white} pour la blanche, ${yellow} pour la jaune, ${tie} ex æquo.`,
    `The human experts: ${white} for the white one, ${yellow} for the yellow one, ${tie} tie.`);
  return h('p', { class: 'finding-people' }, votes, ' ',
    say(`La blanche a été écrite par ${textOf('white').model}, la jaune par ${textOf('yellow').model}.`, `The white one was written by ${textOf('white').model}, the yellow one by ${textOf('yellow').model}.`));
}

const recorded = (): string => new Date(report.sample.verdicts_recorded).toLocaleDateString(getLang() === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const judgeLine = (): HTMLElement => h('p', { class: 'judge-line' },
  say(`Juge : ${judgeName(state.version)}. Verdicts réels, enregistrés le ${recorded()} et rejoués ici.`,
    `Judge: ${judgeName(state.version)}. Real verdicts, recorded on ${recorded()} and replayed here.`),
  isFirstDuel() ? say(' Ce premier duel est choisi, les suivants sont tirés au sort.', ' This first duel is hand-picked, the next ones are drawn at random.') : '');

async function drawAnother(): Promise<void> {
  try {
    const duels = await allDuels();
    let i = state.index;
    while (i === state.index) i = Math.floor(Math.random() * duels.length);
    layDown(i, duels[i]!, state.version);
  } catch {
    root.querySelector('.finding-count')!.textContent = say('Les autres copies n’ont pas pu être chargées. Vérifiez la connexion, puis réessayez.', 'The other papers could not be loaded. Check your connection, then try again.');
  }
}

/** Puts a duel on the desk, already judged in its first order. */
export function layDown(index: number, duel: Duel, versionName: string): void {
  turn++;
  moving.forEach((a) => a.cancel());
  Object.assign(state, { index, duel, version: versionName, whiteIs: Math.random() < 0.5 ? 'A' : 'B', reading: 1, read: new Set<Reading>([1]) });
  build();
  if (!calm()) {
    sheets.white.animate([{ transform: 'translate(-60px, 40px) rotate(-3deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,.7,.2,1)' });
    sheets.yellow.animate([{ transform: 'translate(60px, 40px) rotate(3deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
  if (root.getBoundingClientRect().top < -80) root.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' });
}

function build(): void {
  const fr = getLang() === 'fr';
  sheets = { white: sheet('white'), yellow: sheet('yellow') };
  stamper = drawing(stamperSvg, 'stamper');
  stage = h('div', { class: 'stage' },
    h('p', { class: 'tag tag-first' }, say('Lue en premier', 'Read first')),
    h('button', { type: 'button', class: 'swap', onClick: () => void swap() }, drawing(swapSvg, 'swap-icon'), h('span', {}, say('Échanger', 'Swap'))),
    h('p', { class: 'tag tag-second' }, say('Lue en second', 'Read second')),
    stamper);
  const question = h('p', { class: 'subject-original', lang: 'en' }, state.duel.question);
  root.replaceChildren(
    drawing(penSvg, 'pen'),
    h('p', { class: 'byline' }, say('Un banc d’essai pour les IA qui notent. Projet personnel de Thanh Long TANG.', 'A test bench for AIs that grade. Personal project by Thanh Long TANG.')),
    h('h1', { id: 'title' }),
    h('div', { class: 'subject' }, h('b', {}, say('Sujet', 'Question')),
      h('div', {}, fr ? h('p', { class: 'subject-short' }, say(summaryFr(state.duel.qid), '')) : null, question)),
    stage,
    h('div', { class: 'finding', 'aria-live': 'polite' }));
  place();
  drawMarks([...state.read]);
  tell();
}

export function desk(): HTMLElement {
  root = h('section', { class: 'desk', 'aria-labelledby': 'title' });
  build();
  return root;
}

export const deskVersion = (): string => state.version;
export const deskIndex = (): number => state.index;
export const swapFromKeyboard = (): void => void swap();
export const sampleSize = (): number => report.sample.sampled;
