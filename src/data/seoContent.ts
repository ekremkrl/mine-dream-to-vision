/**
 * Single source for the crawlable landing content stamped into the static HTML pages
 * (/, /tr/, /en/) at build time. Keep claims in line with the app and the privacy policy.
 */
export type SeoLang = 'tr' | 'en';

export interface SeoContent {
  htmlLang: string;
  ogLocale: string;
  title: string;
  description: string;
  h1: string;
  intro: string;
  cta: string;
  featuresTitle: string;
  features: readonly { title: string; text: string }[];
  faqTitle: string;
  faq: readonly { q: string; a: string }[];
}

export const SITE_ORIGIN = 'https://visionbymine.com';
/** The language served at the site root and declared as hreflang x-default. */
export const DEFAULT_SEO_LANG: SeoLang = 'en';

export const SEO_CONTENT: Record<SeoLang, SeoContent> = {
  tr: {
    htmlLang: 'tr',
    ogLocale: 'tr_TR',
    title: 'MINE — 2027 Vision Board Oluştur · Hayalden Vizyona',
    description:
      'MINE ile 2027 vision board’unu oluştur: fotoğraflarını kesip çerçevele, hayallerini 12 aylık plana dök, doğum haritanı keşfet ve geleceğine mühürlü bir mektup bırak. Ücretsiz çekirdek stüdyo, veriler cihazında.',
    h1: '2027 vision board’unu oluştur',
    intro:
      'MINE, hayallerini görsel bir panoya dönüştüren sade bir vision board stüdyosu. Fotoğraflarını seç, otomatik kolaja dizilsin; panondaki hayallerden aylık adımlar çıkar ve yıl boyunca takip et.',
    cta: 'Panonu oluştur',
    featuresTitle: 'MINE ile neler yapabilirsin?',
    features: [
      { title: 'Vision board stüdyosu', text: 'Fotoğraflarını yükle, kes, çerçevele ve telefon ya da masaüstü için panonu tasarla.' },
      { title: 'Aylık Plan', text: 'Panondaki hayalleri 12 aya yayılan küçük, uygulanabilir adımlara dönüştür.' },
      { title: 'Astroloji & doğum haritası', text: 'Doğum bilgilerinle gezegen konumlarını cihazında hesapla, günlük ilham notları al.' },
      { title: 'Zaman kapsülü', text: 'Gelecekteki kendine bir mektup yaz; seçtiğin tarihe kadar mühürlü kalsın.' },
      { title: 'Duvar kâğıdı ve video', text: 'Panonu telefon duvar kâğıdı ya da dikey video olarak dışa aktar.' },
    ],
    faqTitle: 'Sık sorulan sorular',
    faq: [
      { q: 'MINE ücretsiz mi?', a: 'Çekirdek stüdyo ücretsizdir; hesap açmadan kullanabilirsin.' },
      { q: 'Fotoğraflarım nerede saklanıyor?', a: 'Panoların ve fotoğrafların varsayılan olarak yalnızca kendi cihazında saklanır.' },
      { q: 'Telefonda çalışıyor mu?', a: 'Evet. MINE tarayıcıda çalışır ve telefonuna uygulama gibi kurulabilir.' },
    ],
  },
  en: {
    htmlLang: 'en',
    ogLocale: 'en_US',
    title: 'MINE — Create Your 2027 Vision Board · Dream to Vision',
    description:
      'Create your 2027 vision board with MINE: cut and frame your photos, turn dreams into a 12-month plan, explore your natal chart and seal a letter to your future self. Free core studio, data stays on your device.',
    h1: 'Create your 2027 vision board',
    intro:
      'MINE is a calm vision board studio that turns your dreams into a visual board. Pick your photos and they arrange into a collage; turn the dreams on your board into monthly steps and follow them all year.',
    cta: 'Create your board',
    featuresTitle: 'What you can do with MINE',
    features: [
      { title: 'Vision board studio', text: 'Upload, cut and frame your photos and design your board for phone or desktop.' },
      { title: 'Monthly Plan', text: 'Turn the dreams on your board into small, doable steps across 12 months.' },
      { title: 'Astrology & natal chart', text: 'Calculate planet positions on your device from your birth details and get daily inspiration notes.' },
      { title: 'Time capsule', text: 'Write a letter to your future self that stays sealed until the date you choose.' },
      { title: 'Wallpaper and video', text: 'Export your board as a phone wallpaper or a vertical video.' },
    ],
    faqTitle: 'Frequently asked questions',
    faq: [
      { q: 'Is MINE free?', a: 'The core studio is free and works without an account.' },
      { q: 'Where are my photos stored?', a: 'By default your boards and photos are stored only on your own device.' },
      { q: 'Does it work on my phone?', a: 'Yes. MINE runs in the browser and can be installed on your phone like an app.' },
    ],
  },
};
