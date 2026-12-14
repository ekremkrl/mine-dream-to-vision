import type { InspirationCollectionId, InspirationPhoto } from '../data/inspirationCatalog';
import type { EditorialSticker } from '../data/stickers';
import type { Language } from '../types/board';

/**
 * Normalizes Turkish & English text for diacritic- and case-insensitive search.
 * Handles Turkish dotted/dotless I (`İ`/`I`/`ı`/`i`), `ş/s`, `ğ/g`, `ç/c`, `ö/o`, `ü/u`,
 * punctuation, and repeated whitespace so `"saglik"`, `"SAĞLIK"`, `"İstanbul"`, `"istanbul"`
 * all fold to the exact same canonical tokens.
 */
export function normalizeSearchText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Curated bilingual TR/EN synonym groups for common vision board searches.
 * Any query word matching an entry expands to search sibling concepts cleanly.
 */
export const GALLERY_SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['ev', 'villa', 'daire', 'konut', 'yuva', 'dekorasyon', 'salon', 'mutfak', 'bahce', 'home', 'house', 'apartment', 'interior'],
  ['araba', 'otomobil', 'porsche', 'mercedes', 'cabrio', 'supercar', 'suv', 'car', 'auto', 'drive'],
  ['para', 'dolar', 'nakit', 'zenginlik', 'bolluk', 'gelir', 'finans', 'money', 'cash', 'dollar', 'wealth', 'rich', 'freedom'],
  ['yatirim', 'borsa', 'hisse', 'tasarruf', 'birikim', 'borcsuz', 'altin', 'portfoy', 'investing', 'savings', 'stocks', 'gold', 'budget'],
  ['tatil', 'seyahat', 'gezi', 'ucak', 'pasaport', 'deniz', 'plaj', 'sahil', 'yaz', 'travel', 'vacation', 'trip', 'flight', 'beach', 'summer'],
  ['ask', 'sevgili', 'iliski', 'cift', 'romantik', 'randevu', 'love', 'couple', 'romance', 'date'],
  ['evlilik', 'dugun', 'nikah', 'gelin', 'nisan', 'alyans', 'yuzuk', 'wedding', 'marriage', 'bride', 'engagement', 'ring'],
  ['aile', 'bebek', 'anne', 'baba', 'cocuk', 'ebeveynlik', 'family', 'baby', 'newborn', 'parents'],
  ['arkadas', 'arkadaslar', 'dost', 'dostluk', 'sosyal', 'brunch', 'topluluk', 'friends', 'friendship', 'community', 'dinner'],
  ['spor', 'fitness', 'gym', 'kas', 'agirlik', 'antrenman', 'egzersiz', 'kosu', 'maraton', 'boks', 'workout', 'strength', 'running', 'sport', 'training'],
  ['yoga', 'pilates', 'reformer', 'esneklik', 'stretching', 'mobility'],
  ['saglik', 'beslenme', 'diyet', 'matcha', 'kahvalti', 'detoks', 'vitamin', 'wellness', 'healthy', 'nutrition', 'clean eating'],
  ['uyku', 'dinlenme', 'huzur', 'sakin', 'sakinlik', 'meditasyon', 'farkindalik', 'nefes', 'sleep', 'rest', 'calm', 'meditation', 'mindfulness', 'peace'],
  ['kariyer', 'is', 'ofis', 'girisim', 'girisimci', 'sirket', 'terfi', 'liderlik', 'yonetici', 'marka', 'career', 'business', 'founder', 'office', 'work', 'promotion', 'ceo', 'startup'],
  ['egitim', 'universite', 'mezuniyet', 'diploma', 'kampus', 'sinav', 'ders', 'kutuphane', 'dil', 'kitap', 'education', 'university', 'graduation', 'degree', 'study', 'library', 'books'],
  ['kedi', 'kedicik', 'sarman', 'tekir', 'cat', 'kitten', 'kitty'],
  ['kopek', 'golden', 'doberman', 'chihuahua', 'sivava', 'pomeranian', 'poodle', 'kanis', 'yavru', 'dog', 'puppy'],
  ['tavsan', 'papagan', 'kus', 'evcil', 'hayvan', 'rabbit', 'bunny', 'parrot', 'pet'],
  ['kamera', 'fotograf', 'fotografcilik', 'analog', 'video', 'youtube', 'podcast', 'camera', 'photography', 'film', 'creator'],
  ['teknoloji', 'yazilim', 'kodlama', 'laptop', 'macbook', 'bilgisayar', 'tech', 'coding', 'developer', 'software'],
  ['sanat', 'resim', 'seramik', 'muzik', 'gitar', 'piyano', 'plak', 'hobi', 'art', 'painting', 'pottery', 'music', 'guitar', 'piano', 'hobby'],
  ['moda', 'stil', 'kombin', 'canta', 'gardrop', 'gardirop', 'trenckot', 'saat', 'mucevher', 'taki', 'fashion', 'style', 'bag', 'wardrobe', 'watch', 'jewelry'],
  ['kahve', 'latte', 'espresso', 'kafe', 'pastane', 'firin', 'coffee', 'cafe', 'bakery'],
  ['yat', 'tekne', 'yelkenli', 'marina', 'yacht', 'boat', 'sailing'],
  ['avrupa', 'italya', 'fransa', 'paris', 'roma', 'amalfi', 'yunanistan', 'santorini', 'japonya', 'tokyo', 'europe', 'italy', 'france', 'greece', 'japan'],
];

// Build fast lookup map from normalized word -> expanded normalized sibling terms
const SYNONYM_LOOKUP = new Map<string, string[]>();
for (const group of GALLERY_SYNONYM_GROUPS) {
  const normalizedGroup = Array.from(new Set(group.map(normalizeSearchText).filter(Boolean)));
  for (const term of normalizedGroup) {
    const existing = SYNONYM_LOOKUP.get(term) || [];
    for (const sibling of normalizedGroup) {
      if (!existing.includes(sibling)) existing.push(sibling);
    }
    SYNONYM_LOOKUP.set(term, existing);
  }
}

export function expandQueryToken(token: string): string[] {
  const norm = normalizeSearchText(token);
  if (!norm) return [];
  const exact = SYNONYM_LOOKUP.get(norm);
  if (exact) return exact;

  // Support Turkish/English suffix prefixes (e.g., "evliligim" -> "evlilik", "kediler" -> "kedi", "arabam" -> "araba")
  const expansions = new Set<string>([norm]);
  if (norm.length >= 4) {
    for (const [key, group] of SYNONYM_LOOKUP.entries()) {
      if (key.length >= 4 && (norm.startsWith(key) || key.startsWith(norm))) {
        for (const sibling of group) expansions.add(sibling);
      }
    }
  }
  return Array.from(expansions);
}

interface SearchableEntry {
  photo: InspirationPhoto;
  normTitleTr: string;
  normTitleEn: string;
  normAll: string;
}

const CATALOG_INDEX_CACHE = new WeakMap<readonly InspirationPhoto[], SearchableEntry[]>();

function getCatalogIndex(catalog: readonly InspirationPhoto[]): SearchableEntry[] {
  let cached = CATALOG_INDEX_CACHE.get(catalog);
  if (cached) return cached;
  cached = catalog.map((photo) => {
    const normTitleTr = normalizeSearchText(photo.titleTr);
    const normTitleEn = normalizeSearchText(photo.titleEn);
    const normAll = normalizeSearchText(`${photo.titleTr} ${photo.titleEn} ${photo.tags} ${photo.collection} ${photo.category}`);
    return { photo, normTitleTr, normTitleEn, normAll };
  });
  CATALOG_INDEX_CACHE.set(catalog, cached);
  return cached;
}

/**
 * Multi-word AND + diacritic-tolerant + bilingual synonym search with relevance scoring.
 * Direct title/tag matches always rank above synonym-expanded matches.
 */
export function searchInspirationCatalog(
  catalog: readonly InspirationPhoto[],
  query: string,
  collection: InspirationCollectionId = 'all',
  excludedIds?: Readonly<Record<string, boolean>>
): InspirationPhoto[] {
  const indexed = getCatalogIndex(catalog);
  const normQuery = normalizeSearchText(query);

  if (!normQuery) {
    return catalog.filter((item) => {
      if (excludedIds?.[item.id]) return false;
      if (collection !== 'all' && item.collection !== collection) return false;
      return true;
    });
  }

  const tokens = normQuery.split(' ').filter(Boolean);
  const tokenExpansions = tokens.map((tok) => ({
    raw: tok,
    expanded: expandQueryToken(tok),
  }));

  const scored: { photo: InspirationPhoto; score: number; originalIdx: number }[] = [];

  for (let i = 0; i < indexed.length; i++) {
    const entry = indexed[i];
    if (excludedIds?.[entry.photo.id]) continue;
    if (collection !== 'all' && entry.photo.collection !== collection) continue;

    let totalScore = 0;
    let allTokensMatched = true;

    for (const { raw, expanded } of tokenExpansions) {
      if (entry.normTitleTr.includes(raw) || entry.normTitleEn.includes(raw)) {
        totalScore += 10;
      } else if (entry.normAll.includes(raw)) {
        totalScore += 6;
      } else {
        const synHit = expanded.some((syn) => syn !== raw && entry.normAll.includes(syn));
        if (synHit) {
          totalScore += 3;
        } else {
          allTokensMatched = false;
          break;
        }
      }
    }

    if (allTokensMatched) {
      // Bonus when full multi-word phrase matches directly
      if (tokens.length > 1 && entry.normAll.includes(normQuery)) {
        totalScore += 8;
      }
      scored.push({ photo: entry.photo, score: totalScore, originalIdx: i });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.originalIdx - b.originalIdx);
  return scored.map((s) => s.photo);
}

export function searchEditorialStickers(
  stickers: readonly EditorialSticker[],
  query: string
): EditorialSticker[] {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return [...stickers];
  const tokens = normQuery.split(' ').filter(Boolean);

  return stickers.filter((stk) => {
    const hay = normalizeSearchText(`${stk.labelTr} ${stk.labelEn} ${stk.tags}`);
    return tokens.every((tok) => {
      if (hay.includes(tok)) return true;
      return expandQueryToken(tok).some((syn) => hay.includes(syn));
    });
  });
}

export interface SearchSuggestionChip {
  query: string;
  label: string;
  collection?: InspirationCollectionId;
}

/**
 * Clickable recovery chips shown whenever a search query yields 0 results.
 */
export function getEmptySearchSuggestions(lang: Language): SearchSuggestionChip[] {
  if (lang === 'tr') {
    return [
      { query: 'paris', label: 'Paris & Seyahat' },
      { query: 'villa', label: 'Ev & Villa' },
      { query: 'yatırım', label: 'Yatırım & Para' },
      { query: 'spor', label: 'Spor & Yoga' },
      { query: 'uyku', label: 'Uyku & Huzur' },
      { query: 'düğün', label: 'Aşk & Düğün' },
      { query: 'kedi', label: 'Kedi & Köpek' },
      { query: 'kariyer', label: 'Kariyer & Mezuniyet' },
    ];
  }
  return [
    { query: 'paris', label: 'Paris & Travel' },
    { query: 'villa', label: 'Dream Home' },
    { query: 'investing', label: 'Wealth & Savings' },
    { query: 'pilates', label: 'Fitness & Yoga' },
    { query: 'sleep', label: 'Rest & Calm' },
    { query: 'wedding', label: 'Love & Wedding' },
    { query: 'cat', label: 'Cats & Dogs' },
    { query: 'career', label: 'Career & Study' },
  ];
}
