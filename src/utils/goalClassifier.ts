import type { GoalCategory, Language } from '../types/board';

export interface InferredGoal {
  goalTitle: string;
  goalCategory: GoalCategory;
  targetMonth: number;
}

const NOISE_PREFIX_RE = /^(?:pin\s+by\s+[^:|-]+[:|-]\s*|image\s+of\s+|photo\s+of\s+)/i;

function normalizeTurkishLower(raw: string): string {
  // Normalize with Turkish locale first so uppercase 'İ' -> 'i' (never 'i\u0307'!) and 'I' -> 'ı'/'i' cleanly
  return (raw || '')
    .replace(/İ/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFC');
}

function buildUnicodeKeywordRegex(terms: string[]): RegExp {
  const escaped = terms.map((term) => term.replace(/\s+/g, '\\s+')).join('|');
  // True Unicode word boundaries so Turkish diacritics (ç, ğ, ı, ö, ş, ü) work 100% accurately
  // and prevent false positives like "paraşüt" -> "para", "yazı" -> "yaz", "işte" -> "iş"
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped})(?![\\p{L}\\p{N}])`, 'gu');
}

const CATEGORY_KEYWORDS: Record<GoalCategory, RegExp> = {
  travel: buildUnicodeKeywordRegex([
    'travel', 'trip', 'flight', 'vacation', 'holiday', 'passport', 'visa', 'airport',
    'roadtrip', 'backpack', 'island', 'coast', 'beach', 'resort', 'yacht', 'cruise',
    'amalfi', 'italy', 'italya', 'paris', 'france', 'fransa', 'tokyo', 'japan', 'japonya',
    'bali', 'santorini', 'greece', 'yunanistan', 'naoussa', 'paros', 'mykonos', 'london',
    'londra', 'new york', 'madrid', 'barcelona', 'roma', 'rome', 'venice', 'venedik',
    'lisbon', 'lizbon', 'swiss', 'isviçre', 'alps', 'maldiv', 'maldivler', 'kapadokya',
    'cappadocia', 'bodrum', 'kaş', 'fethiye', 'seyahat', 'seyahatler', 'tatil', 'tatili',
    'uçuş', 'bilet', 'pasaport', 'vize', 'rota', 'keşif', 'avrupa', 'gezi', 'sahil',
    'deniz', 'kamp', 'karavan', 'yurt dışı', 'yurtdışı',
  ]),
  finance: buildUnicodeKeywordRegex([
    'wealth', 'money', 'finance', 'financial', 'invest', 'investment', 'investing',
    'savings', 'save', 'budget', 'income', 'salary', 'million', 'rich', 'luxury',
    'porsche', 'ferrari', 'mercedes', 'bmw', 'audi', 'tesla', 'car', 'watch', 'rolex',
    'gold', 'stock', 'crypto', 'bitcoin', 'dividend', 'freedom', 'passive', 'debt',
    'mortgage', 'estate', 'house key', 'para', 'finans', 'finansal', 'birikim', 'yatırım',
    'yatırımlar', 'gelir', 'maaş', 'bütçe', 'özgürlük', 'altın', 'borsa', 'hisse', 'araba',
    'otomobil', 'lüks', 'saat', 'borç', 'ev almak', 'daire', 'konut', 'mülk', 'servet',
    'ekonomi', 'tasarruf',
  ]),
  career: buildUnicodeKeywordRegex([
    'career', 'work', 'job', 'startup', 'founder', 'ceo', 'business', 'brand', 'company',
    'studio', 'office', 'workspace', 'desk', 'macbook', 'laptop', 'promotion', 'client',
    'launch', 'product', 'portfolio', 'agency', 'freelance', 'remote', 'design', 'developer',
    'architect', 'doctor', 'lawyer', 'entrepreneur', 'boss', 'success', 'kariyer', 'iş',
    'işimi', 'işim', 'girişim', 'girişimci', 'marka', 'markam', 'şirket', 'şirketim',
    'stüdyo', 'stüdyom', 'ofis', 'çalışma', 'terfi', 'müşteri', 'lansman', 'proje',
    'portföy', 'tasarım', 'yazılım', 'başarı', 'ekip', 'yönetici', 'kurucu', 'toplantı',
  ]),
  wellness: buildUnicodeKeywordRegex([
    'wellness', 'health', 'healthy', 'fitness', 'gym', 'workout', 'pilates', 'yoga', 'run',
    'running', 'marathon', 'swim', 'swimming', 'tennis', 'hike', 'hiking', 'sleep', 'skin',
    'skincare', 'glow', 'nutrition', 'diet', 'salad', 'matcha', 'smoothie', 'water', 'detox',
    'meditation', 'breath', 'calm', 'energy', 'body', 'strong', 'sport', 'sağlık', 'sağlıklı',
    'spor', 'egzersiz', 'koşu', 'maraton', 'yüzme', 'tenis', 'yürüyüş', 'uyku', 'cilt',
    'bakım', 'beslenme', 'diyet', 'meditasyon', 'nefes', 'huzur', 'enerji', 'denge', 'dinç',
    'zinde', 'su iç', 'detoks', 'antrenman',
  ]),
  love: buildUnicodeKeywordRegex([
    'love', 'romance', 'romantic', 'couple', 'partner', 'wedding', 'marriage', 'ring',
    'family', 'friends', 'friendship', 'dinner', 'date', 'home', 'interior', 'decor',
    'living room', 'bedroom', 'kitchen', 'villa', 'apartment', 'cozy', 'garden', 'flowers',
    'bouquet', 'candle', 'cat', 'dog', 'pet', 'aşk', 'sevgili', 'çift', 'evlilik', 'düğün',
    'nişan', 'aile', 'arkadaş', 'dost', 'sofra', 'dekor', 'dekorasyon', 'salon', 'mutfak',
    'yatak odası', 'evim', 'balkon', 'bahçe', 'çiçek', 'mum', 'huzurlu ev', 'kedi', 'köpek',
  ]),
  growth: buildUnicodeKeywordRegex([
    'growth', 'learn', 'learning', 'study', 'book', 'books', 'reading', 'read', 'library',
    'language', 'english', 'spanish', 'french', 'course', 'degree', 'university', 'graduate',
    'master', 'art', 'paint', 'painting', 'music', 'piano', 'guitar', 'photography', 'journal',
    'journaling', 'writing', 'mindset', 'confidence', 'discipline', 'habit', 'skill',
    'creative', 'creativity', 'gelişim', 'öğren', 'öğrenmek', 'kitap', 'okuma', 'okumak',
    'kütüphane', 'dil', 'ingilizce', 'ispanyolca', 'fransızca', 'almanca', 'kurs', 'eğitim',
    'üniversite', 'mezun', 'yüksek lisans', 'resim', 'müzik', 'piyano', 'gitar',
    'fotoğrafçılık', 'günlük', 'yazı', 'disiplin', 'alışkanlık', 'özgüven', 'yaratıcı', 'hobi',
  ]),
};

const MONTH_PATTERNS: { month: number; re: RegExp }[] = [
  { month: 1, re: buildUnicodeKeywordRegex(['january', 'jan', 'ocak', 'ocakta']) },
  { month: 2, re: buildUnicodeKeywordRegex(['february', 'feb', 'şubat', 'subat', 'şubatta']) },
  { month: 3, re: buildUnicodeKeywordRegex(['march', 'mar', 'mart', 'martta']) },
  { month: 4, re: buildUnicodeKeywordRegex(['april', 'apr', 'nisan', 'nisanda', 'spring', 'ilkbahar']) },
  { month: 5, re: buildUnicodeKeywordRegex(['may', 'mayıs', 'mayis', 'mayısta']) },
  { month: 6, re: buildUnicodeKeywordRegex(['june', 'jun', 'haziran', 'haziranda']) },
  { month: 7, re: buildUnicodeKeywordRegex(['july', 'jul', 'temmuz', 'temmuzda', 'summer', 'yaz', 'yazın']) },
  { month: 8, re: buildUnicodeKeywordRegex(['august', 'aug', 'ağustos', 'agustos', 'ağustosta']) },
  { month: 9, re: buildUnicodeKeywordRegex(['september', 'sep', 'sept', 'eylül', 'eylul', 'eylülde']) },
  { month: 10, re: buildUnicodeKeywordRegex(['october', 'oct', 'ekim', 'ekimde', 'autumn', 'fall', 'sonbahar']) },
  { month: 11, re: buildUnicodeKeywordRegex(['november', 'nov', 'kasım', 'kasim', 'kasımda']) },
  { month: 12, re: buildUnicodeKeywordRegex(['december', 'dec', 'aralık', 'aralik', 'aralıkta', 'winter', 'kış', 'kis', 'kışın']) },
];

const DEFAULT_CATEGORY_MONTH: Record<GoalCategory, number> = {
  wellness: 2,
  career: 3,
  growth: 4,
  finance: 5,
  travel: 7,
  love: 9,
};

/**
 * Strips hashtags, raw URLs, boilerplate prefixes, and noisy punctuation from pin titles / captions.
 */
export function cleanGoalLabel(rawText: string): string {
  if (!rawText) return '';
  let text = rawText
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/#[\p{L}\p{N}_]+/gu, ' ')
    .replace(NOISE_PREFIX_RE, '')
    .replace(/\s+/g, ' ')
    .trim();

  text = text.replace(/^[\s\-–—|·•:,]+|[\s\-–—|·•:,]+$/g, '').trim();
  if (text.length > 68) {
    text = `${text.slice(0, 65).trim()}…`;
  }
  return text;
}

/**
 * Classifies a Pinterest pin title, Polaroid caption, or user note into one of MINE's
 * 6 life areas using full Unicode word boundaries & Turkish locale lowercasing.
 */
export function classifyGoalCategory(rawText: string): GoalCategory | null {
  const normalized = normalizeTurkishLower(rawText).trim();
  if (normalized.length < 2) return null;

  let bestCat: GoalCategory | null = null;
  let bestScore = 0;

  for (const [cat, re] of Object.entries(CATEGORY_KEYWORDS) as [GoalCategory, RegExp][]) {
    re.lastIndex = 0;
    const matches = normalized.match(re);
    const score = matches ? matches.length : 0;
    if (score > bestScore) {
      bestScore = score;
      bestCat = cat;
    }
  }

  return bestCat;
}

export function inferTargetMonth(rawText: string, category: GoalCategory): number {
  const normalized = normalizeTurkishLower(rawText);
  for (const { month, re } of MONTH_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(normalized)) return month;
  }
  return DEFAULT_CATEGORY_MONTH[category];
}

/**
 * Produces a complete inferred goal object ONLY when a genuine life-area keyword matches.
 * Unrecognized / e-commerce Pinterest titles return null so they never pollute Monthly Plan
 * with nonsense tasks — instead they appear cleanly in the 10-second Quick-Tag card!
 */
export function inferGoalFromText(rawText: string, _lang: Language = 'tr'): InferredGoal | null {
  const cleaned = cleanGoalLabel(rawText);
  if (cleaned.length < 3) return null;
  if (/^(?:img[_-]?\d+|dsc[_-]?\d+|photo|image|pinterest|pin|screenshot|untitled|whatsapp\s+image)/i.test(cleaned)) {
    return null;
  }

  const matchedCat = classifyGoalCategory(rawText) || classifyGoalCategory(cleaned);
  if (!matchedCat) return null;

  const targetMonth = inferTargetMonth(rawText, matchedCat);
  return {
    goalTitle: cleaned,
    goalCategory: matchedCat,
    targetMonth,
  };
}
