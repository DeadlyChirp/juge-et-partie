import { report } from './data.ts';
import { h } from './dom.ts';
import { num, pct, say } from './i18n.ts';

export function notes(): HTMLElement {
  const { sample, people } = report;
  const link = (href: string, text: string) => h('a', { href, rel: 'noopener' }, text);
  return h('section', { class: 'part notes' },
    h('h2', {}, say('Ce que cette page ne prouve pas', 'What this page does not prove')),
    h('ul', {},
      h('li', {}, say('Deux petits modèles ouverts, lancés sur un PC. Un grand modèle peut faire mieux, ou se tromper autrement : cela se mesure, cela ne se devine pas.', 'Two small open models, run on one PC. A large model may do better, or fail in another way: measure it, do not guess.')),
      h('li', {}, say(
        `${num(sample.sampled)} paires tirées au sort parmi ${num(sample.pairs_in_dataset)}, sur ${num(sample.questions)} questions, lues une fois par ordre à température 0. Les copies restent en anglais et sans retouche : ce sont les mots exacts que le juge a lus.`,
        `${num(sample.sampled)} pairs drawn at random out of ${num(sample.pairs_in_dataset)}, on ${num(sample.questions)} questions, read once per order at temperature 0. The papers are unedited: these are the exact words the judge read.`)),
      h('li', {}, say(
        `L’avis humain est la majorité de ${num(sample.votes)} votes d’experts, souvent un seul par paire. Deux experts sont d’accord dans ${pct(people.agree.rate)} des cas (kappa ${num(people.kappa, 2)}).`,
        `The human opinion is the majority of ${num(sample.votes)} expert votes, often a single one per pair. Two experts agree in ${pct(people.agree.rate)} of cases (kappa ${num(people.kappa, 2)}).`)),
      h('li', {}, say('Les seuils de la barrière sont choisis à la main. Ce n’est pas une vérité statistique.', 'The thresholds of the gate are chosen by hand. They are not a statistical truth.')),
      h('li', {}, say('Des outils libres mesurent déjà ces biais, comme judgekit et judgecal. Ce projet y ajoute la comparaison de deux versions, paire par paire, branchée sur la CI, et cette page où l’on provoque le biais à la main.', 'Open tools such as judgekit and judgecal already measure these biases. This project adds the comparison of two versions, pair by pair, wired to CI, and this page where you trigger the bias by hand.'))),
    h('footer', {},
      h('p', {}, say('Copies et votes : ', 'Papers and votes: '), link('https://huggingface.co/datasets/lmsys/mt_bench_human_judgments', 'MT-Bench human judgments'), ', LMSYS, ', link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'), say('. Un échantillon, textes non modifiés.', '. A sample, texts unmodified.')),
      h('p', {}, say('Projet personnel de Thanh Long TANG, construit avec l’aide de l’IA en décembre 2026. Tous les verdicts sont enregistrés, aucun modèle n’est appelé en direct. Vos choix restent dans votre navigateur.', 'Personal project by Thanh Long TANG, built with AI assistance in December 2026. Every verdict is recorded, no model is called live. Your choices stay in your browser.'))));
}
