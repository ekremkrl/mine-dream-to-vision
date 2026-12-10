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

export interface AstroCity {
  id: string;
  labelTr: string;
  labelEn: string;
  lat: number;
  lon: number;
  utcOffsetHours: number;
}

export const ASTRO_CITIES: AstroCity[] = [
  { id: 'istanbul', labelTr: 'İstanbul (UTC+3)', labelEn: 'Istanbul (UTC+3)', lat: 41.0082, lon: 28.9784, utcOffsetHours: 3 },
  { id: 'ankara', labelTr: 'Ankara (UTC+3)', labelEn: 'Ankara (UTC+3)', lat: 39.9334, lon: 32.8597, utcOffsetHours: 3 },
  { id: 'izmir', labelTr: 'İzmir (UTC+3)', labelEn: 'Izmir (UTC+3)', lat: 38.4237, lon: 27.1428, utcOffsetHours: 3 },
  { id: 'london', labelTr: 'Londra (UTC+0)', labelEn: 'London (UTC+0)', lat: 51.5074, lon: -0.1278, utcOffsetHours: 0 },
  { id: 'paris', labelTr: 'Paris (UTC+1)', labelEn: 'Paris (UTC+1)', lat: 48.8566, lon: 2.3522, utcOffsetHours: 1 },
  { id: 'berlin', labelTr: 'Berlin (UTC+1)', labelEn: 'Berlin (UTC+1)', lat: 52.52, lon: 13.405, utcOffsetHours: 1 },
  { id: 'newyork', labelTr: 'New York (UTC-5)', labelEn: 'New York (UTC-5)', lat: 40.7128, lon: -74.006, utcOffsetHours: -5 },
  { id: 'losangeles', labelTr: 'Los Angeles (UTC-8)', labelEn: 'Los Angeles (UTC-8)', lat: 34.0522, lon: -118.2437, utcOffsetHours: -8 },
  { id: 'dubai', labelTr: 'Dubai (UTC+4)', labelEn: 'Dubai (UTC+4)', lat: 25.2048, lon: 55.2708, utcOffsetHours: 4 },
  { id: 'tokyo', labelTr: 'Tokyo (UTC+9)', labelEn: 'Tokyo (UTC+9)', lat: 35.6762, lon: 139.6503, utcOffsetHours: 9 },
];

export interface PlanetPosition {
  sign: ZodiacSignId;
  degreeInSign: number;
  longitude: number;
  isRetrograde?: boolean;
}

export interface DailySkySnapshot {
  dateIso: string;
  sun: PlanetPosition;
  moon: PlanetPosition;
  mercury: PlanetPosition;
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
  retrogradePlanets: ('mercury' | 'venus' | 'mars' | 'jupiter')[];
}

export interface PersonalizedBoardGuidance {
  luckyCategory: GoalCategory;
  alignmentScore: number; // 72..98 cosmic harmony score
  headline: string;
  body: string;
  actionTip: string;
  aspectBadge: string;
  retroNote?: string;
}

function lonToPlanetPosition(lon: number, isRetrograde?: boolean): PlanetPosition {
  const normalized = ((lon % 360) + 360) % 360;
  const idx = Math.floor(normalized / 30) % 12;
  const degreeInSign = +(normalized % 30).toFixed(1);
  return {
    sign: ZODIAC_ORDER[idx],
    degreeInSign,
    longitude: normalized,
    isRetrograde,
  };
}

/**
 * Checks real astronomical apparent retrograde motion by comparing geocentric
 * ecliptic longitude at `date` vs `date + 24 hours`.
 */
function computeGeoPlanetWithRetro(body: Astronomy.Body, date: Date): PlanetPosition {
  const nextDate = new Date(date.getTime() + 24 * 3600 * 1000);
  const lonNow = Astronomy.Ecliptic(Astronomy.GeoVector(body, date, true)).elon;
  const lonNext = Astronomy.Ecliptic(Astronomy.GeoVector(body, nextDate, true)).elon;
  // Shortest signed angular delta in [-180, +180]
  let delta = ((lonNext - lonNow + 540) % 360) - 180;
  if (delta < -180) delta += 360;
  return lonToPlanetPosition(lonNow, delta < 0);
}

/**
 * Computes real astronomical Ascendant (Rising Sign) from birth date, birth time (HH:MM),
 * and birth city latitude/longitude using Greenwich Sidereal Time (astronomy-engine).
 */
export function computeAscendantSign(
  birthDate: string,
  birthTime?: string,
  cityId = 'istanbul'
): PlanetPosition | null {
  if (!birthDate || !birthTime || birthDate.length < 10 || birthTime.length < 5) return null;
  const [y, m, d] = birthDate.split('-').map(Number);
  const [hh, mm] = birthTime.split(':').map(Number);
  if ([y, m, d, hh, mm].some((n) => Number.isNaN(n))) return null;

  const city = ASTRO_CITIES.find((c) => c.id === cityId) || ASTRO_CITIES[0];
  const utcMs = Date.UTC(y, m - 1, d, hh, mm, 0) - city.utcOffsetHours * 3600 * 1000;
  const utcDate = new Date(utcMs);

  const gstHours = Astronomy.SiderealTime(utcDate); // Greenwich Apparent Sidereal Time (hours)
  const lstDeg = (((gstHours * 15 + city.lon) % 360) + 360) % 360;
  const lstRad = (lstDeg * Math.PI) / 180;
  const latRad = (city.lat * Math.PI) / 180;
  const epsRad = (23.4392911 * Math.PI) / 180; // Earth axial tilt

  // Standard spherical astronomy Ascendant formula
  const num = -Math.cos(lstRad);
  const den = Math.sin(lstRad) * Math.cos(epsRad) + Math.tan(latRad) * Math.sin(epsRad);
  let ascDeg = (Math.atan2(num, den) * 180) / Math.PI;
  ascDeg = ((ascDeg % 360) + 360) % 360;

  return lonToPlanetPosition(ascDeg);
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
 * Computes real astronomical planetary positions, retrograde states & lunar phases using astronomy-engine (MIT).
 */
export function computeDailySky(date = new Date()): DailySkySnapshot {
  const sunEcl = Astronomy.SunPosition(date);
  const moonEcl = Astronomy.EclipticGeoMoon(date);
  const mercury = computeGeoPlanetWithRetro(Astronomy.Body.Mercury, date);
  const venus = computeGeoPlanetWithRetro(Astronomy.Body.Venus, date);
  const mars = computeGeoPlanetWithRetro(Astronomy.Body.Mars, date);
  const jupiter = computeGeoPlanetWithRetro(Astronomy.Body.Jupiter, date);

  const phaseDeg = Astronomy.MoonPhase(date);
  const illum = Astronomy.Illumination(Astronomy.Body.Moon, date);
  const phaseInfo = getMoonPhaseInfo(phaseDeg);

  const nextNew = Astronomy.SearchMoonPhase(0, date, 35);
  const nextFull = Astronomy.SearchMoonPhase(180, date, 35);

  const retrogradePlanets: DailySkySnapshot['retrogradePlanets'] = [];
  if (mercury.isRetrograde) retrogradePlanets.push('mercury');
  if (venus.isRetrograde) retrogradePlanets.push('venus');
  if (mars.isRetrograde) retrogradePlanets.push('mars');
  if (jupiter.isRetrograde) retrogradePlanets.push('jupiter');

  return {
    dateIso: date.toISOString().slice(0, 10),
    sun: lonToPlanetPosition(sunEcl.elon),
    moon: lonToPlanetPosition(moonEcl.lon),
    mercury,
    venus,
    mars,
    jupiter,
    moonPhaseDeg: +phaseDeg.toFixed(1),
    moonIlluminationPct: Math.round(illum.phase_fraction * 100),
    moonPhaseNameTr: phaseInfo.nameTr,
    moonPhaseNameEn: phaseInfo.nameEn,
    moonEnergyTr: phaseInfo.energyTr,
    moonEnergyEn: phaseInfo.energyEn,
    nextNewMoonDate: nextNew ? nextNew.date.toISOString().slice(0, 10) : '',
    nextFullMoonDate: nextFull ? nextFull.date.toISOString().slice(0, 10) : '',
    retrogradePlanets,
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
 * Links TODAY's real planetary transits, retrograde status & Moon phase directly
 * to the user's Sun sign (and optional Ascendant) AND the actual goals on their Vision Board.
 */
export function generatePersonalizedGuidance(
  sky: DailySkySnapshot,
  userSign: ZodiacSignId,
  boardCategories: GoalCategory[],
  lang: Language,
  sampleGoalTitles: string[],
  ascendantSign?: ZodiacSignId | null
): PersonalizedBoardGuidance {
  const moonElement = SIGN_ELEMENT[sky.moon.sign];
  const userElement = SIGN_ELEMENT[userSign];
  const jupiterElement = SIGN_ELEMENT[sky.jupiter.sign];
  const preferred = ELEMENT_TO_AFFINITY_CATEGORY[moonElement];

  const uniqueCats: GoalCategory[] = boardCategories.length > 0
    ? Array.from(new Set(boardCategories))
    : ['career', 'wellness', 'travel'];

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
  const jupHarmonic = jupiterElement === userElement;
  const isWaxing = sky.moonPhaseDeg < 180;

  // Deterministic Cosmic Alignment Score (76..97)
  let score = 80;
  if (sameElement) score += 9;
  if (jupHarmonic) score += 6;
  if (isWaxing) score += 3;
  if (boardCategories.length >= 3) score += 2;
  if (sky.mercury.isRetrograde) score -= 4;
  if (ascendantSign && SIGN_ELEMENT[ascendantSign] === moonElement) score += 3;
  const alignmentScore = Math.max(72, Math.min(98, score));

  let retroNote: string | undefined;
  if (sky.mercury.isRetrograde) {
    retroNote =
      lang === 'tr'
        ? `☿ Merkür Retrosu (${ZODIAC_META[sky.mercury.sign].tr}) aktif: Büyük sözleşmelerden önce detayları iki kez oku, yarım kalan planları rafine et.`
        : `☿ Mercury Retrograde (${ZODIAC_META[sky.mercury.sign].en}) active: Double-check details before big commitments and revisit half-finished drafts.`;
  } else if (sky.venus.isRetrograde) {
    retroNote =
      lang === 'tr'
        ? `♀ Venüs Retrosu (${ZODIAC_META[sky.venus.sign].tr}) aktif: İlişkilerde ve bütçe kararlarında acele etme, gerçek değerlerini gözden geçir.`
        : `♀ Venus Retrograde (${ZODIAC_META[sky.venus.sign].en}) active: Reflect on relationships and spending values before making bold leaps.`;
  } else if (sky.retrogradePlanets.length > 0) {
    retroNote =
      lang === 'tr'
        ? `✦ Gökyüzünde içsel revizyon enerjisi aktif (${sky.retrogradePlanets.map((p) => p.toUpperCase()).join(', ')} Rx) — panondaki öncelikleri sakinlikle gözden geçir.`
        : `✦ Reflective retrograde energy active (${sky.retrogradePlanets.map((p) => p.toUpperCase()).join(', ')} Rx) — great time to refine board priorities.`;
  }

  const ascSnippet =
    ascendantSign
      ? lang === 'tr'
        ? ` Yükselen ${ZODIAC_META[ascendantSign].tr} yerleşimin bugünkü odağını dış dünyaya daha görünür kılıyor.`
        : ` Your ${ZODIAC_META[ascendantSign].en} Rising amplifies how visibly you express this intention today.`
      : '';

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

    const body = `Bugün Ay ${moonSignLabel} burcunda (${sky.moonPhaseNameTr}, %${sky.moonIlluminationPct}) ve Jüpiter ${jupiterSignLabel} geçişinde. ${userSignLabel} enerjin için gökyüzü, panondaki ${catLabel} odağında küçük ama cesur bir hamle yapmanı kolaylaştırıyor.${goalSnippet}${ascSnippet} ${sky.moonEnergyTr}`;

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
      alignmentScore,
      headline,
      body,
      actionTip: actionMap[luckyCategory],
      aspectBadge,
      retroNote,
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

  const body = `Today the Moon moves through ${moonSignLabel} (${sky.moonPhaseNameEn}, ${sky.moonIlluminationPct}% lit) while Jupiter transits ${jupiterSignLabel}. For your ${userSignLabel} rhythm, this alignment highlights ${catLabel} on your vision board.${goalSnippet}${ascSnippet} ${sky.moonEnergyEn}`;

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
    alignmentScore,
    headline,
    body,
    actionTip: actionMapEn[luckyCategory],
    aspectBadge,
    retroNote,
  };
}
