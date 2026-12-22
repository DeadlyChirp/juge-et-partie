export type Lang = 'fr' | 'en';

const stored = (): string | null => {
  try { return localStorage.getItem('lang'); } catch { return null; }
};

const asked = new URLSearchParams(location.search).get('lang') ?? stored();
let lang: Lang = asked === 'en' ? 'en' : 'fr';

export const getLang = (): Lang => lang;

export function setLang(next: Lang): void {
  lang = next;
  try { localStorage.setItem('lang', next); } catch { /* private mode: the choice lasts for this visit */ }
}

/** French typography: narrow no-break space before ; ? ! and inside « », no-break space before a colon and a percent sign. */
export const typo = (s: string): string =>
  s.replace(/ ([;?!])/g, '\u202f$1').replace(/ ([:%])/g, '\u00a0$1').replace(/« /g, '«\u202f').replace(/ »/g, '\u202f»');

export const say = (fr: string, en: string): string => (lang === 'fr' ? typo(fr) : en);

export function num(x: number, digits = 0): string {
  return x.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace('-', '−');
}

export const pct = (x: number, digits = 0): string => (lang === 'fr' ? `${num(100 * x, digits)}\u00a0%` : `${num(100 * x, digits)}%`);
