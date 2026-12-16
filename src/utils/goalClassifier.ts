import type { GoalCategory, Language, MetaSource, PlanKind } from '../types/board';

export interface InferredGoal {
  goalTitle: string;
  goalCategory: GoalCategory;
  targetMonth: number;
}

export type IntentConfidence = 'high' | 'medium' | 'low';

export interface IntentDisambiguationOption {
  id: string;
  planKind: PlanKind;
  labelTr: string;
  labelEn: string;
  tone?: 'singular' | 'plural';
}

export interface GoalIntentClassification {
  planKind: PlanKind;
  confidence: IntentConfidence;
  suggestedCategory: GoalCategory;
  /** Only set when the text explicitly names a month or season; never fabricates a user choice */
  explicitMonth?: number;
  isPluralWe: boolean;
  isAmbiguous: boolean;
  clarificationPromptTr?: string;
  clarificationPromptEn?: string;
  options?: IntentDisambiguationOption[];
}

export interface ClassifyGoalIntentInput {
  title: string;
  why?: string;
  manualCategory?: GoalCategory;
  categorySource?: MetaSource;
  manualPlanKind?: PlanKind;
  kindSource?: MetaSource;
}

const NOISE_PREFIX_RE = /^(?:pin\s+by\s+[^:|-]+[:|-]\s*|image\s+of\s+|photo\s+of\s+)/i;

export function normalizeTurkishLower(raw: string): string {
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

/** Matches a stem even when Turkish apostrophe-case suffix follows (e.g. "italya'ya", "paris'te", "tokyo'ya") */
function buildPlaceOrStemRegex(terms: string[]): RegExp {
  const escaped = terms.map((term) => term.replace(/\s+/g, '\\s+')).join('|');
  return new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${escaped})(?:['’][\\p{L}]{1,5})?(?![\\p{L}\\p{N}])`,
    'gu'
  );
}

const CATEGORY_KEYWORDS: Record<GoalCategory, RegExp> = {
  travel: buildPlaceOrStemRegex([
    'travel', 'trip', 'flight', 'vacation', 'holiday', 'passport', 'visa', 'airport',
    'roadtrip', 'backpack', 'island', 'coast', 'beach', 'resort', 'yacht', 'cruise',
    'amalfi', 'italy', 'italya', 'paris', 'france', 'fransa', 'tokyo', 'japan', 'japonya',
    'bali', 'santorini', 'greece', 'yunanistan', 'naoussa', 'paros', 'mykonos', 'london',
    'londra', 'new york', 'madrid', 'barcelona', 'roma', 'rome', 'venice', 'venedik',
    'lisbon', 'lizbon', 'swiss', 'isviçre', 'alps', 'maldiv', 'maldivler', 'kapadokya',
    'cappadocia', 'bodrum', 'kaş', 'fethiye', 'seyahat', 'seyahatler', 'seyahati', 'tatil',
    'tatili', 'uçuş', 'bilet', 'pasaport', 'vize', 'rota', 'keşif', 'avrupa', 'gezi',
    'sahil', 'deniz', 'kamp', 'karavan', 'yurt dışı', 'yurtdışı',
  ]),
  finance: buildUnicodeKeywordRegex([
    'wealth', 'money', 'finance', 'financial', 'invest', 'investment', 'investing',
    'savings', 'save', 'saving', 'budget', 'income', 'salary', 'million', 'rich', 'luxury',
    'porsche', 'ferrari', 'mercedes', 'bmw', 'audi', 'tesla', 'car', 'watch', 'rolex',
    'gold', 'stock', 'crypto', 'bitcoin', 'dividend', 'freedom', 'passive', 'debt',
    'mortgage', 'estate', 'house key', 'para', 'finans', 'finansal', 'birikim', 'biriktirmek',
    'yatırım', 'yatırımlar', 'gelir', 'maaş', 'bütçe', 'özgürlük', 'altın', 'borsa', 'hisse',
    'araba', 'otomobil', 'lüks', 'saat', 'borç', 'ev almak', 'daire', 'konut', 'mülk',
    'servet', 'ekonomi', 'tasarruf',
  ]),
  career: buildUnicodeKeywordRegex([
    'career', 'work', 'job', 'startup', 'founder', 'ceo', 'business', 'brand', 'company',
    'studio', 'office', 'workspace', 'desk', 'macbook', 'laptop', 'promotion', 'client',
    'launch', 'product', 'portfolio', 'agency', 'freelance', 'remote', 'design', 'developer',
    'architect', 'doctor', 'lawyer', 'entrepreneur', 'boss', 'success', 'kariyer', 'iş',
    'işimi', 'işim', 'işimiz', 'işimizi', 'girişim', 'girişimci', 'marka', 'markam',
    'şirket', 'şirketim', 'stüdyo', 'stüdyom', 'ofis', 'çalışma', 'terfi', 'müşteri',
    'lansman', 'proje', 'projem', 'portföy', 'tasarım', 'yazılım', 'başarı', 'başarıyı',
    'ekip', 'yönetici', 'kurucu', 'toplantı',
  ]),
  wellness: buildUnicodeKeywordRegex([
    'wellness', 'health', 'healthy', 'fitness', 'gym', 'workout', 'pilates', 'yoga', 'run',
    'running', 'marathon', '5k', '10k', 'swim', 'swimming', 'tennis', 'hike', 'hiking',
    'sleep', 'skin', 'skincare', 'glow', 'nutrition', 'diet', 'salad', 'matcha', 'smoothie',
    'water', 'detox', 'meditation', 'breath', 'calm', 'energy', 'body', 'strong', 'sport',
    'pull-up', 'pullup', 'pullups', 'barfiks', 'şınav', 'mekik', 'sağlık', 'sağlıklı',
    'spor', 'egzersiz', 'koşu', 'koşmak', 'maraton', 'yüzme', 'tenis', 'yürüyüş', 'uyku',
    'cilt', 'bakım', 'beslenme', 'diyet', 'meditasyon', 'nefes', 'huzur', 'enerji', 'denge',
    'dinç', 'zinde', 'su iç', 'detoks', 'antrenman', 'rutin', 'rutini',
  ]),
  love: buildUnicodeKeywordRegex([
    'love', 'romance', 'romantic', 'couple', 'partner', 'wedding', 'marriage', 'ring',
    'family', 'friends', 'friendship', 'dinner', 'date', 'home', 'interior', 'decor',
    'living room', 'bedroom', 'kitchen', 'villa', 'apartment', 'cozy', 'garden', 'flowers',
    'bouquet', 'candle', 'cat', 'dog', 'pet', 'golden retriever', 'puppy', 'kitten',
    'aşk', 'sevgili', 'çift', 'evlilik', 'düğün', 'nişan', 'aile', 'arkadaş', 'dost',
    'sofra', 'dekor', 'dekorasyon', 'salon', 'mutfak', 'yatak odası', 'evim', 'eve taşınmak',
    'taşınmak', 'balkon', 'bahçe', 'çiçek', 'mum', 'huzurlu ev', 'kedi', 'köpek',
    'sahiplenmek',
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
  { month: 1, re: buildPlaceOrStemRegex(['january', 'jan', 'ocak', 'ocakta']) },
  { month: 2, re: buildPlaceOrStemRegex(['february', 'feb', 'şubat', 'subat', 'şubatta']) },
  { month: 3, re: buildPlaceOrStemRegex(['march', 'mar', 'mart', 'martta']) },
  { month: 4, re: buildPlaceOrStemRegex(['april', 'apr', 'nisan', 'nisanda', 'spring', 'ilkbahar']) },
  { month: 5, re: buildPlaceOrStemRegex(['may', 'mayıs', 'mayis', 'mayısta']) },
  { month: 6, re: buildPlaceOrStemRegex(['june', 'jun', 'haziran', 'haziranda']) },
  { month: 7, re: buildPlaceOrStemRegex(['july', 'jul', 'temmuz', 'temmuzda', 'summer', 'yaz', 'yazın']) },
  { month: 8, re: buildPlaceOrStemRegex(['august', 'aug', 'ağustos', 'agustos', 'ağustosta']) },
  { month: 9, re: buildPlaceOrStemRegex(['september', 'sep', 'sept', 'eylül', 'eylul', 'eylülde']) },
  { month: 10, re: buildPlaceOrStemRegex(['october', 'oct', 'ekim', 'ekimde', 'autumn', 'fall', 'sonbahar']) },
  { month: 11, re: buildPlaceOrStemRegex(['november', 'nov', 'kasım', 'kasim', 'kasımda']) },
  { month: 12, re: buildPlaceOrStemRegex(['december', 'dec', 'aralık', 'aralik', 'aralıkta', 'winter', 'kış', 'kis', 'kışın']) },
];

const DEFAULT_CATEGORY_MONTH: Record<GoalCategory, number> = {
  wellness: 2,
  career: 3,
  growth: 4,
  finance: 5,
  travel: 7,
  love: 9,
};

// V2 Intent Pattern Matchers (explicit actions & objects with strict Unicode boundaries)
const PLURAL_WE_RE = buildUnicodeKeywordRegex([
  'birlikte',
  'bizim',
  'biz',
  'kurduğumuz',
  'kutlayacağız',
  'yapacağız',
  'gideceğiz',
  'taşınacağız',
  'alacağız',
  'başaracağız',
  'büyüteceğiz',
  'işimiz',
  'işimizi',
  'evimiz',
  'evimizi',
  'markamız',
  'projemiz',
  'hayalimiz',
  'together',
  'our',
  'we',
]);

const SAVINGS_ACTION_RE = buildUnicodeKeywordRegex([
  'biriktirmek',
  'biriktir',
  'birikim',
  'tasarruf',
  'kenara koymak',
  'fon oluşturmak',
  'borç kapatmak',
  'borçsuz',
  'yatırım',
  'yatırımlar',
  'save',
  'saving',
  'savings',
  'emergency fund',
  'debt free',
  'invest',
  'investment',
  'passive income',
  'finansal özgürlük',
  'financial freedom',
]);

const CURRENCY_AMOUNT_RE =
  /(?:^|[^\p{L}\p{N}])(?:\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?\s*(?:k|m|bin|milyon))\s*(?:tl|₺|usd|\$|eur|€|gbp|£)?(?![\p{L}\p{N}])/iu;

const EXPLICIT_PURCHASE_ACTION_RE = buildUnicodeKeywordRegex([
  'satın almak',
  'satın al',
  'ev almak',
  'evimi almak',
  'daire almak',
  'araba almak',
  'saat almak',
  'buy',
  'buying',
  'purchase',
  'own a',
]);

const SOFT_ACQUIRE_ACTION_RE = buildUnicodeKeywordRegex(['almak', 'sahip olmak']);

const BUYABLE_OBJECT_RE = buildUnicodeKeywordRegex([
  'porsche',
  'ferrari',
  'mercedes',
  'bmw',
  'audi',
  'tesla',
  'araba',
  'arabamı',
  'otomobil',
  'car',
  'motosiklet',
  'motorcycle',
  'vespa',
  'bisiklet',
  'bicycle',
  'rolex',
  'saat',
  'watch',
  'ev',
  'evimi',
  'daire',
  'konut',
  'house',
  'apartment',
  'macbook',
  'laptop',
  'kamera',
  'camera',
  'çanta',
  'bag',
  'mücevher',
  'jewelry',
]);

const PET_RE = buildUnicodeKeywordRegex([
  'sahiplenmek',
  'sahiplen',
  'golden retriever',
  'retriever',
  'doberman',
  'chihuahua',
  'poodle',
  'köpek',
  'kedi',
  'tavşan',
  'papağan',
  'hamster',
  'evcil hayvan',
  'dog',
  'puppy',
  'rescue dog',
  'cat',
  'kitten',
  'rescue cat',
  'rabbit',
  'bunny',
  'parrot',
  'pet',
  'adopt a dog',
  'adopt a cat',
  'adopt a pet',
]);

const PET_ACTION_RE = buildUnicodeKeywordRegex([
  'sahiplenmek',
  'sahiplen',
  'beslemek',
  'bakmak',
  'adopt',
  'adoption',
]);

const HOME_ACTION_RE = buildUnicodeKeywordRegex([
  'eve taşınmak',
  'evime taşınmak',
  'taşınmak',
  'taşınma',
  'dekor',
  'dekorasyon',
  'yenilemek',
  'düzenlemek',
  'bahçeye çevirmek',
  'move in',
  'moving in',
  'redecorate',
  'renovate',
  'redesign',
  'apartment decor',
]);

const HOME_SPACE_NOUN_RE = buildUnicodeKeywordRegex([
  'salon',
  'salonum',
  'salonumu',
  'mutfak',
  'mutfağım',
  'mutfağımı',
  'yatak odası',
  'odam',
  'odamı',
  'balkon',
  'balkonum',
  'balkonumu',
  'bahçe',
  'bahçem',
  'bahçeye',
  'yaşam alanı',
  'huzurlu ev',
  'okuma köşesi',
  'çalışma köşesi',
  'interior',
  'living room',
  'bedroom',
  'kitchen',
  'balcony',
  'reading nook',
  'home corner',
]);

const VILLA_AMBIGUOUS_RE = buildUnicodeKeywordRegex([
  'villa',
  'sahil evi',
  'yazlık',
  'beach house',
  'coastal villa',
]);

const TRIP_ACTION_RE = buildUnicodeKeywordRegex([
  'gitmek',
  'seyahat',
  'seyahati',
  'seyahatler',
  'tatil',
  'tatili',
  'gezi',
  'gezisi',
  'yolculuk',
  'yolculuğu',
  'kaçamak',
  'kaçamağı',
  'rota',
  'uçuş',
  'trip',
  'travel',
  'vacation',
  'getaway',
  'holiday',
  'visit',
  'roadtrip',
  'explore',
  'safari',
  'yurt dışı',
  'yurtdışı',
]);

const TRIP_PLACE_RE = buildPlaceOrStemRegex([
  'italya', 'italy', 'amalfi', 'paris', 'fransa', 'france', 'tokyo', 'kyoto', 'japonya', 'japan',
  'bali', 'santorini', 'yunanistan', 'greece', 'mykonos', 'londra', 'london', 'new york',
  'madrid', 'barcelona', 'roma', 'rome', 'venedik', 'venice', 'floransa', 'florence', 'milano', 'milan',
  'lizbon', 'lisbon', 'portekiz', 'portugal', 'isviçre', 'swiss', 'izlanda', 'iceland',
  'norveç', 'norway', 'iskoçya', 'scotland', 'prag', 'prague', 'viyana', 'vienna', 'amsterdam', 'berlin',
  'seul', 'seoul', 'kore', 'korea', 'fas', 'morocco', 'tayland', 'thailand', 'peru', 'sidney', 'sydney',
  'kuzey ışıkları', 'kuzey ışıklarını', 'northern lights', 'aurora',
  'maldiv', 'maldivler', 'kapadokya', 'cappadocia', 'bodrum', 'kaş', 'fethiye', 'alaçatı', 'çeşme',
  'ege', 'akdeniz', 'avrupa', 'europe',
]);

const PERFORMANCE_RE = buildUnicodeKeywordRegex([
  'barfiks',
  'şınav',
  'mekik',
  'maraton',
  'yarı maraton',
  'koşu yarışı',
  'triatlon',
  '5k',
  '10k',
  '21k',
  '42k',
  'pull-up',
  'pullup',
  'pullups',
  'push-up',
  'pushup',
  'pushups',
  'handstand',
  'amuda kalkmak',
  'marathon',
  'half marathon',
  'triathlon',
  'deadlift',
  'squat',
  'bench press',
  'rekor',
  'derece',
  'kilo vermek',
  'kas yapmak',
  'çekmek',
]);

const NUMERIC_PERF_RE =
  /(?:^|[^\p{L}\p{N}])\d+\s*(?:barfiks|şınav|mekik|km|k|kg|dk|pull-?ups?|push-?ups?|miles?)(?![\p{L}\p{N}])/iu;

const HABIT_RE = buildUnicodeKeywordRegex([
  'rutin',
  'rutini',
  'rutinim',
  'ritüel',
  'ritüeli',
  'alışkanlık',
  'alışkanlığı',
  'her gün',
  'her sabah',
  'her akşam',
  'her gece',
  'haftada',
  'düzenli',
  'uyku düzeni',
  'uyumak',
  'ekran detoksu',
  'temiz beslenme',
  'pilates',
  'yoga',
  'meditasyon',
  'su içmek',
  'daha çok su',
  'günlük tutmak',
  'yürüyüş yapmak',
  'sabah yürüyüşü',
  'esneme',
  'routine',
  'ritual',
  'habit',
  'daily',
  'weekly',
  'every morning',
  'each morning',
  'every day',
  'every night',
  'before bed',
  'sleep schedule',
  'deep sleep',
  'slow mornings',
  'skincare',
  'more water',
  'stretch',
  'stretching',
  'journaling',
  'morning walk',
]);

const SKILL_RE = buildUnicodeKeywordRegex([
  'öğrenmek',
  'öğren',
  'dil öğrenmek',
  'ingilizce',
  'ispanyolca',
  'fransızca',
  'almanca',
  'japonca',
  'piyano',
  'gitar',
  'keman',
  'resim',
  'sulu boya',
  'çizim',
  'seramik',
  'ekşi maya',
  'fotoğrafçılık',
  'yazılım öğrenmek',
  'kodlama',
  'sertifika',
  'kurs',
  'eğitim',
  'yüksek lisans',
  'okumak',
  'kitap bitirmek',
  'learn',
  'learning',
  'fluent',
  'english',
  'spanish',
  'french',
  'piano',
  'guitar',
  'violin',
  'watercolor',
  'pottery',
  'ceramics',
  'sourdough',
  'baking',
  'photography',
  'film editing',
  'drawing',
  'coding',
  'course',
  'degree',
  'master',
  'skill',
  'study',
  'read',
]);

const PROJECT_RE = buildUnicodeKeywordRegex([
  'kurmak',
  'kurup',
  'kurduğumuz',
  'büyütmek',
  'ölçeklemek',
  'lansman',
  'yayınlamak',
  'tanıtmak',
  'başarı',
  'başarıyı',
  'girişim',
  'startup',
  'marka',
  'markam',
  'markamı',
  'şirket',
  'şirketim',
  'stüdyo',
  'stüdyom',
  'stüdyomu',
  'atölye',
  'atölyem',
  'atölyemi',
  'koleksiyon',
  'koleksiyonum',
  'koleksiyonumu',
  'ürünüm',
  'ürünümü',
  'proje',
  'projem',
  'projemi',
  'portföy',
  'portföyü',
  'müşteri',
  'terfi',
  'sergi',
  'kitap yazmak',
  'sahnede konuşma',
  'launch',
  'publish',
  'podcast',
  'exhibition',
  'write a book',
  'scale',
  'founder',
  'product',
  'business',
  'brand',
  'studio',
  'agency',
  'portfolio',
  'promotion',
  'keynote',
  'ship',
]);

const CELEBRATION_OR_REL_RE = buildUnicodeKeywordRegex([
  'kutlayacağız',
  'kutlamak',
  'kutlama',
  'randevu',
  'sevgili',
  'sevgilimle',
  'aşk',
  'ilişki',
  'çift',
  'evlilik',
  'evlenmek',
  'düğün',
  'nişan',
  'yıldönümü',
  'aile',
  'ailem',
  'ailemle',
  'aileyle',
  'annemle',
  'babamla',
  'kardeşimle',
  'eşimle',
  'arkadaş',
  'arkadaşlar',
  'arkadaşlarla',
  'dostlarla',
  'sevdiklerimle',
  'sofra',
  'sofralar',
  'sofraları',
  'birlikte zaman',
  'vakit geçirmek',
  'zaman geçirmek',
  'celebrate',
  'celebration',
  'date',
  'date night',
  'wedding',
  'marriage',
  'get married',
  'anniversary',
  'relationship',
  'soulmate',
  'partner',
  'couple',
  'family',
  'mom',
  'dad',
  'parents',
  'friends',
  'best friends',
  'quality time',
  'dinner',
  'loved ones',
]);

const AESTHETIC_OR_VAGUE_RE = buildUnicodeKeywordRegex([
  'outfit',
  'aesthetic',
  'vibe',
  'vibes',
  'mood',
  'moodboard',
  'style',
  'lookbook',
  'old money',
  'quiet luxury',
  'soft life',
  'era',
  'wallpaper',
  'inspo',
  'bir gün belki',
  'belki',
  'someday',
  'maybe',
  'pin by',
]);

const PLAN_KIND_DEFAULT_CATEGORY: Record<PlanKind, GoalCategory> = {
  purchase: 'finance',
  trip: 'travel',
  habit: 'wellness',
  performance: 'wellness',
  savings: 'finance',
  project: 'career',
  skill: 'growth',
  relationship: 'love',
  home: 'love',
  pet: 'love',
  general: 'growth',
};

function hasMatch(re: RegExp, text: string): boolean {
  re.lastIndex = 0;
  return re.test(text);
}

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

/**
 * Returns a month (1..12) ONLY when the text explicitly mentions a month or season.
 * Returns null otherwise so V2 UI never pretends a default fallback was chosen by the user.
 */
export function extractExplicitMonth(rawText: string): number | null {
  const normalized = normalizeTurkishLower(rawText);
  if (normalized.length < 2) return null;
  for (const { month, re } of MONTH_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(normalized)) return month;
  }
  return null;
}

export function inferTargetMonth(rawText: string, category: GoalCategory): number {
  const explicit = extractExplicitMonth(rawText);
  if (explicit !== null) return explicit;
  return DEFAULT_CATEGORY_MONTH[category];
}

/**
 * V2 Intent Classifier — resolves PlanKind, confidence, plural tone, and optional disambiguation
 * strictly honoring priority order:
 * 1) manual planKind selection -> 2) explicit action/verb phrase -> 3) object + local context
 * -> 4) manual category hint -> 5) ambiguous / general fallback.
 * Never overwrites manual selections or fabricates certainty on weak brand/aesthetic cues.
 */
export function classifyGoalIntent(input: ClassifyGoalIntentInput): GoalIntentClassification {
  const cleanTitle = (input.title || '').trim();
  const cleanWhy = (input.why || '').trim();
  const titleNorm = normalizeTurkishLower(cleanTitle);
  const titleNormNoHash = titleNorm.replace(/#/g, ' ');
  const combinedNorm = normalizeTurkishLower(`${cleanTitle} ${cleanWhy}`).trim();
  const explicitMonth = extractExplicitMonth(`${cleanTitle} ${cleanWhy}`) ?? undefined;
  const isPluralWe = hasMatch(PLURAL_WE_RE, combinedNorm);

  const detectedCatFromText = classifyGoalCategory(combinedNorm);
  const manualCat = input.manualCategory;
  const preserveCategory = (fallbackCat: GoalCategory): GoalCategory =>
    manualCat && input.categorySource === 'manual'
      ? manualCat
      : manualCat || detectedCatFromText || fallbackCat;

  // Empty, camera filename (IMG_1234), or emoji-only / punctuation-only text -> always ambiguous general
  const hasLettersOrDigits = /[\p{L}\p{N}]/u.test(cleanTitle);
  const isCameraFileName =
    /^(?:img[_-]?\d+|dsc[_-]?\d+|pxl[_-]?\d+|photo[_-]?\d+|screenshot[\s_-]?\d*|whatsapp\s+image)/i.test(
      cleanTitle
    );
  if (!hasLettersOrDigits || isCameraFileName) {
    return {
      planKind:
        input.manualPlanKind && input.kindSource === 'manual' ? input.manualPlanKind : 'general',
      confidence: input.manualPlanKind && input.kindSource === 'manual' ? 'high' : 'low',
      suggestedCategory: preserveCategory('growth'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: !(input.manualPlanKind && input.kindSource === 'manual'),
    };
  }

  // Priority 1: Explicit manual planKind ALWAYS wins
  if (input.manualPlanKind && input.kindSource === 'manual') {
    return {
      planKind: input.manualPlanKind,
      confidence: 'high',
      suggestedCategory: preserveCategory(PLAN_KIND_DEFAULT_CATEGORY[input.manualPlanKind]),
      explicitMonth,
      isPluralWe,
      isAmbiguous: false,
    };
  }

  // Detect signals across title + local goalWhy context
  const hasProject = hasMatch(PROJECT_RE, combinedNorm);
  const hasCelebrationOrRel = hasMatch(CELEBRATION_OR_REL_RE, combinedNorm);
  const hasSavings = hasMatch(SAVINGS_ACTION_RE, combinedNorm);
  const hasCurrency = CURRENCY_AMOUNT_RE.test(combinedNorm);
  const hasExplicitPurchase = hasMatch(EXPLICIT_PURCHASE_ACTION_RE, combinedNorm);
  const hasSoftAcquire = hasMatch(SOFT_ACQUIRE_ACTION_RE, combinedNorm);
  const hasBuyableObject = hasMatch(BUYABLE_OBJECT_RE, combinedNorm);
  const hasPet = hasMatch(PET_RE, combinedNorm);
  const hasPetAction = hasMatch(PET_ACTION_RE, combinedNorm);
  const hasHomeAction = hasMatch(HOME_ACTION_RE, combinedNorm);
  const hasHomeSpaceNoun = hasMatch(HOME_SPACE_NOUN_RE, combinedNorm);
  const hasVillaAmbiguous = hasMatch(VILLA_AMBIGUOUS_RE, combinedNorm);
  const hasTripAction = hasMatch(TRIP_ACTION_RE, combinedNorm);
  const hasTripPlace = hasMatch(TRIP_PLACE_RE, combinedNorm);
  const hasPerf = hasMatch(PERFORMANCE_RE, combinedNorm) || NUMERIC_PERF_RE.test(combinedNorm);
  const hasHabit = hasMatch(HABIT_RE, combinedNorm);
  const hasSkill = hasMatch(SKILL_RE, combinedNorm);
  const hasAestheticVague = hasMatch(AESTHETIC_OR_VAGUE_RE, titleNormNoHash);
  const hasPurchaseAction =
    hasExplicitPurchase ||
    (hasSoftAcquire &&
      hasBuyableObject &&
      !hasProject &&
      !hasSkill &&
      !hasPerf &&
      !hasHabit &&
      !hasPet);

  // Special dual-intent disambiguation: Project/Business success + Celebration/Relationship together
  // e.g. "İlk kurduğumuz işte başarıyı yakalayıp kutlayacağız"
  if (hasProject && hasCelebrationOrRel) {
    return {
      planKind: 'project',
      confidence: 'medium',
      suggestedCategory: preserveCategory('career'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: true,
      clarificationPromptTr: 'Bu hayalde hangisine odaklanmak istersin?',
      clarificationPromptEn: 'Which angle would you like to focus on?',
      options: [
        {
          id: 'project-grow',
          planKind: 'project',
          labelTr: isPluralWe ? 'İşimizi büyütmek' : 'Projeyi / işi büyütmek',
          labelEn: isPluralWe ? 'Grow our business' : 'Grow the project',
          tone: isPluralWe ? 'plural' : 'singular',
        },
        {
          id: 'celebration-plan',
          planKind: 'relationship',
          labelTr: 'Kutlamayı planlamak',
          labelEn: 'Plan the celebration',
          tone: isPluralWe ? 'plural' : 'singular',
        },
      ],
    };
  }

  // Special ambiguous object: "Deniz kenarında villa" without explicit buy/trip/move verb
  if (hasVillaAmbiguous && !hasPurchaseAction && !hasTripAction && !hasHomeAction) {
    return {
      planKind: 'general',
      confidence: 'low',
      suggestedCategory: preserveCategory('love'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: true,
      clarificationPromptTr: 'Bu görsel senin için hangisine daha yakın?',
      clarificationPromptEn: 'What does this mean for your plan?',
      options: [
        { id: 'villa-trip', planKind: 'trip', labelTr: 'Tatil', labelEn: 'Trip / Vacation' },
        { id: 'villa-buy', planKind: 'purchase', labelTr: 'Ev almak', labelEn: 'Buy a home' },
        { id: 'villa-home', planKind: 'home', labelTr: 'Yaşam alanı', labelEn: 'Home styling' },
      ],
    };
  }

  // Priority 2: Explicit action / verb phrases
  if (hasSavings || (hasCurrency && /biriktir|save|saving|fon|hedef/i.test(combinedNorm))) {
    return {
      planKind: 'savings',
      confidence: 'high',
      suggestedCategory: preserveCategory('finance'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: false,
    };
  }

  if (hasPet && hasPetAction) {
    return {
      planKind: 'pet',
      confidence: 'high',
      suggestedCategory: preserveCategory('love'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: false,
    };
  }

  if (hasPurchaseAction) {
    return {
      planKind: 'purchase',
      confidence: 'high',
      suggestedCategory: preserveCategory('finance'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: false,
    };
  }

  if (hasHomeAction || (hasHomeSpaceNoun && !hasAestheticVague)) {
    return {
      planKind: 'home',
      confidence: hasHomeAction ? 'high' : 'medium',
      suggestedCategory: preserveCategory('love'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: false,
    };
  }

  if (hasTripAction || (hasTripPlace && !hasAestheticVague)) {
    return {
      planKind: 'trip',
      confidence: hasTripAction ? 'high' : 'medium',
      suggestedCategory: preserveCategory('travel'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: false,
    };
  }

  if (hasPerf) {
    return {
      planKind: 'performance',
      confidence: 'high',
      suggestedCategory: preserveCategory('wellness'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: false,
    };
  }

  if (hasHabit) {
    return {
      planKind: 'habit',
      confidence: 'high',
      suggestedCategory: preserveCategory('wellness'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: false,
    };
  }

  const hasExplicitLearningVerb =
    /(?<![\p{L}\p{N}])(?:öğrenmek|öğren|kurs|eğitim|sertifika|yüksek\s+lisans|learn|learning|course|degree|study)(?![\p{L}\p{N}])/u.test(
      combinedNorm
    );

  if (hasProject && !hasAestheticVague && !hasExplicitLearningVerb) {
    return {
      planKind: 'project',
      confidence: 'high',
      suggestedCategory: preserveCategory('career'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: false,
    };
  }

  if (hasSkill && !hasAestheticVague) {
    return {
      planKind: 'skill',
      confidence: 'high',
      suggestedCategory: preserveCategory('growth'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: false,
    };
  }

  if (hasProject && !hasAestheticVague) {
    return {
      planKind: 'project',
      confidence: 'high',
      suggestedCategory: preserveCategory('career'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: false,
    };
  }

  if (hasCelebrationOrRel && !hasAestheticVague) {
    return {
      planKind: 'relationship',
      confidence: 'high',
      suggestedCategory: preserveCategory('love'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: false,
    };
  }

  // Priority 3: Object without explicit action (keep ambiguity honest!)
  if (hasPet) {
    return {
      planKind: 'pet',
      confidence: 'low',
      suggestedCategory: preserveCategory('love'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: true,
      clarificationPromptTr: 'Bu görsel planında ne anlama geliyor?',
      clarificationPromptEn: 'How should this appear in your plan?',
      options: [
        { id: 'pet-adopt', planKind: 'pet', labelTr: 'Sahiplenmek', labelEn: 'Adopt a pet' },
        { id: 'pet-general', planKind: 'general', labelTr: 'Genel hayal', labelEn: 'General dream' },
      ],
    };
  }

  if (hasBuyableObject) {
    return {
      planKind: 'general',
      confidence: 'low',
      suggestedCategory: preserveCategory('finance'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: true,
      clarificationPromptTr: 'Bunun için nasıl bir plan istersin?',
      clarificationPromptEn: 'What kind of plan fits best?',
      options: [
        { id: 'obj-purchase', planKind: 'purchase', labelTr: 'Satın almak', labelEn: 'Buy / Purchase' },
        { id: 'obj-savings', planKind: 'savings', labelTr: 'Birikim yapmak', labelEn: 'Save up for it' },
        { id: 'obj-general', planKind: 'general', labelTr: 'Genel ilk adım', labelEn: 'Simple first step' },
      ],
    };
  }

  // Aesthetic / vague titles ("old money summer outfit", "Bir gün belki") MUST stay ambiguous/general
  if (hasAestheticVague) {
    return {
      planKind: 'general',
      confidence: 'low',
      suggestedCategory: preserveCategory('growth'),
      explicitMonth,
      isPluralWe,
      isAmbiguous: true,
      clarificationPromptTr: 'Bu hayal için nasıl bir plan oluşturayım?',
      clarificationPromptEn: 'How would you like to plan this dream?',
      options: [
        { id: 'vague-general', planKind: 'general', labelTr: 'Genel ilk adım', labelEn: 'Simple first step' },
        { id: 'vague-purchase', planKind: 'purchase', labelTr: 'Satın almak', labelEn: 'Purchase plan' },
        { id: 'vague-habit', planKind: 'habit', labelTr: 'Düzenli alışkanlık', labelEn: 'Build a habit' },
      ],
    };
  }

  // Priority 4: Unclear / abstract / emotional -> preserve any chosen category without forcing a specific planKind
  return {
    planKind: 'general',
    confidence: 'low',
    suggestedCategory: preserveCategory('growth'),
    explicitMonth,
    isPluralWe,
    isAmbiguous: true,
    clarificationPromptTr: 'Bu hayale en yakın plan türü hangisi?',
    clarificationPromptEn: 'Which plan style fits this dream best?',
    options: [
      { id: 'gen-simple', planKind: 'general', labelTr: 'Genel ilk adım', labelEn: 'Simple first step' },
      { id: 'gen-project', planKind: 'project', labelTr: 'Proje / iş', labelEn: 'Project' },
      { id: 'gen-habit', planKind: 'habit', labelTr: 'Alışkanlık', labelEn: 'Habit' },
    ],
  };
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
