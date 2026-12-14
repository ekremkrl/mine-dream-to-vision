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
  { id: 'career', labelTr: 'Kariyer & Eğitim', labelEn: 'Career & Study' },
  { id: 'wellness', labelTr: 'Sağlık & Spor', labelEn: 'Wellness & Sport' },
  { id: 'love', labelTr: 'Aşk & Sosyal', labelEn: 'Love & Friends' },
  { id: 'style', labelTr: 'Estetik & Hobi', labelEn: 'Art & Hobbies' },
];

const BASE = typeof import.meta.env !== 'undefined' ? import.meta.env.BASE_URL : '/';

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
    src: `${base}?auto=compress&cs=tinysrgb&w=1920&q=90`,
    thumbSrc: `${base}?auto=compress&cs=tinysrgb&w=760&q=85`,
    titleTr,
    titleEn,
    tags: `${titleTr} ${titleEn} ${tags}`.toLowerCase(),
    category,
    collection,
    targetMonth,
    aspect,
  };
}

/**
 * 111 User-Approved Full HD Editorial Vision Board Visuals (Wave 1 cleaned; expanding to 300)
 * (5 bundled offline originals + 106 user-approved Full HD unique Pexels photos)
 */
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

  // === 1. WORLD CITIES & TRAVEL (32 Unique Pexels + 1 Local = 33) ===
  pexels(38889643, 'Paris — Eyfel Kulesi Altında', 'Paris — Under the Eiffel Tower', 'fransa paris eyfel avrupa seyahat romantik france europe', 'cities', 'travel', 5),
  pexels(39663609, 'İstanbul — Boğaz Kıyısı', 'Istanbul — Bosphorus Waterfront', 'istanbul türkiye boğaz deniz şehir turkey bosphorus', 'cities', 'travel', 5),
  pexels(15499730, 'Kapadokya — Gün Doğumunda Balonlar', 'Cappadocia — Sunrise Balloons', 'kapadokya balon türkiye seyahat gökyüzü hot air balloon', 'cities', 'travel', 4),
  pexels(1010656, 'Santorini — Beyaz Evler & Ege', 'Santorini — Whitewashed Aegean', 'yunanistan santorini ege adası tatil greece island', 'cities', 'travel', 7),
  pexels(29333962, 'Tokyo — Shibuya Enerjisi', 'Tokyo — Vibrant Shibuya Street', 'japonya tokyo shibuya asya şehir japan asia', 'cities', 'travel', 4),
  pexels(39469540, 'Kyoto’da Yağmurlu Gece Sokakları', 'Rainy Night Street in Kyoto', 'kyoto japonya gece tapınak estetik japan night', 'cities', 'travel', 11),
  pexels(38103402, 'New York — Brooklyn Köprüsü', 'New York — Brooklyn Bridge Sunset', 'amerika new york nyc manhattan kariyer şehir usa', 'cities', 'travel', 9),
  pexels(18951617, 'Londra — Big Ben & Westminster', 'London — Big Ben & Westminster', 'ingiltere londra avrupa şehir uk europe', 'cities', 'travel', 3),
  pexels(39351887, 'Roma — Antik Tarihin Kalbi', 'Rome — Heart of Ancient History', 'italya roma kolezyum avrupa tarih italy', 'cities', 'travel', 5),
  pexels(34192226, 'İsviçre Alpleri — Zermatt', 'Swiss Alps — Zermatt Peaks', 'isviçre alpler dağ kar kış tatili switzerland mountains', 'cities', 'travel', 12),
  pexels(39498373, 'Venedik — Kanallar & Gondollar', 'Venice — Canals & Gondolas', 'italya venedik romantik kanal avrupa venice', 'cities', 'travel', 5),
  pexels(36661719, 'Maldivler — Su Üstü Villalar', 'Maldives — Overwater Bungalows', 'maldivler ada okyanus lüks tatil balayı tropical', 'cities', 'travel', 8),
  pexels(39233945, 'Bali — Okyanus & Özgürlük', 'Bali — Sunny Beach & Surf', 'bali endonezya sörf sahil özgürlük digital nomad', 'cities', 'travel', 6),
  pexels(37751474, 'Uçak Penceresi & Pasaport Heyecanı', 'Airplane Window & Passport', 'uçak pasaport bilet seyahat dünya turu flight', 'cities', 'travel', 2),
  pexels(34930518, 'Lizbon — Sarı Tramvay Sokakları', 'Lisbon — Iconic Yellow Tram Street', 'portekiz lizbon tramvay avrupa güneş portugal lisbon', 'cities', 'travel', 5),
  pexels(17366758, 'Barselona — Gotik Mahalle & Mimari', 'Barcelona — Gothic Quarter Streets', 'ispanya barselona akdeniz tatil spain barcelona', 'cities', 'travel', 6),
  pexels(35755616, 'Prag — Gün Batımında Charles Köprüsü', 'Prague — Charles Bridge at Sunset', 'çekya prag köprü avrupa tarih prague sunset', 'cities', 'travel', 10),
  pexels(38340527, 'Amsterdam — Kanallar & Bisikletler', 'Amsterdam — Canals & Bicycles', 'hollanda amsterdam kanal bisiklet avrupa netherlands', 'cities', 'travel', 4),
  pexels(37843536, 'İzlanda — Kuzey Işıkları (Aurora)', 'Iceland — Northern Lights Aurora', 'izlanda kuzey ışıkları aurora kış gökyüzü iceland', 'cities', 'travel', 11),
  pexels(38283298, 'Norveç — Fiyortlar & Dingin Doğa', 'Norway — Majestic Fjords & Peaks', 'norveç fiyort dağ kuzey avrupa doğa norway', 'cities', 'travel', 8),
  pexels(39700014, 'Seul — Gece Işıkları & Modern Asya', 'Seoul — Illuminated Night Skyline', 'kore seul asya teknoloji şehir gece korea seoul', 'cities', 'travel', 9),
  pexels(29126673, 'Tayland — Krabi Turkuaz Koyu', 'Thailand — Krabi Turquoise Lagoon', 'tayland krabi phuket tropik deniz tekne thailand', 'cities', 'travel', 2),
  pexels(30257102, 'Marakeş — Geleneksel Riad Avlusu', 'Marrakech — Serene Moroccan Riad', 'fas marakeş riad avlu mimari egzotik morocco', 'cities', 'travel', 3),
  pexels(36197262, 'Ölüdeniz & Ege Turkuaz Kıyıları', 'Turkish Aegean Turquoise Coastline', 'fethiye kaş ölüdeniz ege akdeniz türkiye deniz yaz', 'cities', 'travel', 7),
  pexels(29990367, 'Toskana & Bağ Yolu Gün Batımı', 'Tuscan Vineyard Hills at Sunset', 'toskana urla bağ yolu şarap güneş italy countryside', 'cities', 'travel', 9),
  pexels(35116899, 'İsviçre Panoramik Kırmızı Tren', 'Swiss Alps Panoramic Red Train', 'tren yolculuğu isviçre kar manzara bernina express', 'cities', 'travel', 12),
  pexels(35548887, 'Akdeniz’de Yelkenli & Mavi Tur', 'Mediterranean Sailing & Blue Cruise', 'yelkenli mavi tur deniz yat bodrum göcek sailing', 'cities', 'travel', 8),
  pexels(29709715, 'Dağlarda Gün Doğumu Doğa Kampı', 'Sunrise Mountain Camping Escape', 'kamp çadır doğa orman dağ özgürlük camping', 'cities', 'travel', 6),

  // === 2. DREAM HOMES & INTERIORS (24 Unique Pexels + 1 Local = 25) ===
  pexels(34378030, 'Minimalist Havuzlu Modern Villa', 'Minimalist Modern Pool Villa', 'ev villa havuz mimari lüks bahçe house pool', 'homes', 'love', 8),
  pexels(8134745, 'Yeşil Bahçeli Müstakil Ev', 'Modern Home with Green Garden', 'müstakil ev bahçe havuz aile house garden', 'homes', 'love', 5),
  pexels(41389905, 'Taş ve Ahşap Minimalist Salon', 'Minimalist Stone & Wood Living Room', 'salon dekorasyon iç mimari ev ahşap living room', 'homes', 'love', 4),
  pexels(19846379, 'Balkonlu Beyaz Minimalist Mutfak', 'White Minimalist Kitchen & Balcony', 'mutfak beyaz minimalist ev dekorasyon kitchen', 'homes', 'love', 3),
  pexels(7301137, 'Bej Tonlarda Sıcak Okuma Köşesi', 'Warm Beige Minimalist Lounge Corner', 'bej salon koltuk sıcak ev aesthetic home', 'homes', 'love', 11),
  pexels(6634896, 'Spa Küvetli Aydınlık Banyo', 'Sunlit Freestanding Bathtub Spa', 'banyo küvet spa huzur minimalist bathroom', 'homes', 'wellness', 6),
  pexels(32471851, 'Yerden Tavana Ev Kütüphanesi', 'Floor-to-Ceiling Cozy Home Library', 'kütüphane kitaplık okuma odası ev library shelves', 'homes', 'growth', 10),
  pexels(37518002, 'Şömineli Sıcak Oturma Odası', 'Warm Living Room with Fireplace', 'şömine salon kış sıcak ev fireplace cozy', 'homes', 'love', 12),
  pexels(35692756, 'Evde Espresso & Kahve Köşesi', 'Home Espresso & Coffee Bar Counter', 'kahve köşesi espresso makinesi mutfak coffee bar', 'homes', 'love', 2),
  pexels(33287940, 'Bahçede Pergola & Geniş Teras', 'Modern Garden Pergola & Terrace', 'teras bahçe pergola açık hava oturma patio', 'homes', 'love', 6),
  pexels(29559667, 'Doğal Ahşap Yemek Odası', 'Minimalist Natural Wood Dining Room', 'yemek odası ahşap masa aile sofra dining room', 'homes', 'love', 9),
  pexels(14524371, 'Verandada Hamak & Yaz Dinginliği', 'White Hammock on Tropical Veranda', 'veranda hamak yazlık bahçe dinlenme hammock', 'homes', 'wellness', 7),
  pexels(35136019, 'Gün Işığı Alan Minimalist Ev Ofisi', 'Sunlit Minimalist Wooden Home Office', 'ev ofisi çalışma odası masa gün ışığı home office', 'homes', 'career', 2),

  // === 3. WEALTH, CARS & FREEDOM (21 Unique Pexels + 1 Local = 22) ===
  pexels(29112745, 'Spor Araba & Özgürlük Hedefi', 'Sports Car & Aviation Freedom', 'spor araba özel jet lüks başarı özgürlük supercar', 'wealth', 'finance', 12),
  pexels(29964445, 'Marbella Yat Limanı & Marina', 'Marbella Marina Yachts & Lifestyle', 'yat tekne liman marbella lüks zenginlik yacht', 'wealth', 'finance', 7),
  pexels(30454754, 'Sahil Yolunda Cabrio Gün Batımı', 'Coastal Convertible Drive at Sunset', 'cabrio üstü açık araba sahil deniz özgürlük convertible', 'wealth', 'travel', 7),
  pexels(6770609, 'Yatırım, Borsa & Portföy Takibi', 'Investment Portfolio & Market Charts', 'borsa yatırım hisse finans grafik para investing', 'wealth', 'finance', 2),
  pexels(20562279, 'Business Class & Konforlu Uçuş', 'First-Class Leather Cabin Comfort', 'business class uçuş lüks seyahat kabin lounge flight', 'wealth', 'travel', 5),
  pexels(10975691, 'Deniz Manzaralı Pasif Gelir & Özgürlük', 'Ocean-View Laptop & Passive Income', 'pasif gelir uzaktan çalışma deniz laptop özgürlük remote', 'wealth', 'finance', 6),
  pexels(31325387, 'Borçsuz, Sakin & Huzurlu Sabahlar', 'Debt-Free Calm Morning on Balcony', 'huzur borçsuz sakin sabah kahvaltı balkon freedom calm', 'wealth', 'wellness', 5),

  // === 4. CAREER, FOUNDER & EDUCATION (23 Unique Pexels + 1 Local = 24) ===
  pexels(36023875, 'Minimalist Çalışma Masası & Odak', 'Minimalist Desk & Deep Focus', 'çalışma masası laptop kitap kariyer odak workspace desk', 'career', 'career', 1),
  pexels(30812807, 'Yaratıcı Atölye & Tasarım Defterleri', 'Creative Workspace & Stationery', 'defter kırtasiye tasarım yaratıcılık notebook studio', 'career', 'career', 3),
  pexels(38936160, 'Sakin Kütüphane & Araştırma Köşesi', 'Cozy Study Desk & Research Books', 'ders çalışma öğrenme sınav kitap başarı study', 'career', 'growth', 2),
  pexels(34623273, 'Yurt Dışı Üniversite & Sonbahar Kampüsü', 'Historic University Campus in Autumn', 'üniversite kampüs yurt dışı eğitim burs yüksek lisans campus', 'career', 'growth', 9),
  pexels(5408919, 'Yeni Yabancı Dil Öğrenme Rutini', 'Learning a New Language & Notes', 'yabancı dil ingilizce almanca ispanyolca eğitim language study', 'career', 'growth', 2),
  pexels(39142999, 'Kendi Kafesini & Fırınını Açmak', 'Opening My Own Artisan Coffee Shop', 'kafe fırın işletme girişim kahve dükkanı cafe owner', 'career', 'career', 5),
  pexels(7383469, 'Podcast & Ses Stüdyosu Kurmak', 'Podcast Microphone & Audio Studio', 'podcast mikrofon ses yayın medya içerik studio', 'career', 'career', 3),
  pexels(35691843, 'Video, Kamera & İçerik Üretim Masası', 'Video Creator & Camera Desk Setup', 'youtube video kamera içerik üretici kurgu creator studio', 'career', 'career', 4),
  pexels(35779124, 'Yazılım, Kodlama & Ürün Geliştirme', 'Minimalist Coding & Software Setup', 'yazılım kodlama mühendis geliştirici teknoloji coding tech', 'career', 'career', 2),
  pexels(6615235, 'Mimari Çizim, Eskiz & Tasarım Masası', 'Architect Blueprints & Design Desk', 'mimar çizim proje tasarım sanat eskiz architect blueprint', 'career', 'career', 5),
  pexels(15695512, 'Kendi Kitabımı Yazmak & Yayımlamak', 'Writing & Publishing My Own Book', 'kitap yazmak yazar daktilo edebiyat yayın author writing', 'career', 'growth', 11),
  pexels(17789335, 'Sahilden Uzaktan Çalışma Özgürlüğü', 'Working Remotely by the Ocean', 'remote work dijital göçebe sahil laptop freelance deniz', 'career', 'career', 7),
  pexels(7857523, 'Kendi E-Ticaret Markam & Paketleme', 'Packing Orders for My Own Brand', 'e-ticaret marka paket kargo küçük işletme girişim ecommerce', 'career', 'career', 9),

  // === 5. WELLNESS, SPORT & SELF-CARE (25 Unique Pexels + 1 Local = 26) ===
  pexels(8436771, 'Derin Meditasyon & İçsel Sessizlik', 'Deep Meditation & Inner Calm', 'meditasyon huzur zihin farkındalık sakinlik meditation', 'wellness', 'growth', 1),
  pexels(28735804, 'Gün Doğumunda Park Koşusu', 'Sunrise Park Morning Run', 'koşu maraton sabah sporu disiplin running', 'wellness', 'wellness', 3),
  pexels(38055044, 'Güç Antrenmanı & Disiplin (Gym)', 'Strength Training & Gym Focus', 'spor salonu gym ağırlık kas güç fitness dumbbell', 'wellness', 'wellness', 2),
  pexels(312418, 'Sabah Kahvesi & Sakin Ritüel', 'Morning Latte & Slow Self-Care', 'kahve latte sabah rutini huzur coffee ritual', 'wellness', 'wellness', 2),
  pexels(36177121, 'Sağlıklı Kahvaltı & Matcha Çayı', 'Healthy Breakfast & Matcha Tea', 'kahvaltı matcha salata temiz beslenme diyet clean eating', 'wellness', 'wellness', 3),
  pexels(33675674, 'Avokado Tost & Yeşil Enerji', 'Avocado Toast & Green Energy', 'avokado tost sağlıklı beslenme brunch', 'wellness', 'wellness', 4),
  pexels(6724446, 'Gua Sha, Mum & Akşam Bakımı', 'Jade Roller & Evening Skincare', 'cilt bakımı spa gua sha mum huzur skincare', 'wellness', 'wellness', 1),
  pexels(34015721, 'Güneşli Kortta Tenis Ritüeli', 'Sunny Tennis Court & Rackets', 'tenis kort raket spor elit yaz tennis', 'wellness', 'wellness', 6),
  pexels(21905722, 'Zirvede Doğa Yürüyüşü (Trekking)', 'Mountain Peak Hiking at Sunrise', 'dağ yürüyüş trekking zirve doğa macera hiking', 'wellness', 'wellness', 9),
  pexels(39458322, 'Gün Batımında Bisiklet Sürüşü', 'Sunset Cycling on Tree-Lined Path', 'bisiklet kardiyo doğa spor açık hava cycling', 'wellness', 'wellness', 5),
  pexels(37607165, 'Organik Semt Pazarı & Taze Sebzeler', 'Fresh Organic Farmers Market', 'organik pazar sebze meyve doğal beslenme farmers market', 'wellness', 'wellness', 5),
  pexels(8092430, 'Ahşap Sauna & Bedensel Toparlanma', 'Warm Wooden Sauna & Recovery', 'sauna hamam detoks toparlanma wellness spa recovery', 'wellness', 'wellness', 11),
  pexels(17731950, 'Işıltılı Saç, Doğal Gülüş & Özgüven', 'Natural Sunlit Glow & Healthy Hair', 'saç bakım güzellik özgüven gülüş güneş glow', 'wellness', 'wellness', 7),
  pexels(8734654, 'Ormanda Derin Nefes & Dijital Detoks', 'Deep Breath in Sunlit Forest', 'orman nefes dijital detoks doğa huzur mindfulness', 'wellness', 'growth', 8),

  // === 6. LOVE, FRIENDS & JOY (23 Unique Pexels) ===
  pexels(33360448, 'Gün Batımında El Ele Sahil Yürüyüşü', 'Holding Hands at Sunset Beach', 'aşk sevgili ilişki sahil gün batımı romantik love couple', 'love', 'love', 6),
  pexels(30072069, 'Gün Batımında Romantik Piknik', 'Romantic Sunset Picnic Together', 'piknik aşk randevu romantik yaz date', 'love', 'love', 6),
  pexels(39926344, 'Çiçeklerle Dolu Zarif Kır Düğünü', 'Romantic Outdoor Wedding Florals', 'düğün evlilik çiçek kutlama aşk wedding', 'love', 'love', 9),
  pexels(6954050, 'Mum Işığında Samimi Akşam Yemeği', 'Candlelit Cozy Dinner with Friends', 'mum ışığı akşam yemeği dostlar kutlama cozy dinner', 'love', 'love', 12),
  pexels(39919257, 'Nişan Yüzüğü & Evlilik Teklifi', 'Engagement Ring & Romantic Promise', 'nişan yüzük evlilik teklifi aşk söz proposal ring', 'love', 'love', 6),
  pexels(30818114, 'Şehirde Sıcak Kahve Randevusu', 'Cozy Window Cafe Date Together', 'randevu kahve çift kafe aşk sohbet coffee date', 'love', 'love', 3),
  pexels(5424608, 'Birlikte Akşam Yemeği Pişirmek', 'Happy Couple Cooking Together', 'çift mutfak yemek pişirme ev sıcaklığı cooking couple', 'love', 'love', 2),
  pexels(30335475, 'Çift Olarak Tren & Keşif Yolculuğu', 'Couple Traveling by Scenic Train', 'çift seyahat tren macera birlikte tatil couple travel', 'love', 'travel', 8),
  pexels(4009376, 'Evde Sarılma & Sakin Film Akşamı', 'Cozy Couple Cuddling on Couch', 'ev akşamı film sarılma huzur çift cozy night', 'love', 'love', 11),
  pexels(10058450, 'Yakın Arkadaşlarla Güneşli Brunch', 'Al Fresco Brunch with Best Friends', 'arkadaşlar brunch kahve sohbet kız kıza best friends', 'love', 'love', 4),
  pexels(30601584, 'Aileyle Güneşli Pazar Kahvaltısı', 'Sunlit Sunday Family Breakfast Table', 'aile pazar kahvaltısı sofra birliktelik family breakfast', 'love', 'love', 5),
  pexels(30015473, 'Minik Eller & Ebeveynlik Hayali', 'Parents Holding Newborn Baby Hands', 'bebek anne baba aile ebeveynlik sevgi baby newborn', 'love', 'love', 9),
  pexels(30421148, 'Konser, Müzik & Dostlarla Kutlama', 'Vibrant Night Celebration & Music', 'konser festival parti müzik eğlence dans concert friends', 'love', 'love', 7),
  pexels(35565118, 'Birlikte Dağ & Doğa Yürüyüşü', 'Couple Hiking a Lush Mountain Trail', 'çift doğa yürüyüş macera dağ birlikte couple hike', 'love', 'travel', 6),
  pexels(36824935, 'Balmumu Mühürlü El Yazısı Mektup', 'Wax-Sealed Handwritten Love Letter', 'mektup balmumu mühür el yazısı romantik sürpriz letter', 'love', 'love', 2),
  pexels(933964, 'Yeni Sosyal Çevre & İlham Topluluğu', 'Warm Community & Inspiring Friends', 'topluluk kulüp yeni arkadaşlar kahve sohbet community', 'love', 'growth', 4),

  // === 7. AESTHETIC, ART, STYLE & HOBBIES (27 Unique Pexels) ===
  pexels(38942994, 'Sakin Okyanus Dalgaları & Huzur', 'Peaceful Ocean Sunset Waves', 'okyanus deniz gün batımı sakinlik doğa ocean', 'style', 'wellness', 8),
  pexels(4319026, 'Gün Batımında Sörf & Özgür Ruh', 'Sunset Ocean Surfing Freedom', 'sörf deniz yaz macera özgürlük surf', 'style', 'travel', 7),
  pexels(27138335, 'Analog Fotoğrafçılık — Klasik Leica', 'Classic Leica Vintage Film Camera', 'kamera fotoğrafçılık analog hobi estetik camera', 'style', 'growth', 4),
  pexels(15535547, 'El Yapımı Toprak Seramikler', 'Handmade Earthy Clay Pottery', 'seramik çömlek el işi atölye hobi pottery ceramics', 'style', 'growth', 2),
  pexels(19659024, 'Piyano, Notalar & Çiçekler', 'Piano, Sheet Music & Flowers', 'piyano müzik enstrüman sanat hobi piano music', 'style', 'growth', 3),
  pexels(39325653, 'Sıcak Işıklı Bağımsız Kitabevi', 'Cozy Independent Bookshop', 'kitap kitabevi okuma kültür gelişim books reading', 'style', 'growth', 1),
  pexels(34994646, 'Latte Art, Kitap & Yavaş Sabahlar', 'Latte Art & Books Slow Morning', 'kahve latte kitap yavaş yaşam coffee aesthetic', 'style', 'wellness', 2),
  pexels(6925186, 'Suluboya Paleti & Resim Atölyesi', 'Watercolor Palette & Artist Brushes', 'suluboya fırça resim çizim boya atölye watercolor art', 'style', 'growth', 4),
  pexels(33534834, 'Evde Ekşi Maya Ekmek & Pastacılık', 'Artisan Homemade Sourdough Baking', 'ekşi maya ekmek mutfak pastacılık yemek hobi sourdough', 'style', 'growth', 2),
  pexels(16911302, 'Evde Pour-Over Barista Ritüeli', 'Minimalist Pour-Over Coffee Brewing', 'filtre kahve pour over v60 barista kahve demleme coffee', 'style', 'wellness', 1),
  pexels(30433332, 'İtalyan Sokaklarında Beyaz Vespa', 'Vintage White Vespa in Italy', 'vespa motor scooter italya yaz özgürlük vespa', 'style', 'travel', 6),
  pexels(30193941, 'Çiçek Sepetli Vintage Bisiklet', 'Vintage Bicycle with Floral Basket', 'bisiklet çiçek sepet bahar avrupa estetik vintage bike', 'style', 'travel', 5),
  pexels(39705741, 'Modern Sanat Müzesi & Sergi Gezisi', 'Minimalist Contemporary Art Museum', 'müze sergi sanat galeri kültür mimari art museum', 'style', 'growth', 9),
  pexels(10637224, 'Güneşli Stüdyoda Dans & Bale', 'Sunlit Ballet & Dance Studio', 'dans bale hareket estetik esneklik stüdyo dance ballet', 'style', 'wellness', 3),
  pexels(23944770, 'Turkuaz Gölde Kano & Su Keşfi', 'Kayaking Across Turquoise Water', 'kano kürek göl deniz doğa yaz macera kayak', 'style', 'travel', 7),
];
