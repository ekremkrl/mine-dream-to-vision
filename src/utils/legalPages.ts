import {
  LEGAL_CONTACT,
  LEGAL_CONTROLLER,
  LEGAL_UPDATED,
  PRIVACY_SECTIONS,
  TERMS_SECTIONS,
  type LegalSection,
} from '../data/legalContent.ts';

/**
 * Renders the body of public/privacy.html and public/terms.html from `legalContent.ts`, so the
 * static pages and the in-app LegalModal can never drift. The page head/styles/nav stay as they are;
 * only the content between `<!-- legal:start -->` and `<!-- legal:end -->` is generated.
 * Run `npm run legal:generate` after editing legalContent.ts; a test fails if the files are stale.
 */
export type LegalPageKind = 'privacy' | 'terms';

const START = '<!-- legal:start -->';
const END = '<!-- legal:end -->';

const escapeHtml = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const linkContact = (x: string) =>
  escapeHtml(x).split(LEGAL_CONTACT).join(`<a href="mailto:${LEGAL_CONTACT}">${LEGAL_CONTACT}</a>`);

function renderSections(sections: readonly LegalSection[], lang: 'tr' | 'en'): string {
  const out: string[] = [];
  for (const s of sections) {
    out.push(`      <h2 id="${lang}-${s.id}">${linkContact(s.title[lang])}</h2>`);
    for (const p of s.paragraphs[lang]) out.push(`      <p>${linkContact(p)}</p>`);
    if (s.items?.length) {
      out.push('      <ul>');
      for (const it of s.items) {
        out.push(`        <li><strong>${linkContact(it.label[lang])}:</strong> ${linkContact(it.text[lang])}</li>`);
      }
      out.push('      </ul>');
    }
  }
  return out.join('\n');
}

function controllerBox(lang: 'tr' | 'en'): string {
  const mail = `<a href="mailto:${LEGAL_CONTACT}">${LEGAL_CONTACT}</a>`;
  return lang === 'en'
    ? `      <div class="controller-box">
        <strong>Data Controller:</strong> ${escapeHtml(LEGAL_CONTROLLER.en)}<br />
        <strong>Contact for privacy, support and copyright:</strong> ${mail} · In-app form: <a href="https://visionbymine.com/#feedback">visionbymine.com/#feedback</a>
      </div>`
    : `      <div class="controller-box">
        <strong>Veri Sorumlusu:</strong> ${escapeHtml(LEGAL_CONTROLLER.tr)}<br />
        <strong>Gizlilik, destek ve telif iletişimi:</strong> ${mail} · Uygulama içi form: <a href="https://visionbymine.com/#feedback">visionbymine.com/#feedback</a>
      </div>`;
}

export function renderLegalBody(kind: LegalPageKind): string {
  const sections = kind === 'privacy' ? PRIVACY_SECTIONS : TERMS_SECTIONS;
  const h1 = kind === 'privacy' ? { en: 'Privacy Policy', tr: 'Gizlilik Politikası' } : { en: 'Terms of Use', tr: 'Kullanım Koşulları' };
  return `${START}
      <h1>${h1.en}</h1>
      <p class="meta">Last updated: ${LEGAL_UPDATED.en} · Applies to visionbymine.com, the installable web app (PWA) and the MINE Chrome extension</p>
${controllerBox('en')}
${renderSections(sections, 'en')}

      <hr id="tr" />

      <section lang="tr">
      <h1>${h1.tr}</h1>
      <p class="meta">Son güncelleme: ${LEGAL_UPDATED.tr} · visionbymine.com, yüklenebilir web uygulaması (PWA) ve MINE Chrome eklentisi için geçerlidir</p>
${controllerBox('tr')}
${renderSections(sections, 'tr')}
      </section>
      ${END}`;
}

/** Replaces the generated region of an existing page (or the first-run region from `<h1>` to `</main>`). */
export function renderLegalPage(currentHtml: string, kind: LegalPageKind): string {
  const s = currentHtml.indexOf(START);
  const e = currentHtml.indexOf(END);
  if (s >= 0 && e > s) return currentHtml.slice(0, s) + renderLegalBody(kind) + currentHtml.slice(e + END.length);
  const h = currentHtml.indexOf('      <h1>');
  const m = currentHtml.indexOf('    </main>');
  if (h < 0 || m < 0) throw new Error(`Cannot find legal content region in ${kind}.html`);
  return currentHtml.slice(0, h) + '      ' + renderLegalBody(kind) + '\n' + currentHtml.slice(m);
}
