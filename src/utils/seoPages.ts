/**
 * Pure renderer for the static SEO pages. Used by the Vite build plugin (vite.config.ts)
 * and by tests. Rewrites marked regions of the built index.html per language.
 */
import { DEFAULT_SEO_LANG, SEO_CONTENT, SITE_ORIGIN, type SeoLang } from '../data/seoContent.ts';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function seoPagePath(lang: SeoLang | 'root'): string {
  return lang === 'root' ? '/' : `/${lang}/`;
}

export function renderSeoHead(lang: SeoLang, page: SeoLang | 'root'): string {
  const c = SEO_CONTENT[lang];
  const url = `${SITE_ORIGIN}${seoPagePath(page)}`;
  return [
    `<title>${esc(c.title)}</title>`,
    `<meta name="description" content="${esc(c.description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<link rel="alternate" hreflang="tr" href="${SITE_ORIGIN}/tr/" />`,
    `<link rel="alternate" hreflang="en" href="${SITE_ORIGIN}/en/" />`,
    `<link rel="alternate" hreflang="x-default" href="${SITE_ORIGIN}/" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:locale" content="${c.ogLocale}" />`,
    `<meta property="og:title" content="${esc(c.title)}" />`,
    `<meta property="og:description" content="${esc(c.description)}" />`,
    `<meta name="twitter:title" content="${esc(c.title)}" />`,
    `<meta name="twitter:description" content="${esc(c.description)}" />`,
  ].join('\n    ');
}

export function renderSeoBody(lang: SeoLang): string {
  const c = SEO_CONTENT[lang];
  const features = c.features.map((f) => `<li><strong>${esc(f.title)}</strong> — ${esc(f.text)}</li>`).join('');
  const faq = c.faq.map((f) => `<dt>${esc(f.q)}</dt><dd>${esc(f.a)}</dd>`).join('');
  return (
    `<main class="seo-static" lang="${c.htmlLang}">` +
    `<h1>${esc(c.h1)}</h1><p>${esc(c.intro)}</p>` +
    `<p><a href="${seoPagePath(lang)}">${esc(c.cta)}</a></p>` +
    `<h2>${esc(c.featuresTitle)}</h2><ul>${features}</ul>` +
    `<h2>${esc(c.faqTitle)}</h2><dl>${faq}</dl>` +
    `<nav><a href="/tr/" hreflang="tr">Türkçe</a> · <a href="/en/" hreflang="en">English</a></nav>` +
    `</main>`
  );
}

const HEAD_RE = /<!-- seo:head:start -->[\s\S]*?<!-- seo:head:end -->/;
const BODY_RE = /<!-- seo:body:start -->[\s\S]*?<!-- seo:body:end -->/;

/** Renders one page from the (built) index.html template. */
export function renderSeoPage(template: string, page: SeoLang | 'root'): string {
  const lang: SeoLang = page === 'root' ? DEFAULT_SEO_LANG : page;
  if (!HEAD_RE.test(template) || !BODY_RE.test(template)) throw new Error('SEO markers missing in index.html');
  let html = template;
  // Sub-folder pages resolve the app's relative URLs (./samples, ./privacy.html, ./sw.js) from the root
  if (page !== 'root' && !/<base\s/i.test(html)) html = html.replace(/<meta charset="UTF-8" \/>/, '<meta charset="UTF-8" />\n    <base href="/" />');
  return html
    .replace(/<html lang="[a-z-]+"/, `<html lang="${SEO_CONTENT[lang].htmlLang}"`)
    .replace(HEAD_RE, `<!-- seo:head:start -->\n    ${renderSeoHead(lang, page)}\n    <!-- seo:head:end -->`)
    .replace(BODY_RE, `<!-- seo:body:start -->${renderSeoBody(lang)}<!-- seo:body:end -->`)
    // Pages live in sub-folders: make root-relative the asset links written as ./
    .replace(/(href|src)="\.\//g, '$1="/');
}

/** Language forced by a /tr/ or /en/ path, or null at the root. */
export function langFromPath(pathname: string): SeoLang | null {
  const m = /^\/(tr|en)(?:\/|$)/.exec(pathname);
  return m ? (m[1] as SeoLang) : null;
}
