import type {
  BoardItem,
  GoalCategory,
  Language,
  MonthlyActionStep,
} from '../types/board';
import { classifyGoalCategory, inferTargetMonth } from './goalClassifier.ts';

interface CategoryStageCopy {
  prepTr: ((title: string) => string)[];
  targetTr: ((title: string) => string)[];
  reviewTr: ((title: string) => string)[];
  prepEn: ((title: string) => string)[];
  targetEn: ((title: string) => string)[];
  reviewEn: ((title: string) => string)[];
}

const CATEGORY_STAGE_COPY: Record<GoalCategory, CategoryStageCopy> = {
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
      (t) => `“${t}” hedefini aylık dilimlere böl, gereksiz sabit giderleri sadeleştir`,
    ],
    targetTr: [
      (t) => `“${t}” için otomatik birikim/yatırım kuralını veya yeni gelir kanalını devreye al`,
      (t) => `“${t}” hedefine uygun somut finansal hamleni tamamla ve takip tablosunu güncelle`,
    ],
    reviewTr: [
      (t) => `“${t}” tarafındaki nakit akışı ve birikim büyümesini gözden geçirip bir sonraki hedefe ayarla`,
    ],
    prepEn: [
      (t) => `Audit your cash flow for “${t}” and define a fixed monthly savings/investment rate`,
      (t) => `Break “${t}” into monthly targets and trim recurring leaks`,
    ],
    targetEn: [
      (t) => `Activate your automated saving, investment, or income move for “${t}”`,
      (t) => `Execute your core wealth milestone for “${t}” and review your numbers`,
    ],
    reviewEn: [
      (t) => `Review net progress on “${t}” and calibrate next quarter’s allocation`,
    ],
  },
  career: {
    prepTr: [
      (t) => `“${t}” için portföy/teklif materyallerini yenile ve 2 güvenilir kişiden geri bildirim al`,
      (t) => `“${t}” hedefine giden 3 kritik beceri veya bağlantıyı listele ve ilk mesajları at`,
    ],
    targetTr: [
      (t) => `“${t}” için ana başvuruyu, lansmanı veya kritik görüşmeyi somut olarak tamamla`,
      (t) => `“${t}” projeni görünür kıl — ilk gerçek çıktıyı yayınla veya müşteriye sun`,
    ],
    reviewTr: [
      (t) => `“${t}” sonuçlarını ölç, neyin en çok değer ürettiğini çıkar ve bir üst seviyeyi planla`,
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
      (t) => `“${t}” hedefine uygun alan, zaman veya bütçe koşullarını araştırıp planla`,
    ],
    targetTr: [
      (t) => `“${t}” için beklediğin somut adımı at — kaliteli zaman veya mekan dönüşümünü gerçekleştir`,
      (t) => `“${t}” vizyonunu somut bir jest, düzenleme veya paylaşım anıyla hayata geçir`,
    ],
    reviewTr: [
      (t) => `“${t}” alanındaki huzur ve bağı besleyen küçük ritüelleri aylık takvimine sabitle`,
    ],
    prepEn: [
      (t) => `Clear clutter and create intentional space & clarity around “${t}”`,
      (t) => `Research and map the practical pieces needed to welcome “${t}”`,
    ],
    targetEn: [
      (t) => `Take the heartfelt concrete move for “${t}” — host, transform your space, or connect deeply`,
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
      (t) => `“${t}” için seçtiğin pratiği tamamla ve öğrendiklerini somut bir çıktıya dönüştür`,
      (t) => `“${t}” hedefinde görünür bir eşiği geç — tamamla, paylaş veya uygula`,
    ],
    reviewTr: [
      (t) => `“${t}” ile kazandığın yeni perspektifi 5 dakikada özetle ve bir sonraki eşiği seç`,
    ],
    prepEn: [
      (t) => `Pick 1 focused book, course, or mentor for “${t}” and protect 2 weekly study hours`,
      (t) => `Break “${t}” into 3 concrete skill sub-milestones`,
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

/**
 * 12-month seasonal cadence ensuring EVERY month (1..12) has a logical, non-repetitive
 * rhythm when no direct board goal falls on that month.
 */
const SEASONAL_RHYTHM: Record<number, Record<GoalCategory, { tr: string; en: string }>> = {
  1: {
    career: { tr: 'Ocak: Yıllık kariyer odak cümleni yaz ve ilk 90 gün çıktını netleştir', en: 'January: Define your one-line career focus and first 90-day output' },
    finance: { tr: 'Ocak: Yıllık bütçe çerçevesini ve otomatik birikim yüzdesini başlat', en: 'January: Set your annual budget baseline and automated savings rate' },
    wellness: { tr: 'Ocak: Sabah ilk 20 dakikayı telefonsuz geçirerek sakin yıl ritmi kur', en: 'January: Protect the first 20 morning minutes phone-free to anchor calm' },
    travel: { tr: 'Ocak: Bu yıl görmek istediğin 2 rotayı seç ve tatil günlerini işaretle', en: 'January: Pick your top 2 destinations and block vacation dates early' },
    love: { tr: 'Ocak: Evinde seni yoran 10 eşyayı sadeleştirip ferah bir köşe aç', en: 'January: Declutter 10 distracting items and style one calm home corner' },
    growth: { tr: 'Ocak: Yılın ana becerisini seç ve ilk okuma/öğrenme listeni oluştur', en: 'January: Choose your signature skill of the year and first reading list' },
  },
  2: {
    career: { tr: 'Şubat: Portföyünü veya proje vitrinini güncelleyip görünürlüğünü artır', en: 'February: Refresh your portfolio or flagship showcase for visibility' },
    finance: { tr: 'Şubat: Gereksiz abonelikleri temizle, yıllık finans hedefini gözden geçir', en: 'February: Audit recurring subscriptions and tune your monthly savings' },
    wellness: { tr: 'Şubat: Haftada 3 gün 30 dakikalık sürdürülebilir hareket bloğunu koru', en: 'February: Sustain 3 weekly 30-minute movement sessions on your calendar' },
    travel: { tr: 'Şubat: Seyahat fonunu ayrı bir hesaba ayır ve erken rezervasyon bak', en: 'February: Separate your travel fund and watch early-bird fares' },
    love: { tr: 'Şubat: Değer verdiğin 2 kişiyle kaliteli, telefonsuz buluşma planla', en: 'February: Host an unhurried, phone-free catch-up with people you love' },
    growth: { tr: 'Şubat: İlk ay öğrendiklerini pratiğe dökecek küçük bir mini proje üret', en: 'February: Turn last month’s learning into one tiny practical experiment' },
  },
  3: {
    career: { tr: 'Mart (Q1 Finali): İlk çeyrek çıktılarını özetle ve 2 yeni iş birliği mesajı at', en: 'March (Q1 Close): Review Q1 wins and send 2 high-value outreach notes' },
    finance: { tr: 'Mart (Q1 Kontrol): İlk çeyrek birikim ve harcama dengesini netleştir', en: 'March (Q1 Audit): Review Q1 savings velocity and rebalance categories' },
    wellness: { tr: 'Mart (Bahar Tazeleme): Uyku saatini sabitle ve yıllık sağlık kontrollerini planla', en: 'March (Spring Reset): Anchor your sleep window and schedule check-ups' },
    travel: { tr: 'Mart: Bahar/yaz kaçamağı için rota ve konaklama opsiyonlarını kesinleştir', en: 'March: Finalize routes and stays for your upcoming spring/summer escape' },
    love: { tr: 'Mart: Evine bahar enerjisi katacak küçük bir düzenleme veya yenilik yap', en: 'March: Refresh one room with spring light, plants, or calm styling' },
    growth: { tr: 'Mart: Vision Board’una 10 dakika dönüp ilk çeyrekte nelerin değiştiğini not et', en: 'March: Spend 10 minutes reviewing your Vision Board and logging Q1 shifts' },
  },
  4: {
    career: { tr: 'Nisan: Q2’de en büyük etkiyi yaratacak tek ana projeye odaklan', en: 'April: Commit to the single Q2 project with the highest leverage' },
    finance: { tr: 'Nisan: Ek gelir veya yatırım bilgin için 1 derin araştırma/görüşme yap', en: 'April: Research one new income lever or long-term investment vehicle' },
    wellness: { tr: 'Nisan: Açık hava yürüyüşü veya yeni bir spor rutiniyle tempoyu tazele', en: 'April: Refresh your energy with outdoor walks or a new movement habit' },
    travel: { tr: 'Nisan: Yakın bir hafta sonu keşfiyle seyahat enerjini canlı tut', en: 'April: Keep travel momentum alive with a refreshing weekend getaway' },
    love: { tr: 'Nisan: Sosyal çevrende sana iyi gelen insanlarla bir akşam sofrası kur', en: 'April: Gather energizing friends around a simple, intentional dinner' },
    growth: { tr: 'Nisan: Derin odak için haftada bir yarım günü bildirimlerden tamamen arındır', en: 'April: Protect one notification-free half-day each week for deep craft' },
  },
  5: {
    career: { tr: 'Mayıs: Ürettiğin bir çalışmayı paylaş ve alanından geri bildirim topla', en: 'May: Publish a piece of work publicly and gather real-world feedback' },
    finance: { tr: 'Mayıs: Yaz dönemi harcamalarını önceden bütçele, sürpriz baskıyı sıfırla', en: 'May: Pre-budget summer plans so leisure stays completely stress-free' },
    wellness: { tr: 'Mayıs: Beslenme ve su dengeni yaz ritmine göre hafifletip yenile', en: 'May: Lighten your hydration and nutrition rhythm ahead of summer' },
    travel: { tr: 'Mayıs: Yaz seyahatinin eksik bilet/transfer ve liste detaylarını kapat', en: 'May: Wrap up bookings, transfers, and packing checklists for summer' },
    love: { tr: 'Mayıs: Sevdiğin birine hiç sebepsiz sıcak bir not veya küçük sürpriz yap', en: 'May: Share an unexpected warm note or thoughtful gesture with someone dear' },
    growth: { tr: 'Mayıs: İlham verici 1 kitap veya atölyeyi tamamlayıp 3 aksiyon çıkar', en: 'May: Finish 1 inspiring book or workshop and extract 3 concrete moves' },
  },
  6: {
    career: { tr: 'Haziran (Yarıyıl): İlk 6 ayın en güçlü başarılarını CV/portföyüne işle', en: 'June (Mid-Year): Add your strongest H1 milestones to your portfolio' },
    finance: { tr: 'Haziran (Yarıyıl): İlk 6 ay birikim hedefini ölç ve ikinci yarıyı güncelle', en: 'June (Mid-Year): Measure H1 wealth progress and adjust H2 targets' },
    wellness: { tr: 'Haziran (Yarıyıl): Bedenini ve zihnini dinlendiren gerçek bir mola ver', en: 'June (Mid-Year): Take an intentional restorative break to recharge' },
    travel: { tr: 'Haziran: Yazın ilk büyük keşfini yaşa ve bolca fotoğraf/anı biriktir', en: 'June: Enjoy your first big summer escape and savor being present' },
    love: { tr: 'Haziran: Yaşam alanında yılın ilk yarısında neyin sana iyi geldiğini kutla', en: 'June: Celebrate the relationships and habits that brought the most peace' },
    growth: { tr: 'Haziran: Yarıyıl pano revizyonu yap — gerçekleşen hedeflerine mühür bas!', en: 'June: Do a mid-year board check-in and stamp achieved goals!' },
  },
  7: {
    career: { tr: 'Temmuz: Sakin tempoda sonbahar lansmanı veya terfi adımı için zemin hazırla', en: 'July: Quietly prepare the groundwork for an autumn leap or launch' },
    finance: { tr: 'Temmuz: Otomatik transferlerin aksamadan işlediğini 5 dakikada kontrol et', en: 'July: Run a 5-minute check that automated savings are humming smoothly' },
    wellness: { tr: 'Temmuz: Güneş, yüzme veya doğa yürüyüşüyle zihinsel esnekliğini artır', en: 'July: Prioritize sunlight, swimming, or nature time for mental clarity' },
    travel: { tr: 'Temmuz: Yeni bir şehir/sahil deneyiminde rutin dışına çıkıp ilham topla', en: 'July: Step outside routine in a fresh setting to spark new ideas' },
    love: { tr: 'Temmuz: Yaz akşamlarından birini sadece sevdiğin insanlara ve sohbete ayır', en: 'July: Dedicate a slow summer evening purely to meaningful conversation' },
    growth: { tr: 'Temmuz: Merak ettiğin ama hiç denemediğin 1 yaratıcı hobiyi test et', en: 'July: Experiment playfully with 1 creative hobby you’ve been curious about' },
  },
  8: {
    career: { tr: 'Ağustos: Eylül atağı öncesi en kritik 3 hedefini ve haftalık planını netleştir', en: 'August: Define your top 3 September priorities before autumn momentum hits' },
    finance: { tr: 'Ağustos: Yıl sonu finansal eşiğine kalan farkı hesapla ve stratejini keskinleştir', en: 'August: Calculate the gap to your year-end wealth goal and sharpen strategy' },
    wellness: { tr: 'Ağustos: Sonbahar uyku ve egzersiz düzenine yumuşak geçiş başlat', en: 'August: Ease back into your structured autumn sleep and movement rhythm' },
    travel: { tr: 'Ağustos: Sonbahar kültür/şehir kaçamağı için sakin dönem fırsatlarına bak', en: 'August: Scout off-peak autumn city or nature getaways' },
    love: { tr: 'Ağustos: Evinde sonbahar için sıcak ve üretken bir çalışma/dinlenme köşesi kur', en: 'August: Style a cozy, inspiring corner at home for the autumn season' },
    growth: { tr: 'Ağustos: İlham aldığın bir mentordan veya topluluktan yeni fikirler edin', en: 'August: Connect with an inspiring peer group or mentor for fresh perspective' },
  },
  9: {
    career: { tr: 'Eylül (Yeni Sezon): Yılın en yüksek odak dönemini aç — ana hedefini hızlandır', en: 'September (Fresh Season): Launch your highest-focus sprint of the year' },
    finance: { tr: 'Eylül: Gelir artışı, fiyat güncellemesi veya yatırım çeşitlendirmesi adımını at', en: 'September: Make a deliberate income, pricing, or diversification move' },
    wellness: { tr: 'Eylül: Sonbahar enerjisini destekleyen 4 haftalık istikrar meydan okuması başlat', en: 'September: Start a gentle 4-week consistency challenge for autumn vitality' },
    travel: { tr: 'Eylül: Yeni bir kültür veya şehir yürüyüşüyle yaratıcı vizyonunu besle', en: 'September: Feed your creative eye with a weekend cultural escape' },
    love: { tr: 'Eylül: Sınırlarını ve önceliklerini koruyarak sevdiklerine net zaman ayır', en: 'September: Protect healthy boundaries while carving out warm quality time' },
    growth: { tr: 'Eylül: Seçtiğin bir beceride derinleşme ayı — haftalık pratiği aksatma', en: 'September: Go deep on your signature craft with unbroken weekly practice' },
  },
  10: {
    career: { tr: 'Ekim (Q4 Başlangıcı): Yıl bitmeden bitirmek istediğin 1 imza projeyi takvime kilitle', en: 'October (Q4 Kickoff): Lock the 1 signature project you want shipped before year-end' },
    finance: { tr: 'Ekim: Yıl sonu vergi/birikim/hedef kontrolünü erkenden yaparak rahatla', en: 'October: Get ahead of year-end financial planning and savings milestones' },
    wellness: { tr: 'Ekim: Akşam dijital detoks ritüeliyle sonbahar yorgunluğunu önle', en: 'October: Prevent autumn burnout with a calm evening digital sunset' },
    travel: { tr: 'Ekim: Kış veya yılbaşı dönemi seyahat planı varsa erken rezervasyonunu kapat', en: 'October: Book winter or New Year travel early before prices spike' },
    love: { tr: 'Ekim: Evinde sıcaklık ve huzur veren küçük bir sonbahar ritüeli başlat', en: 'October: Start a cozy autumn ritual that makes home feel restorative' },
    growth: { tr: 'Ekim: Yıl boyunca öğrendiklerinden 1 şeyi başkasına anlat veya paylaş', en: 'October: Teach or share one hard-won lesson from this year' },
  },
  11: {
    career: { tr: 'Kasım: Yılın öne çıkan başarılarını toparla, bir sonraki yılın vizyonunu taslakla', en: 'November: Document this year’s biggest wins and sketch next year’s leap' },
    finance: { tr: 'Kasım: İndirim tuzaklarına kapılmadan yalnızca panonla uyumlu harcamalar yap', en: 'November: Skip impulse deals and spend strictly in alignment with your board' },
    wellness: { tr: 'Kasım: Kış bağışıklığını ve zihinsel dinginliğini destekleyen rutinlere özen göster', en: 'November: Nourish winter resilience with steady sleep, warmth, and calm' },
    travel: { tr: 'Kasım: Yılın seyahat anılarını albümleştir ve gelecek yılın hayal haritasını çiz', en: 'November: Curate this year’s travel memories and pin next year’s map' },
    love: { tr: 'Kasım: Bu yıl yanında olan 3 kişiye içten bir teşekkür mesajı gönder', en: 'November: Send sincere gratitude notes to 3 people who uplifted your year' },
    growth: { tr: 'Kasım: Yarım kalan 1 önemli hedefini sadeleştirip bitiş çizgisine taşı', en: 'November: Simplify and cross the finish line on 1 meaningful open goal' },
  },
  12: {
    career: { tr: 'Aralık (Yıl Sonu): Yılın en gurur duyduğun işlerini gözden geçir ve kapanışını yap', en: 'December (Year-End): Review your proudest work and close out the year cleanly' },
    finance: { tr: 'Aralık (Yıl Sonu): Yıl sonu bütçe özetini çıkar, bir sonraki yılın planını netleştir', en: 'December (Year-End): Close your annual financial review and map next year’s budget' },
    wellness: { tr: 'Aralık: Yılı telaşsız, dinlenmiş ve şükran dolu bir zihinle kapat', en: 'December: Close the year unhurried, rested, and grounded in gratitude' },
    travel: { tr: 'Aralık: Yılbaşı dönemini kendine ve sevdiklerine özel bir atmosferle kutla', en: 'December: Celebrate the year-end season with a memorable atmosphere' },
    love: { tr: 'Aralık: Sevdiklerinle yılı kutla ve yeni yıl dileklerini paylaş', en: 'December: Gather with loved ones to toast the year and share hopes ahead' },
    growth: { tr: 'Aralık (Kapanış): Panondaki gerçekleşen tüm hedeflere GERÇEKLEŞTİ mührünü bas!', en: 'December (Closing): Stamp ACHIEVED on every dream you brought to life!' },
  },
};

export interface ResolvedBoardItemGoal {
  goalTitle: string;
  goalCategory: GoalCategory;
  targetMonth: number;
}

/**
 * Single source of truth for turning any board item with a goalTitle into a complete
 * (goalTitle, goalCategory, targetMonth) triple — guarantees double-clicked / card-back
 * goals without manual category or month selection NEVER get dropped from Monthly Plan or Calendar.
 */
export function resolveBoardItemGoal(item: BoardItem): ResolvedBoardItemGoal | null {
  const rawTitle = (item.goalTitle || '').trim();
  if (!rawTitle) return null;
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
  };
}

/**
 * Heals any board items that have a goalTitle but are missing goalCategory or targetMonth
 * (e.g. goals written via card-back before v3.20.0) so Monthly Plan chips & .ics exports stay 100% synced.
 */
export function normalizeBoardGoalItems(items: BoardItem[]): {
  items: BoardItem[];
  healedCount: number;
  goalCount: number;
} {
  let healedCount = 0;
  let goalCount = 0;
  const nextItems = items.map((item) => {
    const resolved = resolveBoardItemGoal(item);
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

/**
 * Generates a genuinely logical, category-tailored 12-month Action Plan synced directly
 * to the user's Vision Board items — zero repetitive boilerplate and zero empty months.
 */
export function generateMonthlyPlanFromBoard(
  items: BoardItem[],
  lang: Language,
  existingSteps: MonthlyActionStep[] = []
): MonthlyActionStep[] {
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

  // Track count per category so multiple goals in the same category use varied phrasing
  const catCounters: Partial<Record<GoalCategory, number>> = {};

  // 1. Direct, category-specific preparation & execution steps from every goal-tagged Vision Board item
  taggedEntries.forEach(({ item, resolved }) => {
    const cat = resolved.goalCategory;
    const variantIdx = catCounters[cat] || 0;
    catCounters[cat] = variantIdx + 1;

    const targetM = resolved.targetMonth;
    const templates = CATEGORY_STAGE_COPY[cat];
    const prepList = lang === 'tr' ? templates.prepTr : templates.prepEn;
    const targetList = lang === 'tr' ? templates.targetTr : templates.targetEn;
    const reviewList = lang === 'tr' ? templates.reviewTr : templates.reviewEn;

    const titleClean = resolved.goalTitle;

    if (targetM > 1) {
      // Preparation step 1 month before target month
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

    // Main target month milestone step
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

    // If target is January (no prior month in same year), add a February sustain/review step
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

  // 2. Ensure ALL 12 months have a meaningful, tailored seasonal rhythm step if empty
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
    const order = { 'board-target': 0, 'board-prep': 1, 'board-review': 2, rhythm: 3, custom: 4 };
    return (order[a.source || 'rhythm'] ?? 3) - (order[b.source || 'rhythm'] ?? 3);
  });
}
