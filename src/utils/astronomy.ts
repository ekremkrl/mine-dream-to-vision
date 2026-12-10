import * as Astronomy from 'astronomy-engine';
import type { GoalCategory, Language, ZodiacSignId } from '../types/board';
import { CATEGORY_LABELS, ZODIAC_META } from '../i18n/translations';

const ZODIAC_ORDER: ZodiacSignId[] = [
  'aries',
  'taurus',
  'gemini',
  'cancer',
  'leo',
  'virgo',
  'libra',
  'scorpio',
  'sagittarius',
  'capricorn',
  'aquarius',
  'pisces',
];

export interface PlanetPosition {
  sign: ZodiacSignId;
  degreeInSign: number;
  longitude: number;
}

export interface DailySkySnapshot {
  dateIso: string;
  sun: PlanetPosition;
  moon: PlanetPosition;
  venus: PlanetPosition;
  mars: PlanetPosition;
  jupiter: PlanetPosition;
  moonPhaseDeg: number;
  moonIlluminationPct: number;
  moonPhaseNameTr: string;
  moonPhaseNameEn: string;
  moonEnergyTr: string;
  moonEnergyEn: string;
  nextNewMoonDate: string;
  nextFullMoonDate: string;
}

export interface PersonalizedBoardGuidance {
  luckyCategory: GoalCategory;
  headline: string;
  body: string;
  actionTip: string;
  aspectBadge: string;
}

function lonToPlanetPosition(lon: number): PlanetPosition {
  const normalized = ((lon % 360) + 360) % 360;
  const idx = Math.floor(normalized / 30) % 12;
  const degreeInSign = +(normalized % 30).toFixed(1);
  return {
    sign: ZODIAC_ORDER[idx],
    degreeInSign,
    longitude: normalized,
  };
}

function getMoonPhaseInfo(deg: number): {
  nameTr: string;
  nameEn: string;
  energyTr: string;
  energyEn: string;
} {
  if (deg < 22.5 || deg >= 337.5) {
    return {
      nameTr: 'Yeni Ay',
      nameEn: 'New Moon',
      energyTr: 'Yeni niyet tohumları ekme ve temiz başlangıç yapma zamanı.',
      energyEn: 'Ideal window for setting fresh intentions and initiating clean starts.',
    };
  }
  if (deg < 67.5) {
    return {
      nameTr: 'Büyüyen Hilal',
      nameEn: 'Waxing Crescent',
      energyTr: 'İlk küçük somut adımı atmak ve merakla araştırmak için destekleyici enerji.',
      energyEn: 'Supportive momentum for taking your first small concrete step.',
    };
  }
  if (deg < 112.5) {
    return {
      nameTr: 'İlk Dördün',
      nameEn: 'First Quarter',
      energyTr: 'Kararlılık ve engelleri aşarak harekete geçme günü.',
      energyEn: 'A pivot point for decisive action and moving past hesitation.',
    };
  }
  if (deg < 157.5) {
    return {
      nameTr: 'Büyüyen Ay',
      nameEn: 'Waxing Gibbous',
      energyTr: 'Detayları inceltme, planı iyileştirme ve ivme kazanma dönemi.',
      energyEn: 'Time to refine details, polish your plan, and build momentum.',
    };
  }
  if (deg < 202.5) {
    return {
      nameTr: 'Dolunay',
      nameEn: 'Full Moon',
      energyTr: 'Farkındalık, hasat, kutlama ve artık işe yaramayanı bırakma zirvesi.',
      energyEn: 'Peak clarity for celebrating progress and releasing what no longer fits.',
    };
  }
  if (deg < 247.5) {
    return {
      nameTr: 'Küçülen Ay',
      nameEn: 'Waning Gibbous',
      energyTr: 'Öğrendiklerini paylaşma, şükran ve deneyimi sindirme zamanı.',
      energyEn: 'Share insights, appreciate progress, and integrate recent lessons.',
    };
  }
  if (deg < 292.5) {
    return {
      nameTr: 'Son Dördün',
      nameEn: 'Last Quarter',
      energyTr: 'Gereksiz yükleri sadeleştirme ve öncelikleri netleştirme penceresi.',
      energyEn: 'Simplify distractions and realign with your true priorities.',
    };
  }
  return {
    nameTr: 'Balzamik Ay',
    nameEn: 'Balsamic Moon',
    energyTr: 'Dinlenme, içe dönüş ve yeni döngü öncesi zihni berraklaştırma günü.',
    energyEn: 'Rest, reflect quietly, and clear mental space for the next cycle.',
  };
}

/**
 * Computes real astronomical planetary positions & lunar phases using astronomy-engine (MIT).
 */
export function computeDailySky(date = new Date()): DailySkySnapshot {
  const sunEcl = Astronomy.SunPosition(date);
  const moonEcl = Astronomy.EclipticGeoMoon(date);
  const venusEcl = Astronomy.Ecliptic(Astronomy.GeoVector(Astronomy.Body.Venus, date, true));
  const marsEcl = Astronomy.Ecliptic(Astronomy.GeoVector(Astronomy.Body.Mars, date, true));
  const jupiterEcl = Astronomy.Ecliptic(Astronomy.GeoVector(Astronomy.Body.Jupiter, date, true));

  const phaseDeg = Astronomy.MoonPhase(date);
  const illum = Astronomy.Illumination(Astronomy.Body.Moon, date);
  const phaseInfo = getMoonPhaseInfo(phaseDeg);

  const nextNew = Astronomy.SearchMoonPhase(0, date, 35);
  const nextFull = Astronomy.SearchMoonPhase(180, date, 35);

  return {
    dateIso: date.toISOString().slice(0, 10),
    sun: lonToPlanetPosition(sunEcl.elon),
    moon: lonToPlanetPosition(moonEcl.lon),
    venus: lonToPlanetPosition(venusEcl.elon),
    mars: lonToPlanetPosition(marsEcl.elon),
    jupiter: lonToPlanetPosition(jupiterEcl.elon),
    moonPhaseDeg: +phaseDeg.toFixed(1),
    moonIlluminationPct: Math.round(illum.phase_fraction * 100),
    moonPhaseNameTr: phaseInfo.nameTr,
    moonPhaseNameEn: phaseInfo.nameEn,
    moonEnergyTr: phaseInfo.energyTr,
    moonEnergyEn: phaseInfo.energyEn,
    nextNewMoonDate: nextNew ? nextNew.date.toISOString().slice(0, 10) : '',
    nextFullMoonDate: nextFull ? nextFull.date.toISOString().slice(0, 10) : '',
  };
}

export function getZodiacFromBirthDate(birthDate: string): ZodiacSignId | null {
  if (!birthDate || birthDate.length < 10) return null;
  const parts = birthDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const month = parts[1];
  const day = parts[2];

  if ((month === 3 && day >= 21) || (month === 4 && day <= 19)) return 'aries';
  if ((month === 4 && day >= 20) || (month === 5 && day <= 20)) return 'taurus';
  if ((month === 5 && day >= 21) || (month === 6 && day <= 20)) return 'gemini';
  if ((month === 6 && day >= 21) || (month === 7 && day <= 22)) return 'cancer';
  if ((month === 7 && day >= 23) || (month === 8 && day <= 22)) return 'leo';
  if ((month === 8 && day >= 23) || (month === 9 && day <= 22)) return 'virgo';
  if ((month === 9 && day >= 23) || (month === 10 && day <= 22)) return 'libra';
  if ((month === 10 && day >= 23) || (month === 11 && day <= 21)) return 'scorpio';
  if ((month === 11 && day >= 22) || (month === 12 && day <= 21)) return 'sagittarius';
  if ((month === 12 && day >= 22) || (month === 1 && day <= 19)) return 'capricorn';
  if ((month === 1 && day >= 20) || (month === 2 && day <= 18)) return 'aquarius';
  return 'pisces';
}

const SIGN_ELEMENT: Record<ZodiacSignId, 'fire' | 'earth' | 'air' | 'water'> = {
  aries: 'fire', leo: 'fire', sagittarius: 'fire',
  taurus: 'earth', virgo: 'earth', capricorn: 'earth',
  gemini: 'air', libra: 'air', aquarius: 'air',
  cancer: 'water', scorpio: 'water', pisces: 'water',
};

const ELEMENT_TO_AFFINITY_CATEGORY: Record<'fire' | 'earth' | 'air' | 'water', GoalCategory[]> = {
  fire: ['career', 'travel', 'wellness'],
  earth: ['finance', 'career', 'wellness'],
  air: ['growth', 'travel', 'career'],
  water: ['love', 'wellness', 'growth'],
};

/**
 * Links TODAY's real planetary transits & Moon phase directly to the user's Sun sign
 * AND the actual goal categories placed on their Vision Board.
 */
export function generatePersonalizedGuidance(
  sky: DailySkySnapshot,
  userSign: ZodiacSignId,
  boardCategories: GoalCategory[],
  lang: Language,
  sampleGoalTitles: string[]
): PersonalizedBoardGuidance {
  const moonElement = SIGN_ELEMENT[sky.moon.sign];
  const userElement = SIGN_ELEMENT[userSign];
  const preferred = ELEMENT_TO_AFFINITY_CATEGORY[moonElement];

  const uniqueCats: GoalCategory[] = boardCategories.length > 0
    ? Array.from(new Set(boardCategories))
    : ['career', 'wellness', 'travel'];

  // Pick the strongest matching category currently on the user's board
  const luckyCategory =
    preferred.find((c) => uniqueCats.includes(c)) ||
    uniqueCats[Math.floor(sky.moon.longitude / 30) % uniqueCats.length];

  const userSignLabel = ZODIAC_META[userSign][lang];
  const moonSignLabel = ZODIAC_META[sky.moon.sign][lang];
  const venusSignLabel = ZODIAC_META[sky.venus.sign][lang];
  const jupiterSignLabel = ZODIAC_META[sky.jupiter.sign][lang];
  const catLabel = CATEGORY_LABELS[luckyCategory][lang];
  const focusGoal = sampleGoalTitles[0];

  const sameElement = moonElement === userElement;
  const isWaxing = sky.moonPhaseDeg < 180;

  if (lang === 'tr') {
    const aspectBadge = sameElement
      ? `Ay ${moonSignLabel} · ${userSignLabel} ile Uyumlu Akış`
      : `Ay ${moonSignLabel} · Venüs ${venusSignLabel} Geçişi`;

    const headline = isWaxing
      ? `${catLabel} alanında ivme ve fırsat penceresi açık`
      : `${catLabel} hedefinde sadeleşme ve netlik zamanı`;

    const goalSnippet = focusGoal
      ? ` Özellikle panondaki “${focusGoal}” hedefin bugün güçlü bir destek alıyor.`
      : '';

    const body = `Bugün Ay ${moonSignLabel} burcunda (${sky.moonPhaseNameTr}, %${sky.moonIlluminationPct}) ve Jüpiter ${jupiterSignLabel} geçişinde. ${userSignLabel} enerjin için gökyüzü, panondaki ${catLabel} odağında küçük ama cesur bir hamle yapmanı kolaylaştırıyor.${goalSnippet} ${sky.moonEnergyTr}`;

    const actionMap: Record<GoalCategory, string> = {
      career: 'Bugün 25 dakikanı ayırıp ertelediğin bir iş/proje mesajını gönder veya portföyünden bir detayı iyileştir.',
      finance: 'Bu ayki nakit akışını 10 dakikada gözden geçir ve 2027 hedefin için otomatik bir birikim/yatırım adımı tanımla.',
      wellness: 'Ekranı 30 dakika erken bırakıp bedenini esneten kısa bir yürüyüş veya nefes rutiniyle günü mühürle.',
      travel: 'Gitmek istediğin rota için uçuş/tarih alarmı kur veya hayalindeki yerin 3 günlük taslak rotasını not al.',
      love: 'Değer verdiğin birine beklenmedik sıcak bir mesaj at veya yaşam alanındaki tek bir köşeyi ferahlat.',
      growth: 'Yeni bir beceri veya kitap için takviminde bu haftaya 2 sabit saatlik öğrenme bloğu kilitle.',
    };

    return {
      luckyCategory,
      headline,
      body,
      actionTip: actionMap[luckyCategory],
      aspectBadge,
    };
  }

  const aspectBadge = sameElement
    ? `Moon in ${moonSignLabel} · Harmonic Flow for ${userSignLabel}`
    : `Moon in ${moonSignLabel} · Venus in ${venusSignLabel}`;

  const headline = isWaxing
    ? `Momentum & opportunity window opens in ${catLabel}`
    : `Clarity & refinement window in ${catLabel}`;

  const goalSnippet = focusGoal
    ? ` Your board goal “${focusGoal}” is especially well-supported today.`
    : '';

  const body = `Today the Moon moves through ${moonSignLabel} (${sky.moonPhaseNameEn}, ${sky.moonIlluminationPct}% lit) while Jupiter transits ${jupiterSignLabel}. For your ${userSignLabel} rhythm, this alignment highlights ${catLabel} on your vision board.${goalSnippet} ${sky.moonEnergyEn}`;

  const actionMapEn: Record<GoalCategory, string> = {
    career: 'Block 25 focused minutes today to send one bold pitch, outreach message, or ship a small piece of work.',
    finance: 'Spend 10 calm minutes reviewing your monthly numbers and automate one small transfer toward your 2027 target.',
    wellness: 'Step away from screens 30 minutes early and anchor your day with a brisk walk or mobility session.',
    travel: 'Set a flight alert for your dream destination or sketch a simple 3-day itinerary note.',
    love: 'Send an unexpected thoughtful note to someone who matters, or refresh one quiet corner of your home.',
    growth: 'Protect two non-negotiable learning hours on your calendar this week for a skill on your board.',
  };

  return {
    luckyCategory,
    headline,
    body,
    actionTip: actionMapEn[luckyCategory],
    aspectBadge,
  };
}
