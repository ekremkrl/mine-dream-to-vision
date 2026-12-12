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

/**
 * 180 Curated, Zero-Duplicate Editorial Vision Board Visuals
 * (5 bundled offline originals + 175 HTTP-200 verified unique Pexels photos)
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
  pexels(37172827, 'Dubai — Burj Khalifa & Modern Şehir', 'Dubai — Burj Khalifa Skyline', 'dubai gökdelen lüks şehir iş uae', 'cities', 'travel', 11),
  pexels(39498373, 'Venedik — Kanallar & Gondollar', 'Venice — Canals & Gondolas', 'italya venedik romantik kanal avrupa venice', 'cities', 'travel', 5),
  pexels(36661719, 'Maldivler — Su Üstü Villalar', 'Maldives — Overwater Bungalows', 'maldivler ada okyanus lüks tatil balayı tropical', 'cities', 'travel', 8),
  pexels(39233945, 'Bali — Okyanus & Özgürlük', 'Bali — Sunny Beach & Surf', 'bali endonezya sörf sahil özgürlük digital nomad', 'cities', 'travel', 6),
  pexels(37751474, 'Uçak Penceresi & Pasaport Heyecanı', 'Airplane Window & Passport', 'uçak pasaport bilet seyahat dünya turu flight', 'cities', 'travel', 2),
  pexels(34930518, 'Lizbon — Sarı Tramvay Sokakları', 'Lisbon — Iconic Yellow Tram Street', 'portekiz lizbon tramvay avrupa güneş portugal lisbon', 'cities', 'travel', 5),
  pexels(17366758, 'Barselona — Gotik Mahalle & Mimari', 'Barcelona — Gothic Quarter Streets', 'ispanya barselona akdeniz tatil spain barcelona', 'cities', 'travel', 6),
  pexels(35755616, 'Prag — Gün Batımında Charles Köprüsü', 'Prague — Charles Bridge at Sunset', 'çekya prag köprü avrupa tarih prague sunset', 'cities', 'travel', 10),
  pexels(38340527, 'Amsterdam — Kanallar & Bisikletler', 'Amsterdam — Canals & Bicycles', 'hollanda amsterdam kanal bisiklet avrupa netherlands', 'cities', 'travel', 4),
  pexels(38261084, 'Viyana — Tarihi Saray & Kültür', 'Vienna — Imperial Hofburg Architecture', 'avusturya viyana kültür mimari klasik austria vienna', 'cities', 'travel', 10),
  pexels(37843536, 'İzlanda — Kuzey Işıkları (Aurora)', 'Iceland — Northern Lights Aurora', 'izlanda kuzey ışıkları aurora kış gökyüzü iceland', 'cities', 'travel', 11),
  pexels(38283298, 'Norveç — Fiyortlar & Dingin Doğa', 'Norway — Majestic Fjords & Peaks', 'norveç fiyort dağ kuzey avrupa doğa norway', 'cities', 'travel', 8),
  pexels(39700014, 'Seul — Gece Işıkları & Modern Asya', 'Seoul — Illuminated Night Skyline', 'kore seul asya teknoloji şehir gece korea seoul', 'cities', 'travel', 9),
  pexels(29126673, 'Tayland — Krabi Turkuaz Koyu', 'Thailand — Krabi Turquoise Lagoon', 'tayland krabi phuket tropik deniz tekne thailand', 'cities', 'travel', 2),
  pexels(30257102, 'Marakeş — Geleneksel Riad Avlusu', 'Marrakech — Serene Moroccan Riad', 'fas marakeş riad avlu mimari egzotik morocco', 'cities', 'travel', 3),
  pexels(36197262, 'Ölüdeniz & Ege Turkuaz Kıyıları', 'Turkish Aegean Turquoise Coastline', 'fethiye kaş ölüdeniz ege akdeniz türkiye deniz yaz', 'cities', 'travel', 7),
  pexels(29990367, 'Toskana & Bağ Yolu Gün Batımı', 'Tuscan Vineyard Hills at Sunset', 'toskana urla bağ yolu şarap güneş italy countryside', 'cities', 'travel', 9),
  pexels(37593648, 'Alplerde Kış & Kayak Dağ Evi', 'Snowy Alpine Ski Chalet', 'kayak kış tatili kar şömine dağ evi ski chalet', 'cities', 'travel', 1),
  pexels(35116899, 'İsviçre Panoramik Kırmızı Tren', 'Swiss Alps Panoramic Red Train', 'tren yolculuğu isviçre kar manzara bernina express', 'cities', 'travel', 12),
  pexels(38247036, 'Gün Batımında Karavan & Road Trip', 'Sunset Campervan Open Road Trip', 'karavan road trip özgürlük macera yol vanlife', 'cities', 'travel', 7),
  pexels(35548887, 'Akdeniz’de Yelkenli & Mavi Tur', 'Mediterranean Sailing & Blue Cruise', 'yelkenli mavi tur deniz yat bodrum göcek sailing', 'cities', 'travel', 8),
  pexels(29709715, 'Dağlarda Gün Doğumu Doğa Kampı', 'Sunrise Mountain Camping Escape', 'kamp çadır doğa orman dağ özgürlük camping', 'cities', 'travel', 6),

  // === 2. DREAM HOMES & INTERIORS (24 Unique Pexels + 1 Local = 25) ===
  pexels(34378030, 'Minimalist Havuzlu Modern Villa', 'Minimalist Modern Pool Villa', 'ev villa havuz mimari lüks bahçe house pool', 'homes', 'love', 8),
  pexels(8134745, 'Yeşil Bahçeli Müstakil Ev', 'Modern Home with Green Garden', 'müstakil ev bahçe havuz aile house garden', 'homes', 'love', 5),
  pexels(41389905, 'Taş ve Ahşap Minimalist Salon', 'Minimalist Stone & Wood Living Room', 'salon dekorasyon iç mimari ev ahşap living room', 'homes', 'love', 4),
  pexels(19846379, 'Balkonlu Beyaz Minimalist Mutfak', 'White Minimalist Kitchen & Balcony', 'mutfak beyaz minimalist ev dekorasyon kitchen', 'homes', 'love', 3),
  pexels(7061333, 'Panoramik Balkonlu Aydınlık Ev', 'Sunlit Dining & Panoramic Balcony', 'balkon manzara ev güneş ışık apartment', 'homes', 'love', 4),
  pexels(30765736, 'Bitkili & Balkon Bahçeli Salon', 'Cozy Living Room & Balcony Garden', 'balkon bahçe bitkiler ev huzur plants', 'homes', 'love', 5),
  pexels(36662646, 'Doğal Işıklı Şehir Dairesi', 'Bright Urban Apartment with Plants', 'daire ev dekorasyon bitki salon apartment', 'homes', 'love', 3),
  pexels(6782439, 'Şehir Manzaralı Aydınlık Yatak Odası', 'Sunlit Bedroom with City View', 'yatak odası manzara sabah ev bedroom', 'homes', 'love', 2),
  pexels(7301137, 'Bej Tonlarda Sıcak Okuma Köşesi', 'Warm Beige Minimalist Lounge Corner', 'bej salon koltuk sıcak ev aesthetic home', 'homes', 'love', 11),
  pexels(33622445, 'Minimalist Giyinme Odası & Dolap', 'Minimalist Walk-In Closet & Wardrobe', 'giyinme odası gardırop düzen ev closet wardrobe', 'homes', 'love', 3),
  pexels(6634896, 'Spa Küvetli Aydınlık Banyo', 'Sunlit Freestanding Bathtub Spa', 'banyo küvet spa huzur minimalist bathroom', 'homes', 'wellness', 6),
  pexels(32471851, 'Yerden Tavana Ev Kütüphanesi', 'Floor-to-Ceiling Cozy Home Library', 'kütüphane kitaplık okuma odası ev library shelves', 'homes', 'growth', 10),
  pexels(37518002, 'Şömineli Sıcak Oturma Odası', 'Warm Living Room with Fireplace', 'şömine salon kış sıcak ev fireplace cozy', 'homes', 'love', 12),
  pexels(35692756, 'Evde Espresso & Kahve Köşesi', 'Home Espresso & Coffee Bar Counter', 'kahve köşesi espresso makinesi mutfak coffee bar', 'homes', 'love', 2),
  pexels(33287940, 'Bahçede Pergola & Geniş Teras', 'Modern Garden Pergola & Terrace', 'teras bahçe pergola açık hava oturma patio', 'homes', 'love', 6),
  pexels(29559667, 'Doğal Ahşap Yemek Odası', 'Minimalist Natural Wood Dining Room', 'yemek odası ahşap masa aile sofra dining room', 'homes', 'love', 9),
  pexels(35018314, 'Yüksek Tavanlı Güneşli Loft', 'High-Ceiling Sunlit Modern Loft', 'loft yüksek tavan cam pencere modern daire apartment', 'homes', 'love', 7),
  pexels(33381191, 'Projektörlü Ev Sinema Köşesi', 'Cozy Home Projector Movie Night', 'ev sinema projektör film gecesi rahat cozy home', 'homes', 'love', 11),
  pexels(38071643, 'Mermer Mutfak Adası & Modern Tasarım', 'Minimalist Marble Kitchen Island', 'mermer mutfak adası modern tasarım iç mimari kitchen', 'homes', 'love', 5),
  pexels(14524371, 'Verandada Hamak & Yaz Dinginliği', 'White Hammock on Tropical Veranda', 'veranda hamak yazlık bahçe dinlenme hammock', 'homes', 'wellness', 7),
  pexels(35136019, 'Gün Işığı Alan Minimalist Ev Ofisi', 'Sunlit Minimalist Wooden Home Office', 'ev ofisi çalışma odası masa gün ışığı home office', 'homes', 'career', 2),
  pexels(39486247, 'Zeytin Ağaçlı Akdeniz Taş Evi', 'Mediterranean Stone Cottage & Olive Tree', 'taş ev köy evi bağ evi zeytin ağacı akdeniz cottage', 'homes', 'love', 8),
  pexels(31267704, 'Camlı Kış Bahçesi & Aydınlık Alan', 'Bright Glass Sunroom & Garden View', 'kış bahçesi cam oda bitki güneş sunroom conservatory', 'homes', 'love', 4),
  pexels(30332492, 'Yeni Evin Anahtarları & Taşınma', 'Keys in Hand for Your New Home', 'yeni ev anahtar taşınma hayal ev ownership keys', 'homes', 'finance', 10),

  // === 3. WEALTH, CARS & FREEDOM (21 Unique Pexels + 1 Local = 22) ===
  pexels(14820447, 'Nakit Akışı & Finansal Güç', 'Cash Flow & Financial Clarity', 'para dolar nakit zenginlik bolluk cash dollar', 'wealth', 'finance', 3),
  pexels(10996006, 'Old Money Zarafeti & Bereket', 'Old Money Aesthetic Abundance', 'para old money bereket zenginlik estetik wealth', 'wealth', 'finance', 8),
  pexels(35463236, 'Zamansız Altın Klasik Saat', 'Timeless Gold Luxury Watch', 'saat altın lüks başarı zaman watch gold luxury', 'wealth', 'finance', 11),
  pexels(29421871, 'Direksiyon Başında Zarafet', 'Luxury Timepiece & Smooth Drive', 'araba saat lüks başarı yaşam car watch', 'wealth', 'finance', 10),
  pexels(29112745, 'Spor Araba & Özgürlük Hedefi', 'Sports Car & Aviation Freedom', 'spor araba özel jet lüks başarı özgürlük supercar', 'wealth', 'finance', 12),
  pexels(30462811, 'Özel Jet ile Global İş Seyahati', 'Private Jet Executive Travel', 'özel jet iş insanı global lüks başarı private jet', 'wealth', 'finance', 10),
  pexels(29964445, 'Marbella Yat Limanı & Marina', 'Marbella Marina Yachts & Lifestyle', 'yat tekne liman marbella lüks zenginlik yacht', 'wealth', 'finance', 7),
  pexels(40352882, 'Klasik Porsche & Zamansız Tasarım', 'Classic Vintage Porsche 911 Detail', 'porsche klasik araba vintage spor otomobil classic car', 'wealth', 'finance', 9),
  pexels(30138699, 'Modern Elektrikli SUV & Yeni Yollar', 'Modern Electric SUV on Mountain Road', 'elektrikli araba suv yeni araba yolculuk electric car', 'wealth', 'finance', 6),
  pexels(30454754, 'Sahil Yolunda Cabrio Gün Batımı', 'Coastal Convertible Drive at Sunset', 'cabrio üstü açık araba sahil deniz özgürlük convertible', 'wealth', 'travel', 7),
  pexels(6770609, 'Yatırım, Borsa & Portföy Takibi', 'Investment Portfolio & Market Charts', 'borsa yatırım hisse finans grafik para investing', 'wealth', 'finance', 2),
  pexels(29568695, 'Gayrimenkul & Emlak Yatırımı', 'Real Estate & Property Investment', 'emlak tapu gayrimenkul anahtar yatırım real estate', 'wealth', 'finance', 11),
  pexels(20562279, 'Business Class & Konforlu Uçuş', 'First-Class Leather Cabin Comfort', 'business class uçuş lüks seyahat kabin lounge flight', 'wealth', 'travel', 5),
  pexels(35623825, 'Minimalist Butik Lüks Otel Mimarisi', 'Minimalist Boutique Luxury Hotel', 'butik otel lobi mimari lüks konaklama luxury hotel', 'wealth', 'travel', 8),
  pexels(10975691, 'Deniz Manzaralı Pasif Gelir & Özgürlük', 'Ocean-View Laptop & Passive Income', 'pasif gelir uzaktan çalışma deniz laptop özgürlük remote', 'wealth', 'finance', 6),
  pexels(40209642, 'Sade Quiet Luxury Çanta & Aksesuar', 'Quiet Luxury Beige Handbag & Shades', 'çanta güneş gözlüğü old money quiet luxury stil aksesuar', 'wealth', 'finance', 4),
  pexels(5466785, 'Bilinçli Bütçe & Tasarruf Planı', 'Intentional Budget & Savings Ledger', 'bütçe tasarruf birikim finans defter hesap budget savings', 'wealth', 'finance', 1),
  pexels(35933227, 'Minimal Altın Mücevher & Zarafet', 'Minimalist Gold Jewelry Aesthetic', 'altın yüzük kolye takı mücevher zarafet gold jewelry', 'wealth', 'finance', 9),
  pexels(4512439, 'Gece Şehrinde Direksiyon & Özgürlük', 'Night City Drive Behind the Wheel', 'gece sürüş araba şehir ışıkları özgürlük night drive', 'wealth', 'finance', 11),
  pexels(6646924, 'Paylaşım, Bağış & Topluluk Bereketi', 'Giving Back & Community Kindness', 'bağış yardım paylaşım iyilik topluluk charity kindness', 'wealth', 'growth', 12),
  pexels(31325387, 'Borçsuz, Sakin & Huzurlu Sabahlar', 'Debt-Free Calm Morning on Balcony', 'huzur borçsuz sakin sabah kahvaltı balkon freedom calm', 'wealth', 'wellness', 5),

  // === 4. CAREER, FOUNDER & EDUCATION (23 Unique Pexels + 1 Local = 24) ===
  pexels(36023875, 'Minimalist Çalışma Masası & Odak', 'Minimalist Desk & Deep Focus', 'çalışma masası laptop kitap kariyer odak workspace desk', 'career', 'career', 1),
  pexels(30812807, 'Yaratıcı Atölye & Tasarım Defterleri', 'Creative Workspace & Stationery', 'defter kırtasiye tasarım yaratıcılık notebook studio', 'career', 'career', 3),
  pexels(30703811, 'Sabah Planı, Kahve & Ajanda', 'Morning Planner & Espresso Flatlay', 'ajanda kahve plan hedef disiplin journal', 'career', 'career', 1),
  pexels(38936160, 'Sakin Kütüphane & Araştırma Köşesi', 'Cozy Study Desk & Research Books', 'ders çalışma öğrenme sınav kitap başarı study', 'career', 'growth', 2),
  pexels(36733322, 'Kurucu Ekip & Strateji Masası', 'Founder Team & Business Strategy', 'girişim startup ekip iş kurmak strateji founder', 'career', 'career', 5),
  pexels(34221175, 'Sahne & Keynote Sunumu', 'Keynote Stage & Public Speaking', 'sunum konuşma sahne liderlik başarı presentation', 'career', 'career', 6),
  pexels(39204831, 'Hedefleri Aşan Gelir & Büyüme', 'Scaling Revenue & Growth Metrics', 'satış gelir büyüme iş başarısı performans revenue', 'career', 'career', 10),
  pexels(7713415, 'Mezuniyet, Kep & Diploma Başarısı', 'University Graduation & Diploma', 'mezuniyet diploma üniversite yüksek lisans eğitim graduation', 'career', 'growth', 6),
  pexels(34623273, 'Yurt Dışı Üniversite & Sonbahar Kampüsü', 'Historic University Campus in Autumn', 'üniversite kampüs yurt dışı eğitim burs yüksek lisans campus', 'career', 'growth', 9),
  pexels(5408919, 'Yeni Yabancı Dil Öğrenme Rutini', 'Learning a New Language & Notes', 'yabancı dil ingilizce almanca ispanyolca eğitim language study', 'career', 'growth', 2),
  pexels(39142999, 'Kendi Kafesini & Fırınını Açmak', 'Opening My Own Artisan Coffee Shop', 'kafe fırın işletme girişim kahve dükkanı cafe owner', 'career', 'career', 5),
  pexels(16470015, 'Kendi Moda & Tasarım Butiğim', 'My Minimalist Fashion Boutique', 'butik moda giyim marka girişim mağaza fashion boutique', 'career', 'career', 4),
  pexels(7383469, 'Podcast & Ses Stüdyosu Kurmak', 'Podcast Microphone & Audio Studio', 'podcast mikrofon ses yayın medya içerik studio', 'career', 'career', 3),
  pexels(35691843, 'Video, Kamera & İçerik Üretim Masası', 'Video Creator & Camera Desk Setup', 'youtube video kamera içerik üretici kurgu creator studio', 'career', 'career', 4),
  pexels(35779124, 'Yazılım, Kodlama & Ürün Geliştirme', 'Minimalist Coding & Software Setup', 'yazılım kodlama mühendis geliştirici teknoloji coding tech', 'career', 'career', 2),
  pexels(6615235, 'Mimari Çizim, Eskiz & Tasarım Masası', 'Architect Blueprints & Design Desk', 'mimar çizim proje tasarım sanat eskiz architect blueprint', 'career', 'career', 5),
  pexels(15695512, 'Kendi Kitabımı Yazmak & Yayımlamak', 'Writing & Publishing My Own Book', 'kitap yazmak yazar daktilo edebiyat yayın author writing', 'career', 'growth', 11),
  pexels(7005688, 'Ödül, Kupa & Zirve Başarısı', 'Leadership Award & Milestone Trophy', 'ödül kupa başarı zirve birincilik trophy award', 'career', 'career', 12),
  pexels(8441817, 'Yeni İş Sözleşmesi & İmza Anı', 'Signing the Big Career Contract', 'sözleşme imza anlaşma yeni iş terfi ortaklık contract', 'career', 'career', 3),
  pexels(8761674, 'Konferans, Zirve & Güçlü Networking', 'Business Conference & Networking', 'konferans networking etkinlik iş ağı liderlik conference', 'career', 'career', 8),
  pexels(3861566, 'Mentorluk & İlham Veren Liderlik', 'Mentorship & Supportive Leadership', 'mentorluk liderlik koçluk ekip yönetimi mentorship', 'career', 'career', 7),
  pexels(17789335, 'Sahilden Uzaktan Çalışma Özgürlüğü', 'Working Remotely by the Ocean', 'remote work dijital göçebe sahil laptop freelance deniz', 'career', 'career', 7),
  pexels(7857523, 'Kendi E-Ticaret Markam & Paketleme', 'Packing Orders for My Own Brand', 'e-ticaret marka paket kargo küçük işletme girişim ecommerce', 'career', 'career', 9),

  // === 5. WELLNESS, SPORT & SELF-CARE (25 Unique Pexels + 1 Local = 26) ===
  pexels(35553889, 'Aydınlık Stüdyoda Yoga Pratiği', 'Minimalist Studio Yoga Practice', 'yoga esneklik stüdyo spor sağlık huzur', 'wellness', 'wellness', 1),
  pexels(8436771, 'Derin Meditasyon & İçsel Sessizlik', 'Deep Meditation & Inner Calm', 'meditasyon huzur zihin farkındalık sakinlik meditation', 'wellness', 'growth', 1),
  pexels(40667036, 'Açık Havada Pilates & Esneklik', 'Outdoor Pilates in Morning Sunlight', 'pilates spor açık hava form fit sağlık', 'wellness', 'wellness', 5),
  pexels(28735804, 'Gün Doğumunda Park Koşusu', 'Sunrise Park Morning Run', 'koşu maraton sabah sporu disiplin running', 'wellness', 'wellness', 3),
  pexels(38055044, 'Güç Antrenmanı & Disiplin (Gym)', 'Strength Training & Gym Focus', 'spor salonu gym ağırlık kas güç fitness dumbbell', 'wellness', 'wellness', 2),
  pexels(312418, 'Sabah Kahvesi & Sakin Ritüel', 'Morning Latte & Slow Self-Care', 'kahve latte sabah rutini huzur coffee ritual', 'wellness', 'wellness', 2),
  pexels(36177121, 'Sağlıklı Kahvaltı & Matcha Çayı', 'Healthy Breakfast & Matcha Tea', 'kahvaltı matcha salata temiz beslenme diyet clean eating', 'wellness', 'wellness', 3),
  pexels(33675674, 'Avokado Tost & Yeşil Enerji', 'Avocado Toast & Green Energy', 'avokado tost sağlıklı beslenme brunch', 'wellness', 'wellness', 4),
  pexels(6724446, 'Gua Sha, Mum & Akşam Bakımı', 'Jade Roller & Evening Skincare', 'cilt bakımı spa gua sha mum huzur skincare', 'wellness', 'wellness', 1),
  pexels(39344587, 'Aromaterapi & Lüks Spa Günü', 'Aromatherapy Oils & Spa Day', 'spa masaj aromaterapi dinlenme bakım wellness', 'wellness', 'wellness', 8),
  pexels(34015721, 'Güneşli Kortta Tenis Ritüeli', 'Sunny Tennis Court & Rackets', 'tenis kort raket spor elit yaz tennis', 'wellness', 'wellness', 6),
  pexels(34079417, 'Mavi Kortta Padel Sporu', 'Padel Racket on Sunlit Blue Court', 'padel raket spor takım sosyal fitness padel', 'wellness', 'wellness', 5),
  pexels(36833355, 'Reformer Pilates Stüdyosu', 'Bright Reformer Pilates Studio', 'reformer pilates aletli pilates postür esneklik studio', 'wellness', 'wellness', 2),
  pexels(5007830, 'Açık Denizde Yüzme & Yaz Enerjisi', 'Open Ocean Swimming & Summer', 'yüzme deniz okyanus su sporu yaz swimming', 'wellness', 'wellness', 7),
  pexels(21905722, 'Zirvede Doğa Yürüyüşü (Trekking)', 'Mountain Peak Hiking at Sunrise', 'dağ yürüyüş trekking zirve doğa macera hiking', 'wellness', 'wellness', 9),
  pexels(39458322, 'Gün Batımında Bisiklet Sürüşü', 'Sunset Cycling on Tree-Lined Path', 'bisiklet kardiyo doğa spor açık hava cycling', 'wellness', 'wellness', 5),
  pexels(9945076, 'Boks Eldiveni & Yüksek Tempo', 'Boxing Gloves & Strength Conditioning', 'boks kickboks kondisyon güç spor boxing', 'wellness', 'wellness', 4),
  pexels(40575786, 'Maraton Bitişi & Madalya Gururu', 'Marathon Finish & Medal Celebration', 'maraton yarış madalya başarı koşu marathon medal', 'wellness', 'wellness', 10),
  pexels(38606024, 'Taze Meyveli Acai & Smoothie Kasesi', 'Fresh Berry Acai Smoothie Bowl', 'smoothie acai bowl meyve sağlıklı beslenme protein', 'wellness', 'wellness', 6),
  pexels(37607165, 'Organik Semt Pazarı & Taze Sebzeler', 'Fresh Organic Farmers Market', 'organik pazar sebze meyve doğal beslenme farmers market', 'wellness', 'wellness', 5),
  pexels(8092430, 'Ahşap Sauna & Bedensel Toparlanma', 'Warm Wooden Sauna & Recovery', 'sauna hamam detoks toparlanma wellness spa recovery', 'wellness', 'wellness', 11),
  pexels(4045539, 'Güneşli Beyaz Çarşaflar & Derin Uyku', 'Crisp White Linen & Restful Sleep', 'uyku dinlenme sabah güneş yatak huzur deep sleep', 'wellness', 'wellness', 1),
  pexels(6653641, 'Limonlu Su & Günlük Hidrasyon', 'Morning Lemon Water & Hydration', 'su limon vitamin sabah sağlık detoks hydration', 'wellness', 'wellness', 1),
  pexels(17731950, 'Işıltılı Saç, Doğal Gülüş & Özgüven', 'Natural Sunlit Glow & Healthy Hair', 'saç bakım güzellik özgüven gülüş güneş glow', 'wellness', 'wellness', 7),
  pexels(8734654, 'Ormanda Derin Nefes & Dijital Detoks', 'Deep Breath in Sunlit Forest', 'orman nefes dijital detoks doğa huzur mindfulness', 'wellness', 'growth', 8),

  // === 6. LOVE, FRIENDS & JOY (23 Unique Pexels) ===
  pexels(33360448, 'Gün Batımında El Ele Sahil Yürüyüşü', 'Holding Hands at Sunset Beach', 'aşk sevgili ilişki sahil gün batımı romantik love couple', 'love', 'love', 6),
  pexels(30072069, 'Gün Batımında Romantik Piknik', 'Romantic Sunset Picnic Together', 'piknik aşk randevu romantik yaz date', 'love', 'love', 6),
  pexels(39926344, 'Çiçeklerle Dolu Zarif Kır Düğünü', 'Romantic Outdoor Wedding Florals', 'düğün evlilik çiçek kutlama aşk wedding', 'love', 'love', 9),
  pexels(6500708, 'Mutlu Yuva, Çiçekler & Sadık Dost', 'Joyful Couple, Bouquet & Dog', 'aile yuva mutluluk evlilik köpek family', 'love', 'love', 5),
  pexels(5738245, 'Açık Havada Kahkaha Dolu Masa', 'Outdoor Laughter & Gathering', 'dostluk kutlama yaz akşamı arkadaşlık gathering', 'love', 'love', 7),
  pexels(6954050, 'Mum Işığında Samimi Akşam Yemeği', 'Candlelit Cozy Dinner with Friends', 'mum ışığı akşam yemeği dostlar kutlama cozy dinner', 'love', 'love', 12),
  pexels(40466177, 'Güneşli Parkta Golden Retriever Neşesi', 'Golden Retriever Joy in Sunny Park', 'köpek golden retriever evcil hayvan neşe dog pet', 'love', 'love', 5),
  pexels(39919257, 'Nişan Yüzüğü & Evlilik Teklifi', 'Engagement Ring & Romantic Promise', 'nişan yüzük evlilik teklifi aşk söz proposal ring', 'love', 'love', 6),
  pexels(30818114, 'Şehirde Sıcak Kahve Randevusu', 'Cozy Window Cafe Date Together', 'randevu kahve çift kafe aşk sohbet coffee date', 'love', 'love', 3),
  pexels(5424608, 'Birlikte Akşam Yemeği Pişirmek', 'Happy Couple Cooking Together', 'çift mutfak yemek pişirme ev sıcaklığı cooking couple', 'love', 'love', 2),
  pexels(30335475, 'Çift Olarak Tren & Keşif Yolculuğu', 'Couple Traveling by Scenic Train', 'çift seyahat tren macera birlikte tatil couple travel', 'love', 'travel', 8),
  pexels(4009376, 'Evde Sarılma & Sakin Film Akşamı', 'Cozy Couple Cuddling on Couch', 'ev akşamı film sarılma huzur çift cozy night', 'love', 'love', 11),
  pexels(10058450, 'Yakın Arkadaşlarla Güneşli Brunch', 'Al Fresco Brunch with Best Friends', 'arkadaşlar brunch kahve sohbet kız kıza best friends', 'love', 'love', 4),
  pexels(31337198, 'Taze Lale Buketi & Bahar Zarafeti', 'Fresh Minimalist Tulip Bouquet', 'çiçek buket lale şakayık jest zarafet flowers bouquet', 'love', 'love', 4),
  pexels(39974776, 'Güneşli Koltukta Uyuyan Tatlı Kedi', 'Cozy Cat Napping on Sunlit Sofa', 'kedi evcil hayvan sahiplenme huzur ev cat pet', 'love', 'love', 3),
  pexels(30601584, 'Aileyle Güneşli Pazar Kahvaltısı', 'Sunlit Sunday Family Breakfast Table', 'aile pazar kahvaltısı sofra birliktelik family breakfast', 'love', 'love', 5),
  pexels(30015473, 'Minik Eller & Ebeveynlik Hayali', 'Parents Holding Newborn Baby Hands', 'bebek anne baba aile ebeveynlik sevgi baby newborn', 'love', 'love', 9),
  pexels(30421148, 'Konser, Müzik & Dostlarla Kutlama', 'Vibrant Night Celebration & Music', 'konser festival parti müzik eğlence dans concert friends', 'love', 'love', 7),
  pexels(41394396, 'Doğum Günü Pastası & Yeni Dilekler', 'Birthday Cake & Lit Candles Wish', 'doğum günü pasta mum kutlama dilek birthday celebration', 'love', 'love', 10),
  pexels(35565118, 'Birlikte Dağ & Doğa Yürüyüşü', 'Couple Hiking a Lush Mountain Trail', 'çift doğa yürüyüş macera dağ birlikte couple hike', 'love', 'travel', 6),
  pexels(36824935, 'Balmumu Mühürlü El Yazısı Mektup', 'Wax-Sealed Handwritten Love Letter', 'mektup balmumu mühür el yazısı romantik sürpriz letter', 'love', 'love', 2),
  pexels(6803501, 'Kış Şöminesi & Sıcak Sohbetler', 'Cozy Fireside Winter Cabin Evening', 'şömine kış dağ evi sıcak sohbet dostlar fireplace', 'love', 'love', 12),
  pexels(933964, 'Yeni Sosyal Çevre & İlham Topluluğu', 'Warm Community & Inspiring Friends', 'topluluk kulüp yeni arkadaşlar kahve sohbet community', 'love', 'growth', 4),

  // === 7. AESTHETIC, ART, STYLE & HOBBIES (27 Unique Pexels) ===
  pexels(40793890, 'Sanat & Tuvalde Okyanus Gün Batımı', 'Framed Ocean Sunset Painting', 'resim sanat tablo yaratıcılık hobi art painting', 'style', 'growth', 3),
  pexels(38942994, 'Sakin Okyanus Dalgaları & Huzur', 'Peaceful Ocean Sunset Waves', 'okyanus deniz gün batımı sakinlik doğa ocean', 'style', 'wellness', 8),
  pexels(4319026, 'Gün Batımında Sörf & Özgür Ruh', 'Sunset Ocean Surfing Freedom', 'sörf deniz yaz macera özgürlük surf', 'style', 'travel', 7),
  pexels(27138335, 'Analog Fotoğrafçılık — Klasik Leica', 'Classic Leica Vintage Film Camera', 'kamera fotoğrafçılık analog hobi estetik camera', 'style', 'growth', 4),
  pexels(15535547, 'El Yapımı Toprak Seramikler', 'Handmade Earthy Clay Pottery', 'seramik çömlek el işi atölye hobi pottery ceramics', 'style', 'growth', 2),
  pexels(19659024, 'Piyano, Notalar & Çiçekler', 'Piano, Sheet Music & Flowers', 'piyano müzik enstrüman sanat hobi piano music', 'style', 'growth', 3),
  pexels(39325653, 'Sıcak Işıklı Bağımsız Kitabevi', 'Cozy Independent Bookshop', 'kitap kitabevi okuma kültür gelişim books reading', 'style', 'growth', 1),
  pexels(34994646, 'Latte Art, Kitap & Yavaş Sabahlar', 'Latte Art & Books Slow Morning', 'kahve latte kitap yavaş yaşam coffee aesthetic', 'style', 'wellness', 2),
  pexels(33469138, 'Minimalist Kapsül Gardırop', 'Minimalist Capsule Wardrobe Flatlay', 'moda stil gardırop kıyafet şıklık fashion style', 'style', 'growth', 3),
  pexels(11511219, 'Zamansız Bej Monokrom Stil', 'Timeless Beige Monochrome Fashion', 'moda bej zarafet old money stil fashion beige', 'style', 'growth', 10),
  pexels(32815159, 'Plak Çalar & Vinil Koleksiyonu', 'Vintage Vinyl Turntable & Records', 'plak vinil pikap müzik nostalji ev vinyl turntable', 'style', 'growth', 11),
  pexels(13095270, 'Gün Işığında Akustik Gitar', 'Acoustic Guitar in Warm Sunlight', 'gitar akustik müzik enstrüman beste hobi guitar music', 'style', 'growth', 5),
  pexels(6925186, 'Suluboya Paleti & Resim Atölyesi', 'Watercolor Palette & Artist Brushes', 'suluboya fırça resim çizim boya atölye watercolor art', 'style', 'growth', 4),
  pexels(33534834, 'Evde Ekşi Maya Ekmek & Pastacılık', 'Artisan Homemade Sourdough Baking', 'ekşi maya ekmek mutfak pastacılık yemek hobi sourdough', 'style', 'growth', 2),
  pexels(16911302, 'Evde Pour-Over Barista Ritüeli', 'Minimalist Pour-Over Coffee Brewing', 'filtre kahve pour over v60 barista kahve demleme coffee', 'style', 'wellness', 1),
  pexels(30433332, 'İtalyan Sokaklarında Beyaz Vespa', 'Vintage White Vespa in Italy', 'vespa motor scooter italya yaz özgürlük vespa', 'style', 'travel', 6),
  pexels(30193941, 'Çiçek Sepetli Vintage Bisiklet', 'Vintage Bicycle with Floral Basket', 'bisiklet çiçek sepet bahar avrupa estetik vintage bike', 'style', 'travel', 5),
  pexels(4501113, 'Güneşli Ev Bitkileri & Bahçecilik', 'Sunlit Potted Houseplants Care', 'bitki saksı çiçek bahçecilik ev yeşil houseplants', 'style', 'wellness', 4),
  pexels(10060570, 'Sabah Günlüğü (Journaling & Kalem)', 'Morning Journaling & Open Notebook', 'günlük defter kalem yazı farkındalık journaling notebook', 'style', 'growth', 1),
  pexels(39705741, 'Modern Sanat Müzesi & Sergi Gezisi', 'Minimalist Contemporary Art Museum', 'müze sergi sanat galeri kültür mimari art museum', 'style', 'growth', 9),
  pexels(10637224, 'Güneşli Stüdyoda Dans & Bale', 'Sunlit Ballet & Dance Studio', 'dans bale hareket estetik esneklik stüdyo dance ballet', 'style', 'wellness', 3),
  pexels(38239806, 'Yün Yumakları, Örgü & El Emeği', 'Cozy Wool Yarn & Handmade Craft', 'örgü dikiş el işi yün hobi sakinlik knitting craft', 'style', 'growth', 11),
  pexels(33711974, 'İmza Parfüm & Minimal Masa Estetiği', 'Minimalist Signature Perfume Bottle', 'parfüm koku şişe zarafet minimalist estetik perfume', 'style', 'growth', 6),
  pexels(38103285, 'Yıldızlı Gökyüzü & Samanyolu Gözlemi', 'Starry Night Sky & Milky Way', 'yıldız samanyolu gece astronomi gökyüzü doğa stargazing', 'style', 'growth', 8),
  pexels(16309016, 'Bej Trençkot & Şehir Sokak Stili', 'Beige Trench Coat & Street Style', 'trençkot sokak stili moda gözlük şıklık street style', 'style', 'growth', 10),
  pexels(23944770, 'Turkuaz Gölde Kano & Su Keşfi', 'Kayaking Across Turquoise Water', 'kano kürek göl deniz doğa yaz macera kayak', 'style', 'travel', 7),
  pexels(37472964, 'Gece Retro Sinema & Film Kültürü', 'Retro Boutique Cinema at Night', 'sinema film festival kültür gece retro cinema movie', 'style', 'growth', 12),
];
