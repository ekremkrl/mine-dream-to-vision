import type { GoalCategory, Language } from '../types/board';

export interface InferredGoal {
  goalTitle: string;
  goalCategory: GoalCategory;
  targetMonth: number;
}

const NOISE_PREFIX_RE = /^(?:pin\s+by\s+[^:|-]+[:|-]\s*|image\s+of\s+|photo\s+of\s+)/i;

const CATEGORY_KEYWORDS: Record<GoalCategory, RegExp[]> = {
  travel: [
    /\b(?:travel|trip|flight|vacation|holiday|passport|visa|airport|roadtrip|backpack|island|coast|beach|resort|yacht|cruise|amalfi|italy|italya|paris|france|tokyo|japan|japonya|bali|santorini|greece|yunanistan|london|londra|new\s*york|madrid|barcelona|roma|rome|venice|venedik|lisbon|swiss|isviçre|alps|maldiv|kapadokya|cappadocia|bodrum|kaş|fethiye|seyahat|tatil|uçuş|bilet|pasaport|vize|rota|keşif|avrupa|gezi|sahil|deniz|kamp|karavan)\b/i,
  ],
  finance: [
    /\b(?:wealth|money|finance|financial|invest|investment|investing|savings|save|budget|income|salary|million|rich|luxury|porsche|ferrari|mercedes|bmw|audi|tesla|car|watch|rolex|gold|stock|crypto|bitcoin|dividend|freedom|passive|debt|mortgage|estate|house\s*key|para|finans|birikim|yatırım|gelir|maaş|bütçe|özgürlük|altın|borsa|hisse|araba|otomobil|otomobiller|lüks|saat|borç|ev\s*almak|daire|konut|mülk|servet)\b/i,
  ],
  career: [
    /\b(?:career|work|job|startup|founder|ceo|business|brand|company|studio|office|workspace|desk|macbook|laptop|promotion|client|launch|product|portfolio|agency|freelance|remote|design|developer|architect|doctor|lawyer|entrepreneur|boss|success|kariyer|iş|girişim|marka|şirket|stüdyo|ofis|çalışma|terfi|müşteri|lansman|proje|portföy|tasarım|yazılım|başarı|ekip|yönetici|kurucu|toplantı)\b/i,
  ],
  wellness: [
    /\b(?:wellness|health|healthy|fitness|gym|workout|pilates|yoga|run|running|marathon|swim|swimming|tennis|hike|hiking|sleep|skin|skincare|glow|nutrition|diet|salad|matcha|smoothie|water|detox|meditation|breath|calm|energy|body|strong|sport|sağlık|sağlıklı|spor|egzersiz|koşu|maraton|yüzme|tenis|yürüyüş|uyku|cilt|bakım|beslenme|diyet|meditasyon|nefes|huzur|enerji|denge|dinç|zinde|su\s*iç|detoks)\b/i,
  ],
  love: [
    /\b(?:love|romance|romantic|couple|partner|wedding|marriage|ring|family|friends|friendship|dinner|date|home|interior|decor|living\s*room|bedroom|kitchen|villa|apartment|cozy|garden|flowers|bouquet|candle|cat|dog|pet|aşk|sevgili|çift|evlilik|düğün|nişan|aile|arkadaş|dost|sofra|dekor|dekorasyon|salon|mutfak|yatak\s*odası|evim|balkon|bahçe|çiçek|mum|huzurlu\s*ev|kedi|köpek)\b/i,
  ],
  growth: [
    /\b(?:growth|learn|learning|study|book|books|reading|read|library|language|english|spanish|french|course|degree|university|graduate|master|art|paint|painting|music|piano|guitar|photography|journal|journaling|writing|mindset|confidence|discipline|habit|skill|creative|creativity|gelişim|öğren|kitap|okuma|kütüphane|dil|ingilizce|ispanyolca|fransızca|kurs|eğitim|üniversite|mezun|yüksek\s*lisans|resim|müzik|piyano|gitar|fotoğrafçılık|günlük|yazı|disiplin|alışkanlık|özgüven|yaratıcı|hobi)\b/i,
  ],
};

const MONTH_PATTERNS: { month: number; re: RegExp }[] = [
  { month: 1, re: /\b(?:january|jan|ocak)\b/i },
  { month: 2, re: /\b(?:february|feb|şubat|subat)\b/i },
  { month: 3, re: /\b(?:march|mar|mart)\b/i },
  { month: 4, re: /\b(?:april|apr|nisan|spring|bahar)\b/i },
  { month: 5, re: /\b(?:may|mayıs|mayis)\b/i },
  { month: 6, re: /\b(?:june|jun|haziran)\b/i },
  { month: 7, re: /\b(?:july|jul|temmuz|summer|yaz)\b/i },
  { month: 8, re: /\b(?:august|aug|ağustos|agustos)\b/i },
  { month: 9, re: /\b(?:september|sep|sept|eylül|eylul)\b/i },
  { month: 10, re: /\b(?:october|oct|ekim|autumn|fall|sonbahar)\b/i },
  { month: 11, re: /\b(?:november|nov|kasım|kasim)\b/i },
  { month: 12, re: /\b(?:december|dec|aralık|aralik|winter|kış|kis)\b/i },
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

  // Strip trailing separators or lone quotes
  text = text.replace(/^[\s\-–—|·•:,]+|[\s\-–—|·•:,]+$/g, '').trim();
  if (text.length > 68) {
    text = `${text.slice(0, 65).trim()}…`;
  }
  return text;
}

/**
 * Classifies a Pinterest pin title, Polaroid caption, or user note into one of MINE's
 * 6 life areas + an appropriate target month so boards sync meaningfully with Monthly Plan.
 */
export function classifyGoalCategory(rawText: string): GoalCategory | null {
  const normalized = (rawText || '').trim();
  if (normalized.length < 2) return null;

  let bestCat: GoalCategory | null = null;
  let bestScore = 0;

  for (const [cat, patterns] of Object.entries(CATEGORY_KEYWORDS) as [GoalCategory, RegExp[]][]) {
    let score = 0;
    for (const re of patterns) {
      const globalRe = new RegExp(re.source, 'gi');
      const matches = normalized.match(globalRe);
      if (matches) score += matches.length;
    }
    if (score > bestScore) {
      bestScore = score;
      bestCat = cat;
    }
  }

  return bestCat;
}

export function inferTargetMonth(rawText: string, category: GoalCategory): number {
  for (const { month, re } of MONTH_PATTERNS) {
    if (re.test(rawText)) return month;
  }
  return DEFAULT_CATEGORY_MONTH[category];
}

/**
 * Produces a complete inferred goal object from freeform text (Pinterest title, caption, or note).
 * Returns null if the text is empty/meaningless or generic noise (e.g. "IMG_4821", "Pinterest").
 */
export function inferGoalFromText(rawText: string, _lang: Language = 'tr'): InferredGoal | null {
  const cleaned = cleanGoalLabel(rawText);
  if (cleaned.length < 3) return null;
  if (/^(?:img[_-]?\d+|dsc[_-]?\d+|photo|image|pinterest|pin|screenshot|untitled|whatsapp\s+image)/i.test(cleaned)) {
    return null;
  }

  const matchedCat = classifyGoalCategory(rawText) || classifyGoalCategory(cleaned);
  // Only auto-assign when we actually recognize a clear category OR if the text is clearly a personal intention
  const goalCategory: GoalCategory = matchedCat || 'growth';
  const targetMonth = inferTargetMonth(rawText, goalCategory);

  return {
    goalTitle: cleaned,
    goalCategory,
    targetMonth,
  };
}
