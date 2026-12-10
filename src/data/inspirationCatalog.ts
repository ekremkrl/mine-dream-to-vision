import type { GoalCategory } from '../types/board';

export type InspirationCollectionId =
  | 'all'
  | 'cities'
  | 'homes'
  | 'wealth'
  | 'career'
  | 'wellness'
  | 'love'
  | 'style';

export interface InspirationPhoto {
  id: string;
  src: string;
  thumbSrc: string;
  titleTr: string;
  titleEn: string;
  tags: string; // searchable TR + EN keywords
  category: GoalCategory;
  collection: Exclude<InspirationCollectionId, 'all'>;
  targetMonth: number;
  aspect: number; // default fallback aspect until natural image aspect is read
  isLocal?: boolean;
}

export interface CollectionMeta {
  id: InspirationCollectionId;
  labelTr: string;
  labelEn: string;
}

export const INSPIRATION_COLLECTIONS: CollectionMeta[] = [
  { id: 'all', labelTr: 'Tümü', labelEn: 'All' },
  { id: 'cities', labelTr: 'Şehirler & Seyahat', labelEn: 'Cities & Travel' },
  { id: 'homes', labelTr: 'Ev & Yaşam', labelEn: 'Homes & Interiors' },
  { id: 'wealth', labelTr: 'Para & Özgürlük', labelEn: 'Wealth & Freedom' },
  { id: 'career', labelTr: 'Kariyer & İş', labelEn: 'Career & Studio' },
  { id: 'wellness', labelTr: 'Sağlık & Spor', labelEn: 'Wellness & Fitness' },
  { id: 'love', labelTr: 'Aşk & Sosyal', labelEn: 'Love & Friends' },
  { id: 'style', labelTr: 'Estetik & Hobi', labelEn: 'Art & Lifestyle' },
];

const BASE = import.meta.env.BASE_URL;

function pexels(
  pexelsId: number,
  titleTr: string,
  titleEn: string,
  tags: string,
  collection: Exclude<InspirationCollectionId, 'all'>,
  category: GoalCategory,
  targetMonth: number,
  aspect = 0.8
): InspirationPhoto {
  const base = `https://images.pexels.com/photos/${pexelsId}/pexels-photo-${pexelsId}.jpeg`;
  return {
    id: `px-${pexelsId}`,
    src: `${base}?auto=compress&cs=tinysrgb&w=1080`,
    thumbSrc: `${base}?auto=compress&cs=tinysrgb&w=420`,
    titleTr,
    titleEn,
    tags: `${titleTr} ${titleEn} ${tags}`.toLowerCase(),
    category,
    collection,
    targetMonth,
    aspect,
  };
}

export const INSPIRATION_CATALOG: InspirationPhoto[] = [
  // === 5 Bundled Editorial Originals (Work 100% Offline Too) ===
  {
    id: 'local-villa',
    src: `${BASE}samples/villa.jpg`,
    thumbSrc: `${BASE}samples/villa.jpg`,
    titleTr: 'Deniz Kenarında Huzurlu Villa',
    titleEn: 'Sunlit Coastal Dream Villa',
    tags: 'ev villa deniz huzur akdeniz mimari home coastal house interior',
    category: 'love',
    collection: 'homes',
    targetMonth: 7,
    aspect: 0.75,
    isLocal: true,
  },
  {
    id: 'local-studio',
    src: `${BASE}samples/studio.jpg`,
    thumbSrc: `${BASE}samples/studio.jpg`,
    titleTr: 'Kendi Yaratıcı Stüdyom & İşim',
    titleEn: 'My Independent Creative Studio',
    tags: 'kariyer iş ofis stüdyo masa laptop üretim career studio work desk',
    category: 'career',
    collection: 'career',
    targetMonth: 3,
    aspect: 1.33,
    isLocal: true,
  },
  {
    id: 'local-wellness',
    src: `${BASE}samples/wellness.jpg`,
    thumbSrc: `${BASE}samples/wellness.jpg`,
    titleTr: 'Gün Doğumu Hareketi & Denge',
    titleEn: 'Sunrise Movement & Balance',
    tags: 'sağlık sabah spor yoga enerji denge wellness morning routine',
    category: 'wellness',
    collection: 'wellness',
    targetMonth: 2,
    aspect: 0.75,
    isLocal: true,
  },
  {
    id: 'local-travel',
    src: `${BASE}samples/travel.jpg`,
    thumbSrc: `${BASE}samples/travel.jpg`,
    titleTr: 'Amalfi Kıyıları & Yaz Kaçamağı',
    titleEn: 'Amalfi Coast Summer Escape',
    tags: 'italya amalfi deniz tatil seyahat yaz avrupa italy coast travel',
    category: 'travel',
    collection: 'cities',
    targetMonth: 6,
    aspect: 1.0,
    isLocal: true,
  },
  {
    id: 'local-freedom',
    src: `${BASE}samples/freedom.jpg`,
    thumbSrc: `${BASE}samples/freedom.jpg`,
    titleTr: 'Finansal Özgürlük & Rahat Yaşam',
    titleEn: 'Financial Freedom & Calm Wealth',
    tags: 'para finans özgürlük yatırım zenginlik bolluk money wealth freedom',
    category: 'finance',
    collection: 'wealth',
    targetMonth: 10,
    aspect: 1.33,
    isLocal: true,
  },

  // === WORLD CITIES & TRAVEL (34 Verified Pexels Photos) ===
  pexels(38889643, 'Paris — Eyfel Kulesi Altında', 'Paris — Under the Eiffel Tower', 'fransa paris avrupa seyahat romantik france europe', 'cities', 'travel', 5),
  pexels(38058520, 'Güneşli Bir Paris Sabahı', 'Sunny Paris Morning', 'paris fransa seyahat şehir france city', 'cities', 'travel', 4),
  pexels(31669730, 'Paris Çatıları ve Gün Batımı', 'Paris Skyline at Sunset', 'paris fransa gün batımı skyline europe', 'cities', 'travel', 9),
  pexels(39663609, 'İstanbul — Boğaz Kıyısı', 'Istanbul — Bosphorus Waterfront', 'istanbul türkiye boğaz deniz şehir turkey bosphorus', 'cities', 'travel', 5),
  pexels(33870595, 'İstanbul’un Tarihi Sokaklarından Boğaz', 'Historic Istanbul Alley to Bosphorus', 'istanbul sokak boğaz türkiye turkey', 'cities', 'travel', 4),
  pexels(18717866, 'Boğaz Köprüsü ve Mavi Gökyüzü', 'Bosphorus Bridge Under Blue Sky', 'istanbul köprü boğaz türkiye city', 'cities', 'travel', 8),
  pexels(39296747, 'Boğaz’da Vapur Yolculuğu', 'Bosphorus Ferry Cruise', 'istanbul vapur deniz gezi ferry', 'cities', 'travel', 6),
  pexels(15499730, 'Kapadokya — Gün Doğumunda Balonlar', 'Cappadocia — Sunrise Balloons', 'kapadokya balon türkiye seyahat gökyüzü hot air balloon', 'cities', 'travel', 5),
  pexels(3102818, 'Kapadokya Vadisinde Uçuş', 'Soaring Over Cappadocia', 'kapadokya balon macera turkey', 'cities', 'travel', 9),
  pexels(27245728, 'Altın Saatlerde Kapadokya', 'Golden Hour in Cappadocia', 'kapadokya gün doğumu gezi sunrise', 'cities', 'travel', 10),
  pexels(1010656, 'Santorini — Beyaz Evler & Ege', 'Santorini — Whitewashed Aegean', 'yunanistan santorini ege adası tatil greece island', 'cities', 'travel', 7),
  pexels(39230605, 'Santorini Mavi Kubbeler', 'Santorini Iconic Blue Domes', 'santorini yunanistan mavi kubbe yaz greece', 'cities', 'travel', 7),
  pexels(6174897, 'Santorini’de Gün Batımı', 'Santorini Cliffside Sunset', 'santorini gün batımı tatil deniz sunset', 'cities', 'travel', 8),
  pexels(29333962, 'Tokyo — Shibuya Enerjisi', 'Tokyo — Vibrant Shibuya Street', 'japonya tokyo shibuya asya şehir japan asia', 'cities', 'travel', 4),
  pexels(30974570, 'Tokyo — Tarihi Senso-ji Sokakları', 'Tokyo — Historic Senso-ji Streets', 'tokyo japonya tapınak kültür japan', 'cities', 'travel', 10),
  pexels(39469540, 'Kyoto’da Yağmurlu Gece Sokakları', 'Rainy Night Street in Kyoto', 'kyoto japonya gece estetik japan night', 'cities', 'travel', 11),
  pexels(33626881, 'Güneşli Kyoto Sokakları', 'Sunny Traditional Kyoto', 'kyoto japonya bahar seyahat japan', 'cities', 'travel', 4),
  pexels(38103402, 'New York — Brooklyn Köprüsü Gün Batımı', 'New York — Brooklyn Bridge Sunset', 'amerika new york nyc manhattan kariyer şehir usa', 'cities', 'travel', 9),
  pexels(36015097, 'Central Park’tan Manhattan Manzarası', 'Manhattan Skyline from Central Park', 'new york central park manhattan nyc', 'cities', 'travel', 5),
  pexels(111116, 'Empire State & Manhattan Işıkları', 'Empire State Sunset Glow', 'new york empire state gökdelen nyc', 'cities', 'travel', 10),
  pexels(18951617, 'Londra — Big Ben & Westminster', 'London — Big Ben & Westminster', 'ingiltere londra avrupa şehir uk europe', 'cities', 'travel', 3),
  pexels(28700906, 'Güneşli Londra Günü', 'Sunny London Clock Tower', 'londra big ben ingiltere travel', 'cities', 'travel', 6),
  pexels(39351887, 'Roma — Antik Tarihin Kalbi', 'Rome — Heart of Ancient History', 'italya roma kolezyum avrupa tarih italy', 'cities', 'travel', 5),
  pexels(30350596, 'Roma’nın Büyülü Sokakları', 'Charming Streets of Rome', 'italya roma sokak tatil italy', 'cities', 'travel', 6),
  pexels(34192226, 'İsviçre Alpleri — Zermatt', 'Swiss Alps — Zermatt Peaks', 'isviçre alpler dağ kar kış tatili switzerland mountains', 'cities', 'travel', 12),
  pexels(33001409, 'Karlı Zirveler & Alpler', 'Snow-Capped Alpine Majesty', 'isviçre doğa dağ huzur alps', 'cities', 'travel', 1),
  pexels(37172827, 'Dubai — Burj Khalifa & Modern Şehir', 'Dubai — Burj Khalifa Skyline', 'dubai gökdelen lüks şehir iş uae', 'cities', 'travel', 11),
  pexels(3769312, 'Dubai Marina Gece & Sahil', 'Dubai Marina Waterfront', 'dubai marina yat lüks seyahat', 'cities', 'travel', 12),
  pexels(39498373, 'Venedik — Kanallar & Gondollar', 'Venice — Canals & Gondolas', 'italya venedik romantik kanal avrupa venice', 'cities', 'travel', 5),
  pexels(36661719, 'Maldivler — Su Üstü Villalar', 'Maldives — Overwater Bungalows', 'maldivler ada okyanus lüks tatil balayı tropical', 'cities', 'travel', 8),
  pexels(30037393, 'Maldivler’de Gün Batımı Huzuru', 'Maldives Water Villas at Sunset', 'maldivler gün batımı deniz tatil', 'cities', 'travel', 7),
  pexels(39233945, 'Bali — Okyanus & Özgürlük', 'Bali — Sunny Beach & Surf', 'bali endonezya sörf sahil özgürlük digital nomad', 'cities', 'travel', 6),
  pexels(37751474, 'Uçak Penceresi & Pasaport Heyecanı', 'Airplane Window & Passport', 'uçak pasaport bilet seyahat dünya turu flight', 'cities', 'travel', 2),
  pexels(32227477, 'Yeni Rotalar İçin Hazırlık', 'Ready for International Flights', 'pasaport uçuş seyahat özgürlük flight', 'cities', 'travel', 3),

  // === DREAM HOMES & INTERIORS (16 Verified Pexels Photos) ===
  pexels(34378030, 'Minimalist Havuzlu Modern Villa', 'Minimalist Modern Pool Villa', 'ev villa havuz mimari lüks bahçe house pool', 'homes', 'love', 8),
  pexels(31817156, 'Sonsuzluk Havuzlu Cam & Taş Villa', 'Glass & Stone Infinity Pool Villa', 'villa sonsuzluk havuzu ev hayalimdeki ev architecture', 'homes', 'love', 7),
  pexels(37736542, 'Mavi Gökyüzüne Açılan Villa Havuzu', 'Blue Sky Infinity Pool Home', 'havuz villa yazlık ev lüks pool', 'homes', 'love', 6),
  pexels(40808285, 'Tropik Minimalist Mimari Ev', 'Sleek Tropical Minimalist Villa', 'ev mimari tropik modern villa', 'homes', 'love', 9),
  pexels(8134745, 'Yeşil Bahçeli Müstakil Ev', 'Modern Home with Green Garden', 'müstakil ev bahçe havuz aile house garden', 'homes', 'love', 5),
  pexels(20798291, 'Palmiyeler Altında Havuzlu Ev', 'Palm Tree Luxury Pool Villa', 'palmiye villa yazlık tatil evi', 'homes', 'love', 7),
  pexels(41389905, 'Taş ve Ahşap Minimalist Salon', 'Minimalist Stone & Wood Living Room', 'salon dekorasyon iç mimari ev ahşap living room', 'homes', 'love', 4),
  pexels(19846379, 'Balkonlu Beyaz Minimalist Mutfak', 'White Minimalist Kitchen & Balcony', 'mutfak beyaz minimalist ev dekorasyon kitchen', 'homes', 'love', 3),
  pexels(16056401, 'Gün Işığı Alan Modern Mutfak', 'Sunlit Modern Kitchen Interior', 'mutfak gün ışığı ev tasarım kitchen', 'homes', 'love', 6),
  pexels(7061331, 'Ferah Mutfak & Yemek Alanı', 'Spacious Contemporary Kitchen', 'mutfak yemek odası modern ev dining', 'homes', 'love', 5),
  pexels(7061333, 'Panoramik Balkonlu Aydınlık Ev', 'Sunlit Dining & Panoramic Balcony', 'balkon manzara ev güneş ışık apartment', 'homes', 'love', 4),
  pexels(30765736, 'Bitkili & Balkon Bahçeli Salon', 'Cozy Living Room & Balcony Garden', 'balkon bahçe bitkiler ev huzur plants', 'homes', 'love', 5),
  pexels(36662646, 'Doğal Işıklı Şehir Dairesi', 'Bright Urban Apartment with Plants', 'daire ev dekorasyon bitki salon apartment', 'homes', 'love', 3),
  pexels(6782439, 'Şehir Manzaralı Aydınlık Yatak Odası', 'Sunlit Bedroom with City View', 'yatak odası manzara sabah ev bedroom', 'homes', 'love', 2),
  pexels(19889118, 'Sade ve Ferah Modern Daire', 'Spacious Minimalist Apartment', 'ev minimalist daire mimari interior', 'homes', 'love', 10),
  pexels(7301137, 'Bej Tonlarda Sıcak Ev Köşesi', 'Warm Beige Minimalist Sofa Corner', 'bej salon koltuk sıcak ev aesthetic home', 'homes', 'love', 11),

  // === WEALTH, MONEY & FREEDOM (13 Verified Pexels Photos) ===
  pexels(4386149, 'Döviz Birikimi & Çoklu Gelir', 'Global Currency & Multi-Income', 'para dolar euro birikim finans gelir cash money', 'wealth', 'finance', 4),
  pexels(14820447, 'Nakit Akışı & Finansal Güç', 'Cash Flow & Financial Clarity', 'para dolar nakit zenginlik bolluk cash dollar', 'wealth', 'finance', 3),
  pexels(14820465, 'Bolluk, Birikim & Yatırım', 'Abundance, Savings & Currency', 'para yatırım birikim finans euro dolar savings', 'wealth', 'finance', 6),
  pexels(10996006, 'Old Money Zarafeti & Bereket', 'Old Money Aesthetic Abundance', 'para old money bereket zenginlik estetik wealth', 'wealth', 'finance', 8),
  pexels(4386469, 'Büyüyen Varlık & Finansal Hedef', 'Growing Assets & Wealth Target', 'para nakit hedef finansal özgürlük stack cash', 'wealth', 'finance', 9),
  pexels(35463236, 'Zamansız Altın Saat', 'Timeless Gold Luxury Watch', 'saat altın lüks başarı zaman watch gold luxury', 'wealth', 'finance', 11),
  pexels(29421871, 'Direksiyon Başında Zarafet', 'Luxury Timepiece & Drive', 'araba saat lüks başarı yaşam car watch', 'wealth', 'finance', 10),
  pexels(29112745, 'Spor Araba & Özel Uçak Özgürlüğü', 'Sports Car & Private Jet', 'spor araba özel jet lüks başarı özgürlük supercar jet', 'wealth', 'finance', 12),
  pexels(28984237, 'Sınırları Aşan Başarı & Süper Araba', 'Supercar & Jet Ambition', 'süper araba lüks jet hedef başarı car', 'wealth', 'finance', 11),
  pexels(30462811, 'Özel Jet ile Global İş Seyahati', 'Private Jet Executive Travel', 'özel jet iş insanı global lüks başarı private jet', 'wealth', 'finance', 10),
  pexels(29964445, 'Marbella Yat Limanı & Süper Arabalar', 'Marbella Marina Yachts & Supercars', 'yat tekne liman araba marbella lüks zenginlik yacht', 'wealth', 'finance', 7),
  pexels(29115174, 'Pistte Yeni Ufuklara Doğru', 'Runway Sports Car & Aviation', 'araba uçak başarı büyük hedef luxury', 'wealth', 'finance', 12),
  pexels(13688702, 'Sınırsız Dünya Vatandaşlığı', 'Global Mobility & Passports', 'pasaport vize dünya vatandaşlığı özgürlük passport', 'wealth', 'finance', 5),

  // === CAREER, BUSINESS & STUDIO (12 Verified Pexels Photos) ===
  pexels(36023875, 'Minimalist Çalışma Masası & Odak', 'Minimalist Desk & Deep Focus', 'çalışma masası laptop kitap kariyer odak workspace desk', 'career', 'career', 1),
  pexels(35412745, 'Kahve, Kitap & Yaratıcı Üretim', 'Coffee, Books & Creative Flow', 'kahve kitap masa yaratıcı iş coffee desk', 'career', 'career', 2),
  pexels(31511013, 'Sıcak Ahşap Masa & Günlük Plan', 'Warm Wood Desk & Laptop Routine', 'ahşap masa laptop günlük plan çalışma remote work', 'career', 'career', 1),
  pexels(30812807, 'Yaratıcı Atölye & Defterler', 'Creative Workspace & Stationery', 'defter kırtasiye tasarım yaratıcılık notebook studio', 'career', 'career', 3),
  pexels(30703811, 'Sabah Planı, Kahve & Ajanda', 'Morning Planner & Espresso Flatlay', 'ajanda kahve plan hedef disiplin journal', 'career', 'career', 1),
  pexels(8850629, 'Uzaktan Çalışma & Dijital Özgürlük', 'Remote Work & Digital Freedom', 'uzaktan çalışma laptop not defteri iş freelance', 'career', 'career', 4),
  pexels(38936160, 'Sakin Kütüphane & Araştırma Köşesi', 'Cozy Study Desk & Books', 'ders çalışma öğrenme sınav kitap başarı study', 'career', 'growth', 2),
  pexels(36733360, 'Modern Ofiste Liderlik Toplantısı', 'Executive Meeting in Modern Office', 'ofis toplantı liderlik terfi kariyer business meeting', 'career', 'career', 3),
  pexels(36733322, 'Kurucu Ekip & Strateji Masası', 'Founder Team & Business Strategy', 'girişim startup ekip iş kurmak strateji founder', 'career', 'career', 5),
  pexels(34221175, 'Sahne & Keynote Sunumu', 'Modern Office Keynote Presentation', 'sunum konuşma sahne liderlik başarı presentation', 'career', 'career', 6),
  pexels(36733299, 'Büyüme Grafikleri & Büyük Kararlar', 'Strategy Charts & Growth Decisions', 'iş grafik büyüme yönetim kurulu business', 'career', 'career', 9),
  pexels(39204831, 'Hedefleri Aşan Satış & Performans', 'Scaling Revenue & Data Presentation', 'satış gelir büyüme iş başarısı revenue', 'career', 'career', 10),

  // === WELLNESS, FITNESS & SELF-CARE (15 Verified Pexels Photos) ===
  pexels(35553889, 'Aydınlık Stüdyoda Yoga Pratiği', 'Minimalist Studio Yoga Practice', 'yoga esneklik stüdyo spor sağlık huzur', 'wellness', 'wellness', 1),
  pexels(40472096, 'Zihin ve Beden Dengesi', 'Mindful Indoor Yoga Flow', 'yoga nefes denge sağlık mindful', 'wellness', 'wellness', 2),
  pexels(8436771, 'Derin Meditasyon & İçsel Sessizlik', 'Deep Meditation & Inner Calm', 'meditasyon huzur zihin farkındalık sakinlik meditation', 'wellness', 'growth', 1),
  pexels(40667036, 'Açık Havada Pilates & Güç', 'Outdoor Pilates in Sunlight', 'pilates spor açık hava form fit sağlık', 'wellness', 'wellness', 5),
  pexels(28735804, 'Gün Doğumunda Park Koşusu', 'Sunrise Park Morning Run', 'koşu maraton sabah sporu disiplin running', 'wellness', 'wellness', 3),
  pexels(19203052, 'Sabah Koşusu & Dayanıklılık', 'Morning Jog & Vitality', 'koşu spor enerji sabah rutini fitness', 'wellness', 'wellness', 4),
  pexels(8769384, 'Güneşli Şehirde Enerjik Koşu', 'Sunny City Morning Run', 'koşu şehir sağlık aktif yaşam cardio', 'wellness', 'wellness', 6),
  pexels(38055044, 'Güç Antrenmanı & Disiplin', 'Strength Training & Focus', 'spor salonu gym ağırlık kas güç fitness dumbbell', 'wellness', 'wellness', 2),
  pexels(17092544, 'Minimalist Ağırlık & Form Hedefi', 'Minimalist Gym Strength Aesthetic', 'gym dambıl spor güç fitness estetik workout', 'wellness', 'wellness', 1),
  pexels(34334377, 'Matcha Latte & Sakin Sabah Tepsisi', 'Matcha Latte Morning Self-Care Tray', 'matcha kahvaltı sağlıklı beslenme sabah ritüeli', 'wellness', 'wellness', 2),
  pexels(36177121, 'Sağlıklı Kahvaltı & Temiz Beslenme', 'Healthy Breakfast & Matcha Tea', 'kahvaltı salata sağlıklı yemek diyet clean eating', 'wellness', 'wellness', 3),
  pexels(33675674, 'Avokado Tost & Yeşil Enerji', 'Avocado Toast & Matcha Latte', 'avokado tost sağlıklı beslenme brunch', 'wellness', 'wellness', 4),
  pexels(6724446, 'Gua Sha, Mum & Akşam Bakım Ritüeli', 'Jade Roller, Candle & Skincare Ritual', 'cilt bakımı spa gua sha mum huzur skincare', 'wellness', 'wellness', 1),
  pexels(39344587, 'Aromaterapi & Lüks Spa Günü', 'Aromatherapy Oils & Luxury Spa', 'spa masaj aromaterapi dinlenme bakım wellness', 'wellness', 'wellness', 8),
  pexels(4889544, 'Doğal & Temiz Cilt Bakımı', 'Botanical Minimalist Skincare', 'cilt bakımı doğal kozmetik güzellik skincare', 'wellness', 'wellness', 5),

  // === LOVE, FRIENDS & JOY (11 Verified Pexels Photos) ===
  pexels(33360448, 'Gün Batımında El Ele Yürüyüş', 'Holding Hands at Sunset Beach', 'aşk sevgili ilişki sahil gün batımı romantik love couple', 'love', 'love', 6),
  pexels(32074740, 'Romantik Bağ & Birliktelik', 'Romantic Hands Reaching at Sunset', 'aşk evlilik teklifi romantizm bağ love', 'love', 'love', 8),
  pexels(24868429, 'Sahilde Birlikte Yeni Yolculuklar', 'Walking Hand in Hand by the Sea', 'çift aşk deniz yürüyüş huzur couple', 'love', 'love', 7),
  pexels(30072069, 'Gün Batımında Romantik Piknik', 'Romantic Sunset Picnic Together', 'piknik aşk randevu romantik yaz date', 'love', 'love', 6),
  pexels(39926344, 'Çiçeklerle Dolu Zarif Kır Düğünü', 'Romantic Outdoor Wedding Florals', 'düğün evlilik çiçek kutlama aşk wedding', 'love', 'love', 9),
  pexels(6500708, 'Mutlu Yuva, Çiçekler & Sadık Dost', 'Joyful Couple, Bouquet & Dog', 'aile yuva mutluluk evlilik köpek family', 'love', 'love', 5),
  pexels(6955643, 'Dostlarla Uzun Akşam Sofrası', 'Warm Friends Dinner Table', 'arkadaşlar yemek sofra sohbet sosyal friends dinner', 'love', 'love', 4),
  pexels(5738245, 'Açık Havada Kahkaha Dolu Masa', 'Outdoor Laughter & Gathering', 'dostluk kutlama yaz akşamı arkadaşlık gathering', 'love', 'love', 7),
  pexels(6954050, 'Mum Işığında Samimi Akşam Yemeği', 'Candlelit Cozy Dinner with Friends', 'mum ışığı akşam yemeği dostlar kutlama cozy dinner', 'love', 'love', 12),
  pexels(40466177, 'Güneşli Parkta Golden Retriever Neşesi', 'Golden Retrievers in Sunny Park', 'köpek golden retriever evcil hayvan neşe dog pet', 'love', 'love', 5),
  pexels(30572407, 'Sadık Dostla Hafta Sonu Yürüyüşü', 'Playful Golden Retriever Walk', 'köpek park doğa neşe dog', 'love', 'love', 4),

  // === AESTHETIC, ART, STYLE & HOBBIES (14 Verified Pexels Photos) ===
  pexels(40793890, 'Sanat & Tuvalde Okyanus Gün Batımı', 'Framed Ocean Sunset Painting', 'resim sanat tablo yaratıcılık hobi art painting', 'style', 'growth', 3),
  pexels(38942994, 'Sakin Okyanus Dalgaları & Huzur', 'Peaceful Ocean Sunset Waves', 'okyanus deniz gün batımı sakinlik doğa ocean', 'style', 'wellness', 8),
  pexels(4319026, 'Gün Batımında Sörf & Özgür Ruh', 'Sunset Ocean Surfing Freedom', 'sörf deniz yaz macera özgürlük surf', 'style', 'travel', 7),
  pexels(27138335, 'Analog Fotoğrafçılık — Klasik Leica', 'Classic Leica Vintage Film Camera', 'kamera fotoğrafçılık analog hobi estetik camera', 'style', 'growth', 4),
  pexels(31448999, '35mm Film Makinesi & Anılar', 'Vintage 35mm Film Camera', 'fotoğraf makinesi 35mm anı sanat photography', 'style', 'growth', 9),
  pexels(15535547, 'El Yapımı Toprak Seramikler', 'Handmade Earthy Clay Pottery', 'seramik çömlek el işi atölye hobi pottery ceramics', 'style', 'growth', 2),
  pexels(30885855, 'Seramik Atölyesinde Yaratıcı Saatler', 'Artisan Pottery Workbench', 'seramik hobi sanat sakinlik clay', 'style', 'growth', 5),
  pexels(19659024, 'Piyano, Notalar & Çiçekler', 'Piano, Sheet Music & Flowers', 'piyano müzik enstrüman sanat hobi piano music', 'style', 'growth', 3),
  pexels(17242747, 'Sıcak Işıklı Klasik Müzik Odası', 'Warm Classical Music Room', 'müzik piyano klasik kültür sanat music', 'style', 'growth', 11),
  pexels(39325653, 'Sıcak Işıklı Bağımsız Kitabevi', 'Cozy Independent Bookshop', 'kitap kitabevi okuma kültür gelişim books reading', 'style', 'growth', 1),
  pexels(30490782, 'Kadıköy’de Kitap & Kahve Durağı', 'Cozy Book & Coffee Shop in Istanbul', 'kadıköy istanbul kahve kitap kafe sohbet cafe', 'style', 'growth', 4),
  pexels(34994646, 'Latte Art, Kitap & Yavaş Sabahlar', 'Latte Art & Books Slow Morning', 'kahve latte kitap yavaş yaşam coffee aesthetic', 'style', 'wellness', 2),
  pexels(33469138, 'Minimalist Kapsül Gardırop', 'Minimalist Capsule Wardrobe Flatlay', 'moda stil gardırop kıyafet şıklık fashion style', 'style', 'growth', 3),
  pexels(11511219, 'Zamansız Bej Monokrom Stil', 'Timeless Beige Monochrome Fashion', 'moda bej zarafet old money stil fashion beige', 'style', 'growth', 10),
];
