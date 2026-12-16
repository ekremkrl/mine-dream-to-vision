import type {
  BoardItem,
  BoardState,
  GoalCategory,
  Language,
  MonthlyActionStep,
  PlanKind,
  StepEditedField,
} from '../types/board';
import {
  classifyGoalCategory,
  classifyGoalIntent,
  inferTargetMonth,
  type GoalIntentClassification,
} from './goalClassifier.ts';
import type { LegacyPlanBackupRecord } from './storage.ts';

interface CategoryStageCopy {
  prepTr: ((title: string) => string)[];
  targetTr: ((title: string) => string)[];
  reviewTr: ((title: string) => string)[];
  prepEn: ((title: string) => string)[];
  targetEn: ((title: string) => string)[];
  reviewEn: ((title: string) => string)[];
}

// Legacy V1 templates — preserved strictly for unmodified legacy boards and legacy regression tests
const LEGACY_CATEGORY_STAGE_COPY: Record<GoalCategory, CategoryStageCopy> = {
  travel: {
    prepTr: [
      (t) => `“${t}” için bütçe çıkar, pasaport/vize kontrolü yap ve uçuş fiyat alarmı kur`,
      (t) => `“${t}” rotası için ideal tarihleri netleştir, konaklama kısa listeni oluştur`,
    ],
    targetTr: [
      (t) => `“${t}” seyahatini gerçekleştir — planı yaşa ve anılarını panonda mühürle`,
      (t) => `“${t}” yolculuğuna çık ve keşif listendeki ana deneyimleri tamamla`,
    ],
    reviewTr: [
      (t) => `“${t}” deneyiminden öne çıkan anı/dersleri not et ve yeni keşif fonunu tazele`,
    ],
    prepEn: [
      (t) => `Budget for “${t}”, check passport/visa dates, and set flight price alerts`,
      (t) => `Lock your ideal travel window and shortlist stays for “${t}”`,
    ],
    targetEn: [
      (t) => `Take the “${t}” trip — live the itinerary and stamp it achieved on your board`,
      (t) => `Set off on “${t}” and experience your top must-see highlights`,
    ],
    reviewEn: [
      (t) => `Capture favorite memories from “${t}” and seed your next adventure fund`,
    ],
  },
  finance: {
    prepTr: [
      (t) => `“${t}” için aylık gelir-gider fotoğrafını çıkar ve sabit birikim/yatırım oranı belirle`,
      (t) => `“${t}” hayalini küçük aylık dilimlere böl, gereksiz sabit giderleri sadeleştir`,
    ],
    targetTr: [
      (t) => `“${t}” için otomatik birikim/yatırım kuralını veya yeni gelir kanalını devreye al`,
      (t) => `“${t}” hayaline uygun finansal adımını at ve kendi notlarını güncelle`,
    ],
    reviewTr: [
      (t) => `“${t}” tarafındaki nakit akışı ve birikim büyümesini gözden geçirip sıradaki adıma ayarla`,
    ],
    prepEn: [
      (t) => `Audit your cash flow for “${t}” and define a fixed monthly savings/investment rate`,
      (t) => `Break “${t}” into monthly steps and trim recurring leaks`,
    ],
    targetEn: [
      (t) => `Activate your automated saving, investment, or income move for “${t}”`,
      (t) => `Take your key financial step for “${t}” and review your numbers`,
    ],
    reviewEn: [
      (t) => `Review net progress on “${t}” and calibrate next quarter’s allocation`,
    ],
  },
  career: {
    prepTr: [
      (t) => `“${t}” için portföy/teklif materyallerini yenile ve 2 güvenilir kişiden geri bildirim al`,
      (t) => `“${t}” hayaline giden 3 beceri veya bağlantıyı listele ve ilk mesajları at`,
    ],
    targetTr: [
      (t) => `“${t}” için ana başvuruyu, lansmanı veya görüşmeyi adım adım tamamla`,
      (t) => `“${t}” projeni görünür kıl — ilk gerçek çıktıyı yayınla veya müşteriye sun`,
    ],
    reviewTr: [
      (t) => `“${t}” sonuçlarını gözden geçir, neyin en çok değer ürettiğini çıkar ve sıradaki adımı seç`,
    ],
    prepEn: [
      (t) => `Refresh your portfolio/pitch for “${t}” and ask 2 trusted peers for sharp feedback`,
      (t) => `Map the top 3 contacts or skills needed for “${t}” and send your first outreach`,
    ],
    targetEn: [
      (t) => `Ship the core launch, application, or flagship conversation for “${t}”`,
      (t) => `Put “${t}” into the world — publish, pitch, or present your work`,
    ],
    reviewEn: [
      (t) => `Evaluate traction on “${t}” and double down on what created real leverage`,
    ],
  },
  wellness: {
    prepTr: [
      (t) => `“${t}” için haftada 3 gün sabit takvim bloğu ayır ve başlangıç ölçümlerini not et`,
      (t) => `“${t}” rutinine engel olan 2 alışkanlığı belirle ve ortamını destekleyici hale getir`,
    ],
    targetTr: [
      (t) => `“${t}” için 30 günlük kesintisiz ritmi uygula — uyku, hareket ve enerji dengeni koru`,
      (t) => `“${t}” alışkanlığını günlük yaşamının doğal parçasına dönüştür ve gelişimini işaretle`,
    ],
    reviewTr: [
      (t) => `“${t}” rutininin enerjine etkisini değerlendir ve sürdürülebilir yeni seviyeni belirle`,
    ],
    prepEn: [
      (t) => `Block 3 fixed weekly sessions for “${t}” and log your baseline energy`,
      (t) => `Remove 2 friction triggers blocking “${t}” and set up your environment`,
    ],
    targetEn: [
      (t) => `Run a steady 30-day rhythm for “${t}” protecting sleep, movement, and calm`,
      (t) => `Lock “${t}” into your weekly identity and celebrate your consistency`,
    ],
    reviewEn: [
      (t) => `Check how “${t}” shifted your energy and refine your sustainable routine`,
    ],
  },
  love: {
    prepTr: [
      (t) => `“${t}” için yaşam alanını sadeleştir, seni yoran fazlalıkları çıkar ve niyetini netleştir`,
      (t) => `“${t}” hayaline uygun alan, zaman veya koşullar için küçük bir keşif yap`,
    ],
    targetTr: [
      (t) => `“${t}” için beklediğin adımı at — kaliteli zaman veya mekan dönüşümünü gerçekleştir`,
      (t) => `“${t}” vizyonunu güzel bir jest, düzenleme veya paylaşım anıyla hayata geçir`,
    ],
    reviewTr: [
      (t) => `“${t}” alanındaki huzur ve bağı besleyen küçük ritüelleri aylık takvimine sabitle`,
    ],
    prepEn: [
      (t) => `Clear clutter and create intentional space & clarity around “${t}”`,
      (t) => `Research and map the practical pieces needed to welcome “${t}”`,
    ],
    targetEn: [
      (t) => `Take the heartfelt move for “${t}” — host, transform your space, or connect deeply`,
      (t) => `Bring “${t}” to life through an intentional upgrade or meaningful shared moment`,
    ],
    reviewEn: [
      (t) => `Keep one monthly ritual alive that nurtures the warmth of “${t}”`,
    ],
  },
  growth: {
    prepTr: [
      (t) => `“${t}” için en iyi 1 kaynak/eğitim seç ve haftalık 2 saatlik çalışma bloğu kilitle`,
      (t) => `“${t}” konusunda nereden başlayacağını 3 net alt başlığa böl`,
    ],
    targetTr: [
      (t) => `“${t}” için seçtiğin pratiği tamamla ve öğrendiklerini küçük bir çıktıya dönüştür`,
      (t) => `“${t}” hayalinde görünür bir eşiği geç — tamamla, paylaş veya uygula`,
    ],
    reviewTr: [
      (t) => `“${t}” ile kazandığın yeni perspektifi 5 dakikada özetle ve bir sonraki eşiği seç`,
    ],
    prepEn: [
      (t) => `Pick 1 focused book, course, or mentor for “${t}” and protect 2 weekly study hours`,
      (t) => `Break “${t}” into 3 approachable skill steps`,
    ],
    targetEn: [
      (t) => `Complete your core practice for “${t}” and produce one tangible artifact or result`,
      (t) => `Cross a visible milestone in “${t}” — finish, apply, or share what you built`,
    ],
    reviewEn: [
      (t) => `Spend 5 minutes journaling what shifted through “${t}” and pick your next stretch`,
    ],
  },
};

// Optional on-demand seasonal ideas (used on Legacy boards automatically; in V2 ONLY when user taps "Öneri al"!)
const SEASONAL_RHYTHM: Record<number, Record<GoalCategory, { tr: string; en: string }>> = {
  1: {
    career: { tr: 'Ocak: Yıllık kariyer niyet cümleni yaz ve ilk sakin adımını seç', en: 'January: Write your one-line career intention and pick a gentle first step' },
    finance: { tr: 'Ocak: Yıllık bütçe çerçevesini ve rahat bir birikim ritmini başlat', en: 'January: Set a comfortable annual budget baseline and steady savings rhythm' },
    wellness: { tr: 'Ocak: Sabah ilk 20 dakikayı telefonsuz geçirerek sakin yıl ritmi kur', en: 'January: Protect the first 20 morning minutes phone-free to anchor calm' },
    travel: { tr: 'Ocak: Bu yıl görmek istediğin 2 rotayı seç ve tatil günlerini işaretle', en: 'January: Pick your top 2 destinations and block vacation dates early' },
    love: { tr: 'Ocak: Evinde seni yoran 10 eşyayı sadeleştirip ferah bir köşe aç', en: 'January: Declutter 10 distracting items and style one calm home corner' },
    growth: { tr: 'Ocak: Yılın merak ettiğin becerisini seç ve ilk okuma/öğrenme listeni oluştur', en: 'January: Choose a skill you feel curious about and start a first reading list' },
  },
  2: {
    career: { tr: 'Şubat: Portföyünü veya proje vitrinini güncelleyip görünürlüğünü artır', en: 'February: Refresh your portfolio or flagship showcase for visibility' },
    finance: { tr: 'Şubat: Kullanmadığın abonelikleri sadeleştir, yıllık finans niyetine göz at', en: 'February: Trim unused subscriptions and check in on your monthly savings rhythm' },
    wellness: { tr: 'Şubat: Haftada 3 gün 30 dakikalık sürdürülebilir hareket bloğunu koru', en: 'February: Sustain 3 weekly 30-minute movement sessions on your calendar' },
    travel: { tr: 'Şubat: Seyahat köşeni ayrı bir notta topla ve ilham veren rotalara bak', en: 'February: Keep a dedicated travel note and browse early-bird inspiration' },
    love: { tr: 'Şubat: Değer verdiğin 2 kişiyle kaliteli, telefonsuz buluşma planla', en: 'February: Host an unhurried, phone-free catch-up with people you love' },
    growth: { tr: 'Şubat: İlk ay öğrendiklerini pratiğe dökecek küçük bir mini deneme yap', en: 'February: Turn last month’s learning into one tiny practical experiment' },
  },
  3: {
    career: { tr: 'Mart: İlk 3 ayın güzel kazanımlarını not et ve 2 ilham veren mesaj at', en: 'March: Note your favorite early-year wins and send 2 warm outreach notes' },
    finance: { tr: 'Mart: İlk çeyrek birikim ve harcama dengesini sakin bir gözle incele', en: 'March: Take a calm look at your Q1 savings and spending balance' },
    wellness: { tr: 'Mart (Bahar Tazeleme): Uyku saatini sabitle ve yıllık sağlık kontrollerini planla', en: 'March (Spring Reset): Anchor your sleep window and schedule check-ups' },
    travel: { tr: 'Mart: Bahar/yaz kaçamağı için rota ve konaklama fikirlerini netleştir', en: 'March: Shape routes and stays for your upcoming spring/summer escape' },
    love: { tr: 'Mart: Evine bahar enerjisi katacak küçük bir düzenleme veya yenilik yap', en: 'March: Refresh one room with spring light, plants, or calm styling' },
    growth: { tr: 'Mart: Panona 10 dakika dönüp ilk çeyrekte nelerin değiştiğini not et', en: 'March: Spend 10 minutes revisiting your board and noting what shifted' },
  },
  4: {
    career: { tr: 'Nisan: Bahar döneminde sana en çok heyecan veren tek bir projeye alan aç', en: 'April: Make room for the single spring project that excites you most' },
    finance: { tr: 'Nisan: Yeni bir gelir fikri veya birikim yöntemi hakkında 10 dk araştırma yap', en: 'April: Spend 10 minutes exploring a fresh income idea or calm savings habit' },
    wellness: { tr: 'Nisan: Açık hava yürüyüşü veya yeni bir spor rutiniyle tempoyu tazele', en: 'April: Refresh your energy with outdoor walks or a new movement habit' },
    travel: { tr: 'Nisan: Yakın bir hafta sonu keşfiyle seyahat enerjini canlı tut', en: 'April: Keep travel momentum alive with a refreshing weekend getaway' },
    love: { tr: 'Nisan: Sosyal çevrende sana iyi gelen insanlarla bir akşam sofrası kur', en: 'April: Gather energizing friends around a simple, intentional dinner' },
    growth: { tr: 'Nisan: Derin odak için haftada bir yarım günü bildirimlerden tamamen arındır', en: 'April: Protect one notification-free half-day each week for deep craft' },
  },
  5: {
    career: { tr: 'Mayıs: Ürettiğin bir çalışmayı paylaş ve alanından geri bildirim topla', en: 'May: Publish a piece of work publicly and gather real-world feedback' },
    finance: { tr: 'Mayıs: Yaz dönemi planlarına küçük bir kenar bütçesi ayırıp rahatla', en: 'May: Set a gentle summer cushion so leisure stays completely stress-free' },
    wellness: { tr: 'Mayıs: Beslenme ve su dengeni yaz ritmine göre hafifletip yenile', en: 'May: Lighten your hydration and nutrition rhythm ahead of summer' },
    travel: { tr: 'Mayıs: Yaz seyahatinin eksik bilet/transfer ve liste detaylarını kapat', en: 'May: Wrap up bookings, transfers, and packing lists for summer' },
    love: { tr: 'Mayıs: Sevdiğin birine hiç sebepsiz sıcak bir not veya küçük sürpriz yap', en: 'May: Share an unexpected warm note or thoughtful gesture with someone dear' },
    growth: { tr: 'Mayıs: İlham verici 1 kitap veya atölyeyi tamamlayıp 3 küçük not çıkar', en: 'May: Finish 1 inspiring book or workshop and jot down 3 gentle takeaways' },
  },
  6: {
    career: { tr: 'Haziran (Yarıyıl): İlk 6 ayın en güçlü başarılarını CV/portföyüne işle', en: 'June (Mid-Year): Add your strongest H1 highlights to your portfolio' },
    finance: { tr: 'Haziran (Yarıyıl): İlk 6 ay birikim ritmine bak ve ikinci yarı için niyetini tazele', en: 'June (Mid-Year): Check in on your first-half rhythm and refresh your H2 intention' },
    wellness: { tr: 'Haziran (Yarıyıl): Bedenini ve zihnini dinlendiren gerçek bir mola ver', en: 'June (Mid-Year): Take an intentional restorative break to recharge' },
    travel: { tr: 'Haziran: Yazın ilk büyük keşfini yaşa ve bolca fotoğraf/anı biriktir', en: 'June: Enjoy your first big summer escape and savor being present' },
    love: { tr: 'Haziran: Yaşam alanında yılın ilk yarısında neyin sana iyi geldiğini kutla', en: 'June: Celebrate the relationships and habits that brought the most peace' },
    growth: { tr: 'Haziran: Yarıyıl pano revizyonu yap — gerçekleşen hayallerine mühür bas!', en: 'June: Do a mid-year board check-in and stamp dreams that came true!' },
  },
  7: {
    career: { tr: 'Temmuz: Sakin tempoda sonbahar projesi veya yeni adımın için zemin hazırla', en: 'July: Quietly prepare the groundwork for an autumn leap or launch' },
    finance: { tr: 'Temmuz: Otomatik transferlerin aksamadan işlediğini 5 dakikada kontrol et', en: 'July: Run a 5-minute check that automated savings are humming smoothly' },
    wellness: { tr: 'Temmuz: Güneş, yüzme veya doğa yürüyüşüyle zihinsel esnekliğini artır', en: 'July: Prioritize sunlight, swimming, or nature time for mental clarity' },
    travel: { tr: 'Temmuz: Yeni bir şehir/sahil deneyiminde rutin dışına çıkıp ilham topla', en: 'July: Step outside routine in a fresh setting to spark new ideas' },
    love: { tr: 'Temmuz: Yaz akşamlarından birini sadece sevdiğin insanlara ve sohbete ayır', en: 'July: Dedicate a slow summer evening purely to meaningful conversation' },
    growth: { tr: 'Temmuz: Merak ettiğin ama hiç denemediğin 1 yaratıcı hobiyi test et', en: 'July: Experiment playfully with 1 creative hobby you’ve been curious about' },
  },
  8: {
    career: { tr: 'Ağustos: Eylül öncesi sana en çok anlam veren 3 hayalini ve sakin haftalık ritmini seç', en: 'August: Choose the 3 dreams that matter most to you ahead of autumn' },
    finance: { tr: 'Ağustos: Yıl sonu finansal niyetine sakince bak ve rahat bir adım seç', en: 'August: Check in calmly on your year-end money dream and pick one easy step' },
    wellness: { tr: 'Ağustos: Sonbahar uyku ve egzersiz düzenine yumuşak geçiş başlat', en: 'August: Ease back into your structured autumn sleep and movement rhythm' },
    travel: { tr: 'Ağustos: Sonbahar kültür/şehir kaçamağı için sakin dönem fırsatlarına bak', en: 'August: Scout off-peak autumn city or nature getaways' },
    love: { tr: 'Ağustos: Evinde sonbahar için sıcak ve üretken bir çalışma/dinlenme köşesi kur', en: 'August: Style a cozy, inspiring corner at home for the autumn season' },
    growth: { tr: 'Ağustos: İlham aldığın bir mentordan veya topluluktan yeni fikirler edin', en: 'August: Connect with an inspiring peer group or mentor for fresh perspective' },
  },
  9: {
    career: { tr: 'Eylül (Yeni Sezon): Taze bir odak dönemi aç — ana hayaline küçük bir ivme kat', en: 'September (Fresh Season): Open a fresh chapter and give your main dream gentle momentum' },
    finance: { tr: 'Eylül: Gelir artışı, fiyat güncellemesi veya birikim çeşitlendirmesi adımını at', en: 'September: Make a deliberate income, pricing, or diversification move' },
    wellness: { tr: 'Eylül: Sonbahar enerjisini destekleyen 4 haftalık sakin bir ritim başlat', en: 'September: Start a gentle 4-week consistency rhythm for autumn vitality' },
    travel: { tr: 'Eylül: Yeni bir kültür veya şehir yürüyüşüyle yaratıcı vizyonunu besle', en: 'September: Feed your creative eye with a weekend cultural escape' },
    love: { tr: 'Eylül: Sınırlarını ve önceliklerini koruyarak sevdiklerine net zaman ayır', en: 'September: Protect healthy boundaries while carving out warm quality time' },
    growth: { tr: 'Eylül: Seçtiğin bir beceride derinleşme ayı — haftalık pratiğine keyifle devam et', en: 'September: Enjoy going deeper on your signature craft with steady weekly practice' },
  },
  10: {
    career: { tr: 'Ekim: Yıl bitmeden tamamlamak istediğin 1 imza projen için sakin bir ritim kur', en: 'October: Pick 1 signature project you’d love to shape before year-end' },
    finance: { tr: 'Ekim: Yıl sonu birikim ve harcama düzenine erkenden bakıp rahatla', en: 'October: Get ahead of year-end financial calm at an unhurried pace' },
    wellness: { tr: 'Ekim: Akşam dijital detoks ritüeliyle sonbahar yorgunluğunu önle', en: 'October: Prevent autumn burnout with a calm evening digital sunset' },
    travel: { tr: 'Ekim: Kış veya yılbaşı dönemi seyahat planı varsa erken rezervasyonunu kapat', en: 'October: Book winter or New Year travel early before prices spike' },
    love: { tr: 'Ekim: Evinde sıcaklık ve huzur veren küçük bir sonbahar ritüeli başlat', en: 'October: Start a cozy autumn ritual that makes home feel restorative' },
    growth: { tr: 'Ekim: Yıl boyunca öğrendiklerinden 1 şeyi başkasına anlat veya paylaş', en: 'October: Teach or share one meaningful lesson from this year' },
  },
  11: {
    career: { tr: 'Kasım: Yılın öne çıkan başarılarını toparla, bir sonraki yılın vizyonunu taslakla', en: 'November: Document this year’s favorite moments and sketch next year’s vision' },
    finance: { tr: 'Kasım: İndirim telaşına kapılmadan yalnızca panonla uyumlu seçimlere yönel', en: 'November: Skip impulse deals and spend in alignment with what you truly want' },
    wellness: { tr: 'Kasım: Kış bağışıklığını ve zihinsel dinginliğini destekleyen rutinlere özen göster', en: 'November: Nourish winter resilience with steady sleep, warmth, and calm' },
    travel: { tr: 'Kasım: Yılın seyahat anılarını albümleştir ve gelecek yılın hayal haritasını çiz', en: 'November: Curate this year’s travel memories and pin next year’s map' },
    love: { tr: 'Kasım: Bu yıl yanında olan 3 kişiye içten bir teşekkür mesajı gönder', en: 'November: Send sincere gratitude notes to 3 people who uplifted your year' },
    growth: { tr: 'Kasım: Kalbinde yer eden 1 hayalini sadeleştirip huzurla bir adım daha yaklaştır', en: 'November: Gently bring 1 meaningful open dream a step closer' },
  },
  12: {
    career: { tr: 'Aralık (Yıl Sonu): Yılın en gurur duyduğun işlerini gözden geçir ve kapanışını yap', en: 'December (Year-End): Review your proudest work and close out the year cleanly' },
    finance: { tr: 'Aralık (Yıl Sonu): Yıl sonu bütçe özetini çıkar, bir sonraki yılın planını netleştir', en: 'December (Year-End): Close your annual financial review and map next year’s vision' },
    wellness: { tr: 'Aralık: Yılı telaşsız, dinlenmiş ve şükran dolu bir zihinle kapat', en: 'December: Close the year unhurried, rested, and grounded in gratitude' },
    travel: { tr: 'Aralık: Yılbaşı dönemini kendine ve sevdiklerine özel bir atmosferle kutla', en: 'December: Celebrate the year-end season with a memorable atmosphere' },
    love: { tr: 'Aralık: Sevdiklerinle yılı kutla ve yeni yıl dileklerini paylaş', en: 'December: Gather with loved ones to toast the year and share hopes ahead' },
    growth: { tr: 'Aralık (Kapanış): Panondaki gerçekleşen tüm hayallere GERÇEKLEŞTİ mührünü bas!', en: 'December (Closing): Stamp ACHIEVED on every dream you brought to life!' },
  },
};

// ============================================================================
// MONTHLY PLAN V2 — CLEAN STAGE LIBRARY (11 PlanKinds, independent natural TR/EN)
// ============================================================================

export const PLAN_KIND_LABELS: Record<PlanKind, { tr: string; en: string }> = {
  purchase: { tr: 'Satın alma', en: 'Purchase' },
  trip: { tr: 'Seyahat', en: 'Trip' },
  habit: { tr: 'Alışkanlık', en: 'Habit' },
  performance: { tr: 'Performans', en: 'Performance' },
  savings: { tr: 'Birikim', en: 'Savings' },
  project: { tr: 'Proje', en: 'Project' },
  skill: { tr: 'Beceri', en: 'Skill' },
  relationship: { tr: 'İlişki', en: 'Relationship' },
  home: { tr: 'Yaşam alanı', en: 'Home' },
  pet: { tr: 'Evcil hayvan', en: 'Pet' },
  general: { tr: 'Genel', en: 'General' },
};

export interface V2StageTemplate {
  code: string;
  shortCode: string;
  templateKey: string;
  offset: number; // <= 0 relative to targetMonth (0 = targetMonth)
  priority: number; // higher = kept first when calendar window narrows
  isFinal?: boolean;
  tr: string;
  en: string;
}

const V2_STAGE_LIBRARY: Record<PlanKind, V2StageTemplate[]> = {
  purchase: [
    {
      code: 'needs',
      shortCode: 'nd',
      templateKey: 'purchase.needs',
      offset: -4,
      priority: 3,
      tr: 'Hayalindeki detayları ve sana en çok heyecan veren özellikleri not al.',
      en: 'Jot down the little details and features that excite you most.',
    },
    {
      code: 'cost',
      shortCode: 'cs',
      templateKey: 'purchase.cost',
      offset: -2,
      priority: 2,
      tr: '10 dakikanı ayırıp hoşuna giden birkaç modele veya ilana göz at.',
      en: 'Take 10 minutes to browse a few models or listings you genuinely like.',
    },
    {
      code: 'compare',
      shortCode: 'cp',
      templateKey: 'purchase.compare',
      offset: -1,
      priority: 4,
      tr: 'En içine sinen 2–3 seçeneği bir köşeye kaydet, yakından incele.',
      en: 'Save your favorite 2–3 options and take a closer look at them.',
    },
    {
      code: 'decide',
      shortCode: 'fn',
      templateKey: 'purchase.decide',
      offset: 0,
      priority: 5,
      isFinal: true,
      tr: 'İçine sinen anı hisset; hazırsan bu hayale bir adım daha yaklaş.',
      en: 'Check in with how it feels and take the next step when it feels right.',
    },
  ],
  trip: [
    {
      code: 'route',
      shortCode: 'rt',
      templateKey: 'trip.route',
      offset: -4,
      priority: 3,
      tr: 'Orada görmek istediğin birkaç sokağı, mekanı veya manzarayı kaydet.',
      en: 'Save a few streets, cafés, or views you’d love to see there.',
    },
    {
      code: 'budget_docs',
      shortCode: 'bd',
      templateKey: 'trip.budget_docs',
      offset: -3,
      priority: 2,
      tr: '10 dakikalık kısa bir keşifle en keyifli mevsimi ve küçük notları incele.',
      en: 'Spend 10 minutes exploring the best season and a few travel notes.',
    },
    {
      code: 'stay_transport',
      shortCode: 'st',
      templateKey: 'trip.stay_transport',
      offset: -2,
      priority: 4,
      tr: 'Ruhuna uyan birkaç konaklama veya rota fikrini favorilerine ekle.',
      en: 'Bookmark a few stays or routes that match the mood you want.',
    },
    {
      code: 'prep',
      shortCode: 'pr',
      templateKey: 'trip.prep',
      offset: -1,
      priority: 2,
      tr: 'Yolculuk için küçük bir çalma listesi veya yanına alacakların listesini hazırla.',
      en: 'Make a small travel playlist or a light list of things to bring along.',
    },
    {
      code: 'travel',
      shortCode: 'fn',
      templateKey: 'trip.travel',
      offset: 0,
      priority: 5,
      isFinal: true,
      tr: 'Yolculuğun tadını çıkar ve sevdiğin bir anı kendine hatıra olarak sakla.',
      en: 'Savor the journey and keep one favorite memory from the trip.',
    },
  ],
  habit: [
    {
      code: 'easy_start',
      shortCode: 'es',
      templateKey: 'habit.easy_start',
      offset: -2,
      priority: 3,
      tr: 'Kendini zorlamadan deneyebileceğin 5 dakikalık en hafif halini seç.',
      en: 'Pick a gentle 5-minute version you’d actually enjoy trying.',
    },
    {
      code: 'schedule',
      shortCode: 'sc',
      templateKey: 'habit.schedule',
      offset: -1,
      priority: 4,
      tr: 'Günün içinde sana en iyi gelen sakin bir zaman aralığı bul.',
      en: 'Notice a calm pocket in your day where this feels natural.',
    },
    {
      code: 'review',
      shortCode: 'fn',
      templateKey: 'habit.review',
      offset: 0,
      priority: 5,
      isFinal: true,
      tr: 'Bu ritmin sana nasıl hissettirdiğine bak, hoşuna giden halini sürdür.',
      en: 'Notice how this rhythm makes you feel and keep what feels good.',
    },
  ],
  performance: [
    {
      code: 'baseline',
      shortCode: 'bl',
      templateKey: 'performance.baseline',
      offset: -3,
      priority: 3,
      tr: 'Bugün nerede olduğunu merakla ve baskı kurmadan bir kenara not et.',
      en: 'Notice where you are today with curiosity and zero pressure.',
    },
    {
      code: 'training',
      shortCode: 'tr',
      templateKey: 'performance.training',
      offset: -2,
      priority: 4,
      tr: 'Haftada birkaç kez seni yormadan açacak kısa denemeler yap.',
      en: 'Try a few light, steady sessions each week at your own pace.',
    },
    {
      code: 'midpoint',
      shortCode: 'mp',
      templateKey: 'performance.midpoint',
      offset: -1,
      priority: 2,
      tr: 'Vücudunun verdiği tepkiyi dinle, hızını keyif aldığın yere göre ayarla.',
      en: 'Listen to how your body feels and adjust your pace to stay enjoying it.',
    },
    {
      code: 'final_check',
      shortCode: 'fn',
      templateKey: 'performance.final_check',
      offset: 0,
      priority: 5,
      isFinal: true,
      tr: 'Geldiğin noktaya bak ve kazandığın gücün tadını çıkar.',
      en: 'Pause to notice how far you’ve come and enjoy your strength.',
    },
  ],
  savings: [
    {
      code: 'target_amount',
      shortCode: 'ta',
      templateKey: 'savings.target_amount',
      offset: -4,
      priority: 3,
      tr: 'Bu birikimin hayatına getireceği rahatlığı ve güven hissini kısaca yaz.',
      en: 'Write a short note on the calm and freedom this cushion brings you.',
    },
    {
      code: 'monthly_share',
      shortCode: 'ms',
      templateKey: 'savings.monthly_share',
      offset: -3,
      priority: 4,
      tr: 'Seni hiç sıkıştırmayacak küçük bir tutarla sembolik de olsa ilk adımı at.',
      en: 'Start with a small, comfortable amount that feels easy and light.',
    },
    {
      code: 'check_progress',
      shortCode: 'cp',
      templateKey: 'savings.check_progress',
      offset: -1,
      priority: 2,
      tr: '10 dakikanı ayırıp birikimine göz at, seni rahatlatan küçük bir düzenleme yap.',
      en: 'Take 10 minutes to check in gently and tweak anything that brings ease.',
    },
    {
      code: 'gap_review',
      shortCode: 'fn',
      templateKey: 'savings.gap_review',
      offset: 0,
      priority: 5,
      isFinal: true,
      tr: 'Bugüne kadar kenara koyduklarını fark et ve kendi hızında devam et.',
      en: 'Appreciate what you’ve set aside so far and continue at your own pace.',
    },
  ],
  project: [
    {
      code: 'define_stage',
      shortCode: 'ds',
      templateKey: 'project.define_stage',
      offset: -5,
      priority: 4,
      tr: 'Bu hayalin sende en çok neyi canlandırdığını birkaç cümleyle yaz.',
      en: 'Write a few lines about what excites you most about bringing this to life.',
    },
    {
      code: 'first_output',
      shortCode: 'fo',
      templateKey: 'project.first_output',
      offset: -4,
      priority: 3,
      tr: '15 dakikanı ayırıp ilk küçük taslağı, fikri veya denemeyi karala.',
      en: 'Spend 15 minutes sketching a tiny first draft, idea, or sample.',
    },
    {
      code: 'test_output',
      shortCode: 'ts',
      templateKey: 'project.test_output',
      offset: -3,
      priority: 2,
      tr: 'İlham aldığın bir örneğe bakıp kendi dokunuşunu nasıl katacağını keşfet.',
      en: 'Look at one example you admire and notice the touch only you can add.',
    },
    {
      code: 'feedback',
      shortCode: 'fb',
      templateKey: 'project.feedback',
      offset: -2,
      priority: 3,
      tr: 'Fikrini güvendiğin bir kişiyle paylaş veya içini ısıtan küçük bir detay ekle.',
      en: 'Share your idea with someone you trust or add one detail you love.',
    },
    {
      code: 'refine',
      shortCode: 'rf',
      templateKey: 'project.refine',
      offset: -1,
      priority: 2,
      tr: 'Seni en çok heyecanlandıran küçük bir parçayı seçip biraz daha şekillendir.',
      en: 'Pick one piece that sparks joy and shape it a little further.',
    },
    {
      code: 'outcome',
      shortCode: 'fn',
      templateKey: 'project.outcome',
      offset: 0,
      priority: 5,
      isFinal: true,
      tr: 'Ortaya koyduklarına bak ve bu yolculukta büyüttüklerini kutla.',
      en: 'Look back at what you’ve shaped so far and celebrate your momentum.',
    },
  ],
  skill: [
    {
      code: 'level',
      shortCode: 'lv',
      templateKey: 'skill.level',
      offset: -3,
      priority: 3,
      tr: 'Bu alanda en çok merak ettiğin küçük bir konuyu veya parçayı seç.',
      en: 'Pick one small topic or piece in this craft that sparks your curiosity.',
    },
    {
      code: 'resource',
      shortCode: 'rs',
      templateKey: 'skill.resource',
      offset: -2,
      priority: 2,
      tr: '10 dakikanı ayırıp hoşuna giden bir video, kitap veya ilham kaynağı bul.',
      en: 'Take 10 minutes to find a video, book, or creator whose style you enjoy.',
    },
    {
      code: 'practice',
      shortCode: 'pt',
      templateKey: 'skill.practice',
      offset: -1,
      priority: 4,
      tr: 'Kendine 15 dakikalık keyifli bir deneme zamanı ayır, sadece eğlenerek pratik yap.',
      en: 'Carve out 15 playful minutes to try it out just for the joy of it.',
    },
    {
      code: 'apply',
      shortCode: 'fn',
      templateKey: 'skill.apply',
      offset: 0,
      priority: 5,
      isFinal: true,
      tr: 'Öğrendiklerinle sadece kendin için küçük ve keyifli bir şey üret.',
      en: 'Make one small, playful thing with what you’ve picked up so far.',
    },
  ],
  relationship: [
    {
      code: 'align',
      shortCode: 'al',
      templateKey: 'relationship.align',
      offset: -2,
      priority: 3,
      tr: 'Birlikte yaşamaktan en çok keyif alacağınız küçük bir anı hayal et.',
      en: 'Picture one simple moment you’d genuinely love to share together.',
    },
    {
      code: 'reserve',
      shortCode: 'rv',
      templateKey: 'relationship.reserve',
      offset: -1,
      priority: 4,
      tr: 'İçinden gelen sıcak bir mesaj at veya keyifli bir buluşma fikri öner.',
      en: 'Send a warm note or suggest an unhurried moment to spend together.',
    },
    {
      code: 'share',
      shortCode: 'fn',
      templateKey: 'relationship.share',
      offset: 0,
      priority: 5,
      isFinal: true,
      tr: 'Birlikte olduğunuz anın tadını çıkar ve o sıcaklığı hisset.',
      en: 'Be fully present in the moment together and soak in the warmth.',
    },
  ],
  home: [
    {
      code: 'pick_space',
      shortCode: 'ps',
      templateKey: 'home.pick_space',
      offset: -3,
      priority: 3,
      tr: 'Bu alanda nasıl bir atmosfer ve his istediğini birkaç ilham görseliyle topla.',
      en: 'Gather a few inspirations for the light, textures, and mood you want.',
    },
    {
      code: 'measure_materials',
      shortCode: 'mm',
      templateKey: 'home.measure_materials',
      offset: -1,
      priority: 4,
      tr: '10 dakikanı ayırıp mekana sıcaklık katacak küçük bir renk, bitki veya obje seç.',
      en: 'Take 10 minutes to pick one small color, plant, or detail that brings warmth.',
    },
    {
      code: 'complete_space',
      shortCode: 'fn',
      templateKey: 'home.complete_space',
      offset: 0,
      priority: 5,
      isFinal: true,
      tr: 'Seçtiğin küçük dokunuşu yerine koy ve yeni köşenin keyfini çıkar.',
      en: 'Place your favorite touch in the space and enjoy how it feels.',
    },
  ],
  pet: [
    {
      code: 'care_costs',
      shortCode: 'cc',
      templateKey: 'pet.care_costs',
      offset: -3,
      priority: 3,
      tr: 'Onunla günlük hayatın nasıl akacağını merakla keşfet, birkaç keyifli hikaye oku.',
      en: 'Spend a few minutes reading about daily life with them and what brings them joy.',
    },
    {
      code: 'adoption_terms',
      shortCode: 'at',
      templateKey: 'pet.adoption_terms',
      offset: -2,
      priority: 2,
      tr: 'Yakınındaki barınaklara veya güvenilir sahiplendirme sayfalarına göz at.',
      en: 'Browse local shelters or trusted adoption communities when you have a quiet moment.',
    },
    {
      code: 'home_prep',
      shortCode: 'hp',
      templateKey: 'pet.home_prep',
      offset: -1,
      priority: 4,
      tr: 'Evinde onun için sıcak ve rahat olacak küçük bir köşe hayal et.',
      en: 'Picture a cozy little corner at home that could become their favorite spot.',
    },
    {
      code: 'readiness',
      shortCode: 'fn',
      templateKey: 'pet.readiness',
      offset: 0,
      priority: 5,
      isFinal: true,
      tr: 'İç sesini dinle; hazır hissettiğinde onunla tanışmak için ilk adımı at.',
      en: 'Check in with your heart and take the first step to meet them when it feels right.',
    },
  ],
  general: [
    {
      code: 'first_step',
      shortCode: 'fs',
      templateKey: 'general.first_step',
      offset: -1,
      priority: 4,
      tr: 'Bu hayale kendini biraz daha yakın hissettirecek 10 dakikalık küçük bir şey yap.',
      en: 'Spend 10 quiet minutes doing one small thing that brings you closer to this feeling.',
    },
    {
      code: 'review_step',
      shortCode: 'fn',
      templateKey: 'general.review_step',
      offset: 0,
      priority: 5,
      isFinal: true,
      tr: 'Bu hayalin bugünkü sende uyandırdığı hisse kulak ver, küçük bir not bırak.',
      en: 'Check in with how this dream feels today and leave yourself a gentle note.',
    },
  ],
};

// Natural plural ("biz") variants for collaborative project & relationship goals
const V2_PLURAL_VARIANTS: Partial<Record<PlanKind, V2StageTemplate[]>> = {
  project: [
    {
      code: 'define_stage',
      shortCode: 'ds',
      templateKey: 'project.plural.define_stage',
      offset: -5,
      priority: 4,
      tr: 'Birlikte bu hayalin size en çok neyi hissettireceğini konuşun.',
      en: 'Talk together about what excites you both most about this dream.',
    },
    {
      code: 'first_output',
      shortCode: 'fo',
      templateKey: 'project.plural.first_output',
      offset: -4,
      priority: 3,
      tr: '15 dakikanızı ayırıp ilk küçük fikri veya taslağı birlikte karalayın.',
      en: 'Spend 15 minutes together sketching a tiny first idea or draft.',
    },
    {
      code: 'test_output',
      shortCode: 'ts',
      templateKey: 'project.plural.test_output',
      offset: -3,
      priority: 2,
      tr: 'Beğendiğiniz bir örneğe birlikte göz atıp kendi tarzınızı konuşun.',
      en: 'Browse one example you both love and chat about your own twist.',
    },
    {
      code: 'feedback',
      shortCode: 'fb',
      templateKey: 'project.plural.feedback',
      offset: -2,
      priority: 3,
      tr: 'İçinize sinen küçük bir detayı seçip birlikte deneyin.',
      en: 'Pick one small detail you both enjoy and try it out together.',
    },
    {
      code: 'refine',
      shortCode: 'rf',
      templateKey: 'project.plural.refine',
      offset: -1,
      priority: 2,
      tr: 'En keyif aldığınız parçayı seçip biraz daha şekillendirin.',
      en: 'Choose the part you’re enjoying most and shape it a little further.',
    },
    {
      code: 'outcome',
      shortCode: 'fn',
      templateKey: 'project.plural.outcome',
      offset: 0,
      priority: 5,
      isFinal: true,
      tr: 'Birlikte geldiğiniz noktaya bakın ve bu anı keyifle kutlayın.',
      en: 'Look back together at how far you’ve come and celebrate the moment.',
    },
  ],
  relationship: [
    {
      code: 'align',
      shortCode: 'al',
      templateKey: 'relationship.plural.align',
      offset: -2,
      priority: 3,
      tr: 'Birlikte yaşamaktan en çok keyif alacağınız küçük bir anı konuşun.',
      en: 'Talk together about a simple moment you’d both love to share.',
    },
    {
      code: 'reserve',
      shortCode: 'rv',
      templateKey: 'relationship.plural.reserve',
      offset: -1,
      priority: 4,
      tr: 'İkinizin de keyif alacağı sakin bir zaman veya mekan fikri seçin.',
      en: 'Pick a relaxed time or cozy setting you’ll both enjoy.',
    },
    {
      code: 'share',
      shortCode: 'fn',
      templateKey: 'relationship.plural.share',
      offset: 0,
      priority: 5,
      isFinal: true,
      tr: 'O günü birlikte geçirip bu anın tadını doyasıya çıkarın.',
      en: 'Spend that time together and savor the moment.',
    },
  ],
};

const TEMPLATE_TEXT_LOOKUP: Map<string, { tr: string; en: string }> = (() => {
  const map = new Map<string, { tr: string; en: string }>();
  for (const list of Object.values(V2_STAGE_LIBRARY)) {
    for (const s of list) map.set(s.templateKey, { tr: s.tr, en: s.en });
  }
  for (const list of Object.values(V2_PLURAL_VARIANTS)) {
    if (!list) continue;
    for (const s of list) map.set(s.templateKey, { tr: s.tr, en: s.en });
  }
  return map;
})();

export function localizeTemplateStepTitle(templateKey: string | undefined, lang: Language): string | null {
  if (!templateKey) return null;
  const entry = TEMPLATE_TEXT_LOOKUP.get(templateKey);
  if (!entry) return null;
  return lang === 'tr' ? entry.tr : entry.en;
}

/** Deterministic 32-bit FNV-1a hex hash for collision-safe compact IDs when item.id is very long */
function shortHash(raw: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36).padStart(7, '0').slice(0, 7);
}

function compactItemToken(itemId: string, maxLen: number): string {
  const clean = itemId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'item';
  if (clean.length <= maxLen) return clean;
  const keepHead = Math.max(8, maxLen - 8);
  return `${clean.slice(0, keepHead)}_${shortHash(itemId)}`;
}

export function buildStableStageKey(boardId: string, itemId: string, stageCode: string): string {
  const bTok = compactItemToken(boardId || 'board', 24);
  const iTok = compactItemToken(itemId, 52);
  return `v2:${bTok}:${iTok}:${stageCode}`.slice(0, 120);
}

/**
 * Semantic, role-independent V2 step ID: bound to `(itemId, shortCode)` rather than volatile
 * calendar role (`prep`/`target`), so shifting a goal's month (e.g. Feb -> Jul -> Feb) NEVER
 * assigns the same ID to two different semantic stages. Always <= 80 chars and collision-safe.
 */
export function buildStableStepId(
  itemId: string,
  shortCode: string,
  _role?: 'target' | 'prep' | 'stage'
): string {
  const cleanCode = shortCode.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 10) || 'st';
  return `board-stg-${compactItemToken(itemId, 58)}-${cleanCode}`.slice(0, 80);
}

/**
 * Re-scopes all V2 `stageKey` and `dismissedStageKeys` tokens when a board receives a new ID
 * (JSON backup import or board duplication) so deleted stages stay suppressed after reload/reconcile.
 */
export function rescopeBoardV2Keys<T extends Pick<BoardState, 'monthlySteps' | 'dismissedStageKeys'>>(
  board: T,
  oldBoardId: string,
  newBoardId: string
): T {
  const oldTok = compactItemToken(oldBoardId || 'board', 24);
  const newTok = compactItemToken(newBoardId || 'board', 24);
  if (!oldTok || oldTok === newTok) return board;
  const oldPrefix = `v2:${oldTok}:`;
  const newPrefix = `v2:${newTok}:`;
  const rewrite = (key: string): string =>
    key.startsWith(oldPrefix) ? `${newPrefix}${key.slice(oldPrefix.length)}`.slice(0, 120) : key;

  return {
    ...board,
    monthlySteps: board.monthlySteps.map((s) =>
      s.stageKey ? { ...s, stageKey: rewrite(s.stageKey) } : s
    ),
    ...(board.dismissedStageKeys
      ? {
          dismissedStageKeys: Array.from(new Set(board.dismissedStageKeys.map(rewrite))),
        }
      : {}),
  };
}

export interface ResolvedBoardItemGoal {
  goalTitle: string;
  goalCategory: GoalCategory;
  targetMonth: number;
  planKind?: PlanKind;
  goalState?: BoardItem['goalState'];
}

export interface ResolveGoalOptions {
  plannerVersion?: 1 | 2;
}

/**
 * Single source of truth for turning a board item into an active plan goal.
 * - Items explicitly marked `inspiration` or `dream` NEVER become active plan goals.
 * - On V2 boards (`plannerVersion === 2`), an item MUST be explicitly `goalState === 'active'`
 *   with a non-empty `goalTitle` and valid `targetMonth` (1..12).
 * - On Legacy boards (`plannerVersion !== 2`), existing behavior is preserved so legacy
 *   boards keep working without auto-mutation.
 */
export function resolveBoardItemGoal(
  item: BoardItem,
  options?: ResolveGoalOptions
): ResolvedBoardItemGoal | null {
  if (item.goalState === 'inspiration' || item.goalState === 'dream') {
    return null;
  }
  const rawTitle = (item.goalTitle || '').trim();
  if (!rawTitle) return null;

  if (options?.plannerVersion === 2) {
    if (item.goalState !== 'active') return null;
    if (
      typeof item.targetMonth !== 'number' ||
      !Number.isFinite(item.targetMonth) ||
      item.targetMonth < 1 ||
      item.targetMonth > 12
    ) {
      return null;
    }
    const goalCategory: GoalCategory =
      item.goalCategory || classifyGoalCategory(rawTitle) || 'growth';
    return {
      goalTitle: rawTitle,
      goalCategory,
      targetMonth: Math.max(1, Math.min(12, Math.round(item.targetMonth))),
      ...(item.planKind ? { planKind: item.planKind } : {}),
      goalState: 'active',
    };
  }

  // Legacy path (unchanged for pre-V2 boards & legacy tests)
  const goalCategory: GoalCategory =
    item.goalCategory || classifyGoalCategory(rawTitle) || 'growth';
  const targetMonth =
    typeof item.targetMonth === 'number' && Number.isFinite(item.targetMonth)
      ? Math.max(1, Math.min(12, Math.round(item.targetMonth)))
      : inferTargetMonth(rawTitle, goalCategory);
  return {
    goalTitle: rawTitle,
    goalCategory,
    targetMonth,
    ...(item.planKind ? { planKind: item.planKind } : {}),
    ...(item.goalState ? { goalState: item.goalState } : {}),
  };
}

/**
 * Heals legacy board items that have a goalTitle without category/month.
 * On V2 boards (`plannerVersion === 2`), NEVER converts inspiration/dream items into active goals
 * and NEVER fabricates a user-chosen targetMonth!
 */
export function normalizeBoardGoalItems(
  items: BoardItem[],
  options?: ResolveGoalOptions
): {
  items: BoardItem[];
  healedCount: number;
  goalCount: number;
} {
  let healedCount = 0;
  let goalCount = 0;
  const nextItems = items.map((item) => {
    const resolved = resolveBoardItemGoal(item, options);
    if (!resolved) {
      if (typeof item.goalTitle === 'string' && !item.goalTitle.trim()) {
        return { ...item, goalTitle: undefined };
      }
      return item;
    }
    goalCount += 1;
    if (
      item.goalTitle !== resolved.goalTitle ||
      item.goalCategory !== resolved.goalCategory ||
      item.targetMonth !== resolved.targetMonth
    ) {
      healedCount += 1;
      return {
        ...item,
        goalTitle: resolved.goalTitle,
        goalCategory: resolved.goalCategory,
        targetMonth: resolved.targetMonth,
      };
    }
    return item;
  });
  return { items: nextItems, healedCount, goalCount };
}

// ============================================================================
// PURE V2 PIPELINE: resolveIntent -> buildStages -> scheduleStages -> reconcileSteps -> buildMonthView
// ============================================================================

export function resolveIntent(item: BoardItem): {
  classification: GoalIntentClassification;
  planKind: PlanKind;
  tone: 'singular' | 'plural';
  category: GoalCategory;
} {
  const classification = classifyGoalIntent({
    title: item.goalTitle || '',
    why: item.goalWhy,
    manualCategory: item.goalCategory,
    categorySource: item.categorySource ?? (item.goalCategory ? 'manual' : undefined),
    manualPlanKind: item.planKind,
    kindSource: item.kindSource ?? (item.planKind ? 'manual' : undefined),
  });
  const planKind =
    item.planKind && item.kindSource === 'manual' ? item.planKind : classification.planKind;
  const tone: 'singular' | 'plural' =
    item.planTone ?? (classification.isPluralWe ? 'plural' : 'singular');
  const category = item.goalCategory || classification.suggestedCategory;
  return { classification, planKind, tone, category };
}

export function buildStages(
  planKind: PlanKind,
  tone: 'singular' | 'plural' = 'singular'
): V2StageTemplate[] {
  if (tone === 'plural' && V2_PLURAL_VARIANTS[planKind]) {
    return V2_PLURAL_VARIANTS[planKind]!;
  }
  return V2_STAGE_LIBRARY[planKind] || V2_STAGE_LIBRARY.general;
}

export interface ScheduleWindowResult {
  startMonth: number;
  targetMonth: number;
  isPastTarget: boolean;
  isPastYear: boolean;
}

/**
 * Computes valid scheduling bounds strictly from `boardYear` (`board.year`), `targetMonth`,
 * anchored `planStartMonth`, and local `today` (injectable for deterministic testing).
 */
export function computeScheduleWindow(params: {
  boardYear: number;
  targetMonth: number;
  planStartMonth?: number;
  today?: Date;
}): ScheduleWindowResult {
  const safeTarget = Math.max(1, Math.min(12, Math.round(params.targetMonth)));
  const now = params.today ?? new Date();
  const todayYear = now.getFullYear();
  const todayMonth = now.getMonth() + 1;

  if (params.boardYear > todayYear) {
    // Future-year board: earliest month is January (1); NEVER spill into prior Dec or push Jan -> Feb
    const anchored =
      typeof params.planStartMonth === 'number' && Number.isFinite(params.planStartMonth)
        ? Math.max(1, Math.min(safeTarget, Math.round(params.planStartMonth)))
        : 1;
    return {
      startMonth: anchored,
      targetMonth: safeTarget,
      isPastTarget: false,
      isPastYear: false,
    };
  }

  if (params.boardYear < todayYear) {
    const anchored =
      typeof params.planStartMonth === 'number' && Number.isFinite(params.planStartMonth)
        ? Math.max(1, Math.min(safeTarget, Math.round(params.planStartMonth)))
        : safeTarget;
    return {
      startMonth: anchored,
      targetMonth: safeTarget,
      isPastTarget: true,
      isPastYear: true,
    };
  }

  // Same year as today: if already anchored on activation, keep planStartMonth so month rollover doesn't rewrite past tasks
  if (typeof params.planStartMonth === 'number' && Number.isFinite(params.planStartMonth)) {
    const clampedStart = Math.max(1, Math.min(safeTarget, Math.round(params.planStartMonth)));
    return {
      startMonth: clampedStart,
      targetMonth: safeTarget,
      isPastTarget: safeTarget < todayMonth,
      isPastYear: false,
    };
  }

  // Newly activated goal in current year
  if (safeTarget < todayMonth) {
    return {
      startMonth: safeTarget,
      targetMonth: safeTarget,
      isPastTarget: true,
      isPastYear: false,
    };
  }

  return {
    startMonth: Math.max(1, Math.min(safeTarget, todayMonth)),
    targetMonth: safeTarget,
    isPastTarget: false,
    isPastYear: false,
  };
}

export interface ScheduledStage {
  stage: V2StageTemplate;
  month: number;
  role: 'target' | 'prep' | 'stage';
}

/**
 * Schedules stages backwards from `targetMonth` within `[startMonth .. targetMonth]`.
 * - Never emits month < 1 or month > 12.
 * - Max 1 auto stage per goal per month (never stacks 5 tasks for one goal into one month).
 * - Smoothly compresses to the highest-priority stages when calendar span narrows;
 *   when only 1 month remains, emits a single actionable stage.
 */
export function scheduleStages(
  stages: V2StageTemplate[],
  window: { startMonth: number; targetMonth: number }
): ScheduledStage[] {
  if (stages.length === 0) return [];
  const startMonth = Math.max(1, Math.min(12, Math.round(window.startMonth)));
  const targetMonth = Math.max(startMonth, Math.min(12, Math.round(window.targetMonth)));
  const availableSpan = targetMonth - startMonth + 1;

  // Single month remaining -> 1 actionable step (final stage)
  if (availableSpan <= 1) {
    const finalStage = stages.find((s) => s.isFinal) || stages[stages.length - 1];
    return [{ stage: finalStage, month: targetMonth, role: 'target' }];
  }

  // Try natural offset placement first when all natural offsets land inside [startMonth..targetMonth]
  const naturalFit = stages.every((s) => targetMonth + s.offset >= startMonth);
  let selectedStages: V2StageTemplate[];

  if (naturalFit) {
    selectedStages = [...stages];
  } else {
    // Narrow window: pick at most `availableSpan` highest-priority stages, preserving chronological order
    const cap = Math.min(stages.length, availableSpan);
    const indexed = stages.map((s, idx) => ({ s, idx }));
    const chosenIndices = new Set(
      [...indexed]
        .sort((a, b) => {
          if (b.s.priority !== a.s.priority) return b.s.priority - a.s.priority;
          return a.idx - b.idx;
        })
        .slice(0, cap)
        .map((x) => x.idx)
    );
    selectedStages = indexed.filter((x) => chosenIndices.has(x.idx)).map((x) => x.s);
  }

  // Assign distinct months within [startMonth..targetMonth] working backwards from targetMonth
  const assignedMonths = new Array<number>(selectedStages.length);
  for (let i = selectedStages.length - 1; i >= 0; i--) {
    const st = selectedStages[i];
    const desired = Math.max(startMonth, Math.min(targetMonth, targetMonth + st.offset));
    if (i === selectedStages.length - 1) {
      assignedMonths[i] = targetMonth;
    } else {
      const maxAllowed = assignedMonths[i + 1] - 1;
      const minNeeded = startMonth + i;
      assignedMonths[i] = Math.max(minNeeded, Math.min(desired, maxAllowed));
    }
  }

  // Ensure strictly valid [1..12] and unique months per goal
  const result: ScheduledStage[] = [];
  const usedMonths = new Set<number>();
  for (let i = 0; i < selectedStages.length; i++) {
    const m = Math.max(1, Math.min(12, assignedMonths[i]));
    if (usedMonths.has(m)) continue;
    usedMonths.add(m);
    const st = selectedStages[i];
    const isLast = i === selectedStages.length - 1;
    const isPreLast = i === selectedStages.length - 2 && assignedMonths[i] === targetMonth - 1;
    result.push({
      stage: st,
      month: m,
      role: isLast ? 'target' : isPreLast ? 'prep' : 'stage',
    });
  }
  return result;
}

export interface ReconcileV2Options {
  boardId?: string;
  boardYear: number;
  items: BoardItem[];
  lang: Language;
  existingSteps: MonthlyActionStep[];
  dismissedStageKeys?: string[];
  today?: Date;
}

function isStepEditedField(step: MonthlyActionStep, field: StepEditedField): boolean {
  if (step.editedFields?.includes(field)) return true;
  if (step.source === 'custom' && field === 'title') return true;
  return false;
}

function hasAnyUserEdit(step: MonthlyActionStep): boolean {
  return Boolean(
    step.source === 'custom' || (step.editedFields && step.editedFields.length > 0)
  );
}

function extractTemplateKind(templateKey: string | undefined): string | null {
  if (!templateKey || !templateKey.startsWith('v2:')) return null;
  const parts = templateKey.split(':');
  return parts.length >= 3 ? parts[1] : null;
}

function isGenuineLegacyStep(step: MonthlyActionStep): boolean {
  return !step.stageKey && !step.templateKey && step.source !== 'custom';
}

function allocateUniqueOutputId(preferredId: string, usedIds: Set<string>): string {
  const base = preferredId.slice(0, 80);
  if (!usedIds.has(base)) {
    usedIds.add(base);
    return base;
  }
  for (let n = 2; n < 999; n++) {
    const suffix = `-${n}`;
    const candidate = `${base.slice(0, 80 - suffix.length)}${suffix}`;
    if (!usedIds.has(candidate)) {
      usedIds.add(candidate);
      return candidate;
    }
  }
  const fallback = `${base.slice(0, 71)}-${shortHash(`${base}:${usedIds.size}`)}`;
  usedIds.add(fallback);
  return fallback;
}

/**
 * Pure, idempotent V2 step reconciler:
 * - Generates steps ONLY for explicitly active V2 goals (`goalState === 'active'`).
 * - Zero unsolicited filler `rhythm` steps (empty months remain clean).
 * - Matches existing steps at most ONCE per reconciliation by immutable semantic `stageKey` / `stepId`.
 * - Restricts legacy `board-target-<id>` / `board-prep-<id>` fallback strictly to genuine uncompleted legacy records.
 * - Never mutates a completed step from a different semantic `planKind` into a new stage.
 * - Enforces a strict unique-ID invariant across all emitted and preserved steps.
 */
export function reconcileSteps(options: ReconcileV2Options): MonthlyActionStep[] {
  const {
    boardId = 'board',
    boardYear,
    items,
    lang,
    existingSteps,
    dismissedStageKeys = [],
    today,
  } = options;

  const dismissedSet = new Set(dismissedStageKeys);
  const itemsById = new Map<string, BoardItem>();
  for (const it of items) itemsById.set(it.id, it);

  const existingByStageKey = new Map<string, MonthlyActionStep>();
  const existingById = new Map<string, MonthlyActionStep>();
  for (const st of existingSteps) {
    if (!existingById.has(st.id)) existingById.set(st.id, st);
    if (st.stageKey && !existingByStageKey.has(st.stageKey)) {
      existingByStageKey.set(st.stageKey, st);
    }
  }

  const matchedExistingIds = new Set<string>();
  const usedOutputIds = new Set<string>();
  const nextAutoSteps: MonthlyActionStep[] = [];

  const canMatchCandidate = (
    candidate: MonthlyActionStep | undefined,
    expectedStageKey: string,
    expectedPlanKind: PlanKind
  ): candidate is MonthlyActionStep => {
    if (!candidate) return false;
    if (matchedExistingIds.has(candidate.id)) return false;
    // Never overwrite a completed step that belonged to a different semantic planKind
    const prevKind = extractTemplateKind(candidate.templateKey);
    if (candidate.completed && prevKind && prevKind !== expectedPlanKind) {
      return false;
    }
    if (candidate.stageKey && candidate.stageKey !== expectedStageKey) {
      return false;
    }
    return true;
  };

  for (const item of items) {
    const resolved = resolveBoardItemGoal(item, { plannerVersion: 2 });
    if (!resolved) continue;

    const intent = resolveIntent(item);
    const stages = buildStages(intent.planKind, intent.tone);
    const win = computeScheduleWindow({
      boardYear,
      targetMonth: resolved.targetMonth,
      planStartMonth: item.planStartMonth,
      today,
    });
    const scheduled = scheduleStages(stages, win);

    for (const entry of scheduled) {
      const stageKey = buildStableStageKey(boardId, item.id, entry.stage.code);
      const semanticStepId = buildStableStepId(item.id, entry.stage.shortCode, entry.role);

      if (dismissedSet.has(stageKey) || dismissedSet.has(semanticStepId)) {
        continue;
      }

      // 1) Primary match: exact immutable semantic stageKey
      let prev: MonthlyActionStep | undefined;
      const byStage = existingByStageKey.get(stageKey);
      if (canMatchCandidate(byStage, stageKey, intent.planKind)) {
        prev = byStage;
      }

      // 2) Secondary match: exact semantic stepId (for compatible existing V2 records)
      if (!prev) {
        const bySemanticId = existingById.get(semanticStepId);
        if (canMatchCandidate(bySemanticId, stageKey, intent.planKind)) {
          prev = bySemanticId;
        }
      }

      // 3) Strictly guarded legacy fallback: ONLY genuine pre-V2 uncompleted legacy records
      if (!prev) {
        const legacyCandidate =
          entry.role === 'target'
            ? existingById.get(`board-target-${item.id}`)
            : entry.role === 'prep'
            ? existingById.get(`board-prep-${item.id}`)
            : undefined;
        if (
          legacyCandidate &&
          !matchedExistingIds.has(legacyCandidate.id) &&
          isGenuineLegacyStep(legacyCandidate) &&
          !legacyCandidate.completed &&
          !hasAnyUserEdit(legacyCandidate)
        ) {
          prev = legacyCandidate;
        }
      }

      const defaultTitle = lang === 'tr' ? entry.stage.tr : entry.stage.en;
      const defaultSource: MonthlyActionStep['source'] =
        entry.role === 'target'
          ? 'board-target'
          : entry.role === 'prep'
          ? 'board-prep'
          : 'board-stage';

      if (prev) {
        matchedExistingIds.add(prev.id);
        const keepTitle = isStepEditedField(prev, 'title');
        const keepMonth = isStepEditedField(prev, 'month') || prev.completed;
        const keepCat = isStepEditedField(prev, 'category');

        const localizedPrevTitle =
          !keepTitle && prev.templateKey
            ? localizeTemplateStepTitle(prev.templateKey, lang)
            : null;

        const nextTitle = keepTitle ? prev.title : defaultTitle || localizedPrevTitle || prev.title;
        const nextMonth = keepMonth ? prev.month : entry.month;
        const nextCategory = keepCat ? prev.category : intent.category;

        // Upgrade legacy volatile role-based IDs (board-prep-* / board-target-*) on matched V2
        // records to the collision-free semantic ID while keeping all user data & history intact.
        const isVolatileLegacyId =
          prev.id.startsWith('board-prep-') || prev.id.startsWith('board-target-');
        const preferredId = isVolatileLegacyId ? semanticStepId : prev.id;
        const outputId = allocateUniqueOutputId(preferredId, usedOutputIds);

        nextAutoSteps.push({
          ...prev,
          id: outputId,
          month: nextMonth,
          category: nextCategory,
          title: nextTitle,
          linkedItemId: item.id,
          source: prev.source === 'custom' ? 'custom' : defaultSource,
          stageKey,
          templateKey: keepTitle ? prev.templateKey : entry.stage.templateKey,
        });
      } else {
        const autoSealed = Boolean(entry.role === 'target' && item.achieved);
        const outputId = allocateUniqueOutputId(semanticStepId, usedOutputIds);
        nextAutoSteps.push({
          id: outputId,
          month: entry.month,
          category: intent.category,
          title: defaultTitle,
          completed: autoSealed,
          linkedItemId: item.id,
          source: defaultSource,
          stageKey,
          templateKey: entry.stage.templateKey,
          autoCompletedBySeal: autoSealed ? true : undefined,
        });
      }
    }
  }

  // Preserve unmatched custom, edited, or completed steps (never silently drop user data!)
  const preservedSteps: MonthlyActionStep[] = [];
  for (const prev of existingSteps) {
    if (matchedExistingIds.has(prev.id)) continue;

    const isCustomOrEdited = hasAnyUserEdit(prev);
    const isCompleted = prev.completed;

    if (!isCustomOrEdited && !isCompleted) {
      continue;
    }

    const outputId = allocateUniqueOutputId(prev.id, usedOutputIds);
    const linkedItem = prev.linkedItemId ? itemsById.get(prev.linkedItemId) : undefined;
    if (prev.linkedItemId && !linkedItem) {
      preservedSteps.push({
        ...prev,
        id: outputId,
        linkedItemId: undefined,
        detachedGoalTitle: prev.detachedGoalTitle,
      });
    } else {
      preservedSteps.push(outputId === prev.id ? prev : { ...prev, id: outputId });
    }
  }

  return [...nextAutoSteps, ...preservedSteps].sort((a, b) => {
    if (a.month !== b.month) return a.month - b.month;
    if (typeof a.order === 'number' && typeof b.order === 'number' && a.order !== b.order) {
      return a.order - b.order;
    }
    if (typeof a.order === 'number' && typeof b.order !== 'number') return -1;
    if (typeof a.order !== 'number' && typeof b.order === 'number') return 1;
    const rank: Record<string, number> = {
      'board-stage': 0,
      'board-prep': 1,
      'board-target': 2,
      'board-review': 3,
      custom: 4,
      rhythm: 5,
    };
    const ra = rank[a.source || 'custom'] ?? 4;
    const rb = rank[b.source || 'custom'] ?? 4;
    if (ra !== rb) return ra - rb;
    return a.id.localeCompare(b.id);
  });
}

export interface MonthViewGroup {
  groupKey: string;
  linkedItem?: BoardItem;
  goalTitle?: string;
  steps: MonthlyActionStep[];
}

export interface MonthViewModel {
  month: number;
  steps: MonthlyActionStep[];
  groups: MonthViewGroup[];
  completedCount: number;
  totalCount: number;
  pct: number;
}

export function buildMonthView(board: Pick<BoardState, 'items' | 'monthlySteps'>): MonthViewModel[] {
  const itemMap = new Map<string, BoardItem>();
  for (const it of board.items) itemMap.set(it.id, it);

  const result: MonthViewModel[] = [];
  for (let month = 1; month <= 12; month++) {
    const monthSteps = board.monthlySteps.filter((s) => s.month === month);
    const completedCount = monthSteps.filter((s) => s.completed).length;
    const totalCount = monthSteps.length;
    const pct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    // Group steps belonging to the same linked photo cleanly inside the month
    const groups: MonthViewGroup[] = [];
    const groupByKey = new Map<string, MonthViewGroup>();

    for (const step of monthSteps) {
      const linkedItem = step.linkedItemId ? itemMap.get(step.linkedItemId) : undefined;
      const goalTitle = linkedItem?.goalTitle?.trim() || step.detachedGoalTitle?.trim();
      const groupKey = linkedItem ? `item:${linkedItem.id}` : `step:${step.id}`;
      const existingGroup = linkedItem ? groupByKey.get(groupKey) : undefined;
      if (existingGroup) {
        existingGroup.steps.push(step);
      } else {
        const g: MonthViewGroup = {
          groupKey,
          linkedItem,
          goalTitle,
          steps: [step],
        };
        if (linkedItem) groupByKey.set(groupKey, g);
        groups.push(g);
      }
    }

    result.push({
      month,
      steps: monthSteps,
      groups,
      completedCount,
      totalCount,
      pct,
    });
  }
  return result;
}

export interface OptionalMonthSuggestion {
  id: string;
  category: GoalCategory;
  title: string;
}

/**
 * Returns optional, user-requested inspiration steps for an empty month.
 * NEVER added automatically and NEVER included in progress counts unless accepted by the user.
 */
export function getOptionalMonthSuggestions(
  month: number,
  lang: Language,
  preferredCategories: GoalCategory[] = []
): OptionalMonthSuggestion[] {
  const safeMonth = Math.max(1, Math.min(12, Math.round(month)));
  const monthPool = SEASONAL_RHYTHM[safeMonth] || SEASONAL_RHYTHM[1];
  const orderedCats: GoalCategory[] = Array.from(
    new Set<GoalCategory>([
      ...preferredCategories,
      'growth',
      'wellness',
      'career',
      'finance',
      'travel',
      'love',
    ])
  ).slice(0, 2);

  return orderedCats.map((cat) => {
    const raw = monthPool[cat][lang];
    // Strip redundant leading "Ocak: " / "January: " month prefix cleanly
    const clean = raw.replace(/^[^:]{2,26}:\s*/, '').trim();
    return {
      id: `opt-${safeMonth}-${cat}`,
      category: cat,
      title: clean,
    };
  });
}

// ============================================================================
// LEGACY -> V2 SAFE MIGRATION (Preview Diff, Verified Backup Apply, Lossless Revert)
// ============================================================================

export interface LegacyMigrationDiffItem {
  id: string;
  month: number;
  title: string;
  action: 'keep-manual' | 'keep-completed' | 'keep-ambiguous' | 'refresh-auto' | 'remove-rhythm';
}

export interface LegacyMigrationPreview {
  beforeStepCount: number;
  afterStepCount: number;
  activeGoalCount: number;
  keptManualCount: number;
  keptCompletedCount: number;
  keptAmbiguousCount: number;
  refreshedAutoCount: number;
  removedRhythmCount: number;
  recordDiffs: LegacyMigrationDiffItem[];
}

function classifyLegacyStepAction(step: MonthlyActionStep): LegacyMigrationDiffItem['action'] {
  if (step.source === 'custom' || (step.editedFields && step.editedFields.length > 0)) {
    return 'keep-manual';
  }
  if (!step.source) {
    // Unknown/missing source -> preserve conservatively!
    return 'keep-ambiguous';
  }
  if (step.completed) {
    return 'keep-completed';
  }
  if (step.source === 'rhythm') {
    return 'remove-rhythm';
  }
  return 'refresh-auto';
}

export function previewLegacyToV2Migration(
  board: BoardState,
  lang: Language,
  today?: Date
): LegacyMigrationPreview {
  const recordDiffs: LegacyMigrationDiffItem[] = board.monthlySteps.map((s) => ({
    id: s.id,
    month: s.month,
    title: s.title,
    action: classifyLegacyStepAction(s),
  }));

  const migrated = applyLegacyToV2Migration(board, lang, today);

  return {
    beforeStepCount: board.monthlySteps.length,
    afterStepCount: migrated.monthlySteps.length,
    activeGoalCount: migrated.items.filter((it) => it.goalState === 'active').length,
    keptManualCount: recordDiffs.filter((d) => d.action === 'keep-manual').length,
    keptCompletedCount: recordDiffs.filter((d) => d.action === 'keep-completed').length,
    keptAmbiguousCount: recordDiffs.filter((d) => d.action === 'keep-ambiguous').length,
    refreshedAutoCount: recordDiffs.filter((d) => d.action === 'refresh-auto').length,
    removedRhythmCount: recordDiffs.filter((d) => d.action === 'remove-rhythm').length,
    recordDiffs,
  };
}

/**
 * Pure Legacy -> V2 board transformation.
 * Caller MUST verify `saveLegacyPlanBackup(board).ok === true` BEFORE committing the result!
 */
export function applyLegacyToV2Migration(
  board: BoardState,
  lang: Language,
  today?: Date
): BoardState {
  const now = today ?? new Date();
  const anchorMonth = board.year > now.getFullYear() ? 1 : now.getMonth() + 1;

  // Preserve every existing legacy goal title/month/category as explicitly active
  const nextItems: BoardItem[] = board.items.map((it) => {
    const rawTitle = (it.goalTitle || '').trim();
    if (!rawTitle) {
      return it.goalState ? it : { ...it, goalState: 'inspiration' };
    }
    const resolved = resolveBoardItemGoal(it); // legacy resolution preserves existing goals
    if (!resolved) return it;
    const intent = classifyGoalIntent({
      title: resolved.goalTitle,
      why: it.goalWhy,
      manualCategory: resolved.goalCategory,
      categorySource: 'manual',
    });
    return {
      ...it,
      goalTitle: resolved.goalTitle,
      goalCategory: resolved.goalCategory,
      targetMonth: resolved.targetMonth,
      goalState: 'active',
      planKind: it.planKind || intent.planKind,
      kindSource: it.kindSource || 'suggested',
      categorySource: it.categorySource || 'manual',
      monthSource: it.monthSource || 'manual',
      planStartMonth: it.planStartMonth ?? Math.min(anchorMonth, resolved.targetMonth),
      planTone: it.planTone ?? (intent.isPluralWe ? 'plural' : 'singular'),
    };
  });

  // Mark legacy unknown-source steps as protected custom so reconciliation NEVER discards ambiguous records
  const protectedBaseSteps: MonthlyActionStep[] = board.monthlySteps.map((s) => {
    const action = classifyLegacyStepAction(s);
    if (action === 'keep-ambiguous') {
      return {
        ...s,
        editedFields: Array.from(new Set<StepEditedField>([...(s.editedFields || []), 'title', 'month'])),
      };
    }
    return s;
  });

  const nextSteps = reconcileSteps({
    boardId: board.id,
    boardYear: board.year,
    items: nextItems,
    lang,
    existingSteps: protectedBaseSteps,
    dismissedStageKeys: board.dismissedStageKeys,
    today: now,
  });

  return {
    ...board,
    plannerVersion: 2,
    items: nextItems,
    monthlySteps: nextSteps,
  };
}

export interface PostMigrationChangeSummary {
  newPhotosCount: number;
  postMigrationManualStepsCount: number;
  postMigrationCompletedStepsCount: number;
  hasPostMigrationChanges: boolean;
}

export function summarizePostMigrationChanges(
  board: BoardState,
  backup: LegacyPlanBackupRecord
): PostMigrationChangeSummary {
  const backupItemIds = new Set(
    (backup.itemGoalSnapshots || []).map((s) => s.id)
  );
  const backupStepById = new Map(backup.monthlySteps.map((s) => [s.id, s]));

  const newPhotosCount =
    backupItemIds.size > 0
      ? board.items.filter((it) => !backupItemIds.has(it.id)).length
      : 0;

  let postMigrationManualStepsCount = 0;
  let postMigrationCompletedStepsCount = 0;

  for (const step of board.monthlySteps) {
    const prev = backupStepById.get(step.id);
    if (!prev) {
      if (hasAnyUserEdit(step)) postMigrationManualStepsCount += 1;
      if (step.completed) postMigrationCompletedStepsCount += 1;
    } else if (step.completed && !prev.completed) {
      postMigrationCompletedStepsCount += 1;
    }
  }

  return {
    newPhotosCount,
    postMigrationManualStepsCount,
    postMigrationCompletedStepsCount,
    hasPostMigrationChanges:
      newPhotosCount > 0 ||
      postMigrationManualStepsCount > 0 ||
      postMigrationCompletedStepsCount > 0,
  };
}

/**
 * Non-destructive rollback from V2 back to the verified pre-migration legacy plan:
 * - Keeps ALL current board photos, positions, crops, shapes, layouts, and any NEW photos added after migration.
 * - Restores pre-migration goal metadata for items recorded in `backup.itemGoalSnapshots` (preserving `achieved: true` if sealed after migration).
 * - Restores pre-migration `monthlySteps` AND merges in any post-migration custom/edited steps or newly completed progress without ID collisions.
 */
export function restoreLegacyPlanFromBackup(
  board: BoardState,
  backup: LegacyPlanBackupRecord
): BoardState {
  const snapshotById = new Map((backup.itemGoalSnapshots || []).map((snap) => [snap.id, snap]));

  // Keep every current visual item (and any newly added photos/layouts!); restore goal metadata only
  const mergedItems: BoardItem[] = board.items.map((it) => {
    const snap = snapshotById.get(it.id);
    if (!snap) {
      // Photo added AFTER migration — keep completely intact!
      return it;
    }
    return {
      ...it,
      goalTitle: snap.goalTitle,
      goalWhy: snap.goalWhy,
      goalCategory: snap.goalCategory,
      targetMonth: snap.targetMonth,
      achieved: Boolean(it.achieved || snap.achieved),
      goalState: snap.goalState,
      planKind: snap.planKind,
      kindSource: snap.kindSource,
      categorySource: snap.categorySource,
      monthSource: snap.monthSource,
      planStartMonth: snap.planStartMonth,
      planTone: snap.planTone,
    };
  });

  // Restore pre-migration steps while carrying over any post-migration completion or manual/edited steps
  const currentStepById = new Map(board.monthlySteps.map((s) => [s.id, s]));
  const usedIds = new Set<string>();
  const restoredSteps: MonthlyActionStep[] = backup.monthlySteps.map((s) => {
    const cur = currentStepById.get(s.id);
    const mergedCompleted = Boolean(s.completed || cur?.completed);
    const outId = allocateUniqueOutputId(s.id, usedIds);
    return {
      ...s,
      id: outId,
      completed: mergedCompleted,
      ...(s.editedFields ? { editedFields: [...s.editedFields] } : {}),
    };
  });

  const backupIds = new Set(backup.monthlySteps.map((s) => s.id));
  for (const cur of board.monthlySteps) {
    if (backupIds.has(cur.id)) continue;
    // Preserve post-migration custom steps, edited steps, and newly completed progress
    if (hasAnyUserEdit(cur) || cur.completed) {
      const outId = allocateUniqueOutputId(cur.id, usedIds);
      restoredSteps.push({
        ...cur,
        id: outId,
      });
    }
  }

  return {
    ...board,
    plannerVersion: backup.plannerVersion,
    updatedAt: new Date().toISOString(),
    items: mergedItems,
    monthlySteps: restoredSteps,
    ...(backup.dismissedStageKeys ? { dismissedStageKeys: [...backup.dismissedStageKeys] } : {}),
  };
}

/**
 * Alternative rollback mode: keeps the current V2 board completely untouched and materializes
 * the backed-up legacy plan as a separate standalone board.
 */
export function buildClonedLegacyRestoreBoard(
  currentBoard: BoardState,
  backup: LegacyPlanBackupRecord,
  lang: Language
): BoardState {
  const newBoardId = `board-legacy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const restored = restoreLegacyPlanFromBackup(currentBoard, backup);
  const suffix = lang === 'tr' ? '(Eski Plan)' : '(Legacy Plan)';
  return {
    ...restored,
    id: newBoardId,
    title: `${currentBoard.title} ${suffix}`.slice(0, 80),
    monthlySteps: backup.monthlySteps.map((s) => ({
      ...s,
      ...(s.editedFields ? { editedFields: [...s.editedFields] } : {}),
    })),
    updatedAt: new Date().toISOString(),
  };
}

// ============================================================================
// UNIFIED ENTRY POINT (Legacy-Safe Default + Full V2 Engine when plannerVersion === 2)
// ============================================================================

export interface GeneratePlanOptions {
  plannerVersion?: 1 | 2;
  boardId?: string;
  boardYear?: number;
  dismissedStageKeys?: string[];
  today?: Date;
}

export function generateMonthlyPlanFromBoard(
  items: BoardItem[],
  lang: Language,
  existingSteps: MonthlyActionStep[] = [],
  options?: GeneratePlanOptions
): MonthlyActionStep[] {
  if (options?.plannerVersion === 2) {
    return reconcileSteps({
      boardId: options.boardId,
      boardYear: options.boardYear ?? 2027,
      items,
      lang,
      existingSteps,
      dismissedStageKeys: options.dismissedStageKeys,
      today: options.today,
    });
  }

  // Legacy V1 path — preserved intact for unmodified legacy boards and legacy tests
  const completedIds = new Set(existingSteps.filter((s) => s.completed).map((s) => s.id));
  const customSteps = existingSteps
    .filter((s) => s.id.startsWith('custom-') || s.source === 'custom')
    .map((s) => ({ ...s, source: 'custom' as const }));
  const preservedCustomIds = new Set(customSteps.map((s) => s.id));

  const generated: MonthlyActionStep[] = [];
  const taggedEntries: { item: BoardItem; resolved: ResolvedBoardItemGoal }[] = [];
  for (const item of items) {
    const resolved = resolveBoardItemGoal(item);
    if (resolved) {
      taggedEntries.push({ item, resolved });
    }
  }

  const catCounters: Partial<Record<GoalCategory, number>> = {};

  taggedEntries.forEach(({ item, resolved }) => {
    const cat = resolved.goalCategory;
    const variantIdx = catCounters[cat] || 0;
    catCounters[cat] = variantIdx + 1;

    const targetM = resolved.targetMonth;
    const templates = LEGACY_CATEGORY_STAGE_COPY[cat];
    const prepList = lang === 'tr' ? templates.prepTr : templates.prepEn;
    const targetList = lang === 'tr' ? templates.targetTr : templates.targetEn;
    const reviewList = lang === 'tr' ? templates.reviewTr : templates.reviewEn;

    const titleClean = resolved.goalTitle;

    if (targetM > 1) {
      const prepId = `board-prep-${item.id}`;
      if (!preservedCustomIds.has(prepId)) {
        generated.push({
          id: prepId,
          month: targetM - 1,
          category: cat,
          title: prepList[variantIdx % prepList.length](titleClean),
          completed: completedIds.has(prepId),
          linkedItemId: item.id,
          source: 'board-prep',
        });
      }
    }

    const targetId = `board-target-${item.id}`;
    if (!preservedCustomIds.has(targetId)) {
      generated.push({
        id: targetId,
        month: targetM,
        category: cat,
        title: targetList[variantIdx % targetList.length](titleClean),
        completed: item.achieved || completedIds.has(targetId),
        linkedItemId: item.id,
        source: 'board-target',
      });
    }

    if (targetM === 1) {
      const reviewId = `board-review-${item.id}`;
      if (!preservedCustomIds.has(reviewId)) {
        generated.push({
          id: reviewId,
          month: 2,
          category: cat,
          title: reviewList[0](titleClean),
          completed: completedIds.has(reviewId),
          linkedItemId: item.id,
          source: 'board-review',
        });
      }
    }
  });

  const activeCategories: GoalCategory[] =
    taggedEntries.length > 0
      ? Array.from(new Set(taggedEntries.map((e) => e.resolved.goalCategory)))
      : ['career', 'wellness', 'travel', 'finance', 'love', 'growth'];

  for (let month = 1; month <= 12; month++) {
    const hasMonthStep =
      generated.some((g) => g.month === month) || customSteps.some((c) => c.month === month);
    if (!hasMonthStep) {
      const cat = activeCategories[(month - 1) % activeCategories.length];
      const stepId = `rhythm-m${month}-${cat}`;
      if (!preservedCustomIds.has(stepId)) {
        generated.push({
          id: stepId,
          month,
          category: cat,
          title: SEASONAL_RHYTHM[month][cat][lang],
          completed: completedIds.has(stepId),
          source: 'rhythm',
        });
      }
    }
  }

  return [...generated, ...customSteps].sort((a, b) => {
    if (a.month !== b.month) return a.month - b.month;
    const order: Record<string, number> = {
      'board-target': 0,
      'board-prep': 1,
      'board-review': 2,
      'board-stage': 2,
      rhythm: 3,
      custom: 4,
    };
    return (order[a.source || 'rhythm'] ?? 3) - (order[b.source || 'rhythm'] ?? 3);
  });
}
