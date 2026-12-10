import type { BoardItem, GoalCategory, Language, MonthlyActionStep } from '../types/board';

const CATEGORY_BLUEPRINTS: Record<GoalCategory, { tr: string[]; en: string[] }> = {
  career: {
    tr: [
      '2027 kariyer hedefini tek cümlede netleştir ve ilk 90 gün kilometre taşını yaz',
      'Portföyünü / CV’ni veya proje vitrinini yenile ve 3 kişiden geri bildirim al',
      'Alanında ilham aldığın 2 kişiyle tanışma / iş birliği mesajı gönder',
    ],
    en: [
      'Define your 2027 career target in one sentence and write your 90-day milestone',
      'Refresh your portfolio or flagship project showcase and gather feedback',
      'Reach out to 2 inspiring peers or mentors for a brief conversation',
    ],
  },
  finance: {
    tr: [
      'Aylık gelir-gider fotoğrafını çıkar ve sabit bir birikim oranı belirle',
      'Gereksiz abonelikleri temizle, yıllık finansal hedefini aylık dilimlere böl',
      'Yeni gelir kanalı veya yatırım stratejin için ilk somut adımı başlat',
    ],
    en: [
      'Map your monthly baseline and set an automatic savings percentage',
      'Audit recurring expenses and split your annual wealth goal into monthly chunks',
      'Take the first concrete step on a new income stream or investment plan',
    ],
  },
  wellness: {
    tr: [
      'Haftada 3 gün 30 dakikalık sürdürülebilir hareket rutinini takvime işle',
      'Uyku saatini sabitle ve sabah ilk 20 dakikayı telefonsuz geçir',
      'Sağlık kontrollerini ve beslenme dengeni gözden geçirip tazele',
    ],
    en: [
      'Lock 3 weekly 30-minute movement sessions directly into your calendar',
      'Anchor a consistent sleep window and keep the first 20 morning minutes phone-free',
      'Schedule annual wellness check-ups and refresh your weekly meal rhythm',
    ],
  },
  travel: {
    tr: [
      'Hayalindeki rota için bütçe + ideal ay belirle ve uçuş alarmı kur',
      'Pasaport/vize ve konaklama listesini netleştir, ön rezervasyonu tamamla',
      'Seyahat fonunu ayrı bir kenara ayır ve yapılacaklar listeni oluştur',
    ],
    en: [
      'Pick your dream destination window, estimate budget, and set flight price alerts',
      'Check passport/visa details and shortlist your favorite stays',
      'Create a dedicated travel fund transfer and sketch your must-see experiences',
    ],
  },
  love: {
    tr: [
      'Yaşam alanında seni yoran 10 eşyayı sadeleştir ve huzurlu bir köşe kur',
      'Sevdiklerinle her ay en az 1 kaliteli, telefonsuz buluşma planla',
      'Hayalindeki ev/ilişki standartlarını açıkça yaz ve küçük jestlerle besle',
    ],
    en: [
      'Declutter 10 items from your space and style one calm daily sanctuary corner',
      'Schedule at least one intentional, phone-free gathering with loved ones this month',
      'Write down the energy you want in your home & relationships and nurture it daily',
    ],
  },
  growth: {
    tr: [
      'Bu yıl ustalaşmak istediğin 1 beceriyi seç ve haftalık öğrenme saati ayır',
      'Her ay en az 1 ilham verici kitap veya derinlemesine eğitim tamamla',
      'Ay sonunda Vision Board’una dönüp neler değiştiğini 5 dakikada not et',
    ],
    en: [
      'Choose 1 signature skill to master in 2027 and protect weekly practice time',
      'Complete at least 1 deeply inspiring book or course module this month',
      'Spend 5 minutes at month-end reviewing your Vision Board and logging wins',
    ],
  },
};

/**
 * Generates a practical 2027 Monthly Action Plan synced directly to the user's Vision Board items.
 */
export function generateMonthlyPlanFromBoard(
  items: BoardItem[],
  lang: Language,
  existingSteps: MonthlyActionStep[] = []
): MonthlyActionStep[] {
  const completedIds = new Set(existingSteps.filter((s) => s.completed).map((s) => s.id));
  const customSteps = existingSteps.filter((s) => s.id.startsWith('custom-'));

  const generated: MonthlyActionStep[] = [];
  const taggedItems = items.filter((i) => i.goalTitle && i.goalCategory);

  // 1. Direct steps from every tagged Vision Board item (preparation month + target month)
  taggedItems.forEach((item) => {
    const cat = item.goalCategory!;
    const targetM = item.targetMonth || 3;
    const prepM = Math.max(1, targetM - 1);

    const prepId = `board-prep-${item.id}`;
    generated.push({
      id: prepId,
      month: prepM,
      category: cat,
      title:
        lang === 'tr'
          ? `Hazırlık: “${item.goalTitle}” için ilk somut araştırma ve planı çıkar`
          : `Prep: Map the first concrete milestone for “${item.goalTitle}”`,
      completed: completedIds.has(prepId),
      linkedItemId: item.id,
    });

    const targetId = `board-target-${item.id}`;
    generated.push({
      id: targetId,
      month: targetM,
      category: cat,
      title:
        lang === 'tr'
          ? `Hedef Ay: “${item.goalTitle}” için ana aksiyonu tamamla`
          : `Milestone: Execute the key step for “${item.goalTitle}”`,
      completed: item.achieved || completedIds.has(targetId),
      linkedItemId: item.id,
    });
  });

  // 2. Fill quarterly rhythm (Months 1, 2, 4, 6, 9, 12) from active board categories
  const activeCategories: GoalCategory[] =
    taggedItems.length > 0
      ? Array.from(new Set(taggedItems.map((i) => i.goalCategory!)))
      : ['career', 'wellness', 'travel', 'finance', 'growth'];

  const anchorMonths = [1, 2, 4, 5, 8, 9, 11, 12];
  anchorMonths.forEach((month, idx) => {
    const hasAlready = generated.some((g) => g.month === month);
    if (!hasAlready) {
      const cat = activeCategories[idx % activeCategories.length];
      const list = CATEGORY_BLUEPRINTS[cat][lang];
      const text = list[idx % list.length];
      const stepId = `rhythm-m${month}-${cat}`;
      generated.push({
        id: stepId,
        month,
        category: cat,
        title: text,
        completed: completedIds.has(stepId),
      });
    }
  });

  return [...generated, ...customSteps].sort((a, b) => a.month - b.month);
}
