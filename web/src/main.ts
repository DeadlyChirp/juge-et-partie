import '@fontsource-variable/bricolage-grotesque/wdth.css';
import '@fontsource/spectral/500.css';
import './style.css';
import { allDuels } from './data.ts';
import { desk, swapFromKeyboard } from './desk.ts';
import { h } from './dom.ts';
import { getLang, say, setLang } from './i18n.ts';
import { below } from './below.ts';

const app = document.querySelector<HTMLElement>('#app')!;

function render(): void {
  document.documentElement.lang = getLang();
  document.title = say('Juge et partie : testez le juge avant de croire ses notes', 'Juge et partie: test the judge before you trust its scores');
  const switcher = h('button', {
    type: 'button', class: 'lang', lang: getLang() === 'fr' ? 'en' : 'fr',
    onClick: () => { setLang(getLang() === 'fr' ? 'en' : 'fr'); render(); },
  }, getLang() === 'fr' ? 'English' : 'Français');
  app.replaceChildren(h('main', {}, desk(), ...below()), switcher);
}

render();
addEventListener('keydown', (e) => {
  const free = document.activeElement === document.body || document.activeElement?.classList.contains('swap');
  if (free && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.altKey && !e.ctrlKey && !e.metaKey) swapFromKeyboard();
});
// The other duels are fetched once the first screen is idle, so that drawing another pair is immediate.
addEventListener('load', () => setTimeout(() => void allDuels().catch(() => undefined), 1500));
