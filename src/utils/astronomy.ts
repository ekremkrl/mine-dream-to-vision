import * as Astronomy from 'astronomy-engine';
import type { BoardItem, GoalCategory, Language, MonthlyActionStep, ZodiacSignId } from '../types/board';
import { CATEGORY_LABELS, ZODIAC_META } from '../i18n/translations.ts';
import { isRealIsoCalendarDate } from './storage.ts';
import {
  ASTRO_CITIES,
  ASTRO_COUNTRIES,
  detectDefaultCityId,
  getCitiesByCountry,
  getCityById,
  getCountryByCode,
  type AstroCity,
  type AstroCountry,
} from '../data/astroCities.ts';

export {
  ASTRO_CITIES,
  ASTRO_COUNTRIES,
  detectDefaultCityId,
  getCitiesByCountry,
  getCityById,
  getCountryByCode,
  type AstroCity,
  type AstroCountry,
};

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
  isRetrograde?: boolean;
}

export interface NatalBigThree {
  sun: PlanetPosition;
  moon: PlanetPosition;
  /** True when birth time was provided OR when the Moon stays in one sign all day (00:01–23:59) */
  moonReliable: boolean;
  /** Present when birth time is missing and the Moon changes zodiac signs during that calendar day */
  moonSignsOfDay?: [ZodiacSignId, ZodiacSignId];
  ascendant: PlanetPosition | null;
  hasBirthTime: boolean;
  resolvedOffsetLabel: string; // e.g. "UTC+2" or "UTC+3"
  city: AstroCity;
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
  moonHouse: number; // 1..12 real whole-sign transit house
  jupiterHouse: number; // 1..12 real whole-sign transit house
  houseThemeLabel: string; // e.g. "6. Ev · Sağlık & Günlük Rutin"
  usedRisingAnchor: boolean;
  headline: string;
  body: string;
  actionTip: string;
  aspectBadge: string;
  retroNote?: string;
  actionPlanStepId?: string;
  actionPlanStepTitle?: string;
  actionPlanStepCompleted?: boolean;
  matchedGoalTitle?: string;
}

function lonToPlanetPosition(lon: number, isRetrograde?: boolean): PlanetPosition {
  const normalized = ((lon % 360) + 360) % 360;
  const idx = Math.floor(normalized / 30) % 12;
  // Floor to 0.1° (capped at 29.9°) so 29°58' never prematurely displays "30°" in the current sign
  const degreeInSign = Math.min(29.9, Math.floor((normalized % 30) * 10) / 10);
  return {
    sign: ZODIAC_ORDER[idx],
    degreeInSign,
    longitude: normalized,
    isRetrograde,
  };
}

function formatLocalDateIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatUtcOffsetLabel(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absMin = Math.abs(Math.round(offsetMinutes));
  const hrs = Math.floor(absMin / 60);
  const mins = absMin % 60;
  return mins === 0
    ? `UTC${sign}${hrs}`
    : `UTC${sign}${hrs}:${String(mins).padStart(2, '0')}`;
}

/**
 * Converts a historical local birth wall-clock time (YYYY-MM-DD HH:MM) in an IANA timeZone
 * (e.g. 'Europe/Istanbul') to its exact UTC timestamp using browser built-in IANA tzdata.
 * Properly handles historical DST transitions (e.g. Turkey UTC+2 winter vs UTC+3 summer pre-2016).
 */
function localDateTimeToUtc(
  y: number,
  m: number,
  d: number,
  hh: number,
  mm: number,
  timeZone: string,
  fallbackOffsetHours: number
): { utcDate: Date; offsetMinutes: number } {
  const desiredLocalAsUtc = Date.UTC(y, m - 1, d, hh, mm, 0);

  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });

    let guessMs = desiredLocalAsUtc - fallbackOffsetHours * 3600 * 1000;
    for (let i = 0; i < 4; i++) {
      const parts = fmt.formatToParts(new Date(guessMs));
      let py = y;
      let pm = m;
      let pd = d;
      let ph = hh;
      let pmin = mm;
      let ps = 0;
      for (const p of parts) {
        if (p.type === 'year') py = Number(p.value);
        else if (p.type === 'month') pm = Number(p.value);
        else if (p.type === 'day') pd = Number(p.value);
        else if (p.type === 'hour') ph = Number(p.value) === 24 ? 0 : Number(p.value);
        else if (p.type === 'minute') pmin = Number(p.value);
        else if (p.type === 'second') ps = Number(p.value);
      }
      const renderedAsUtc = Date.UTC(py, pm - 1, pd, ph, pmin, ps);
      const diff = desiredLocalAsUtc - renderedAsUtc;
      guessMs += diff;
      if (diff === 0) break;
    }

    const offsetMinutes = Math.round((desiredLocalAsUtc - guessMs) / 60000);
    return { utcDate: new Date(guessMs), offsetMinutes };
  } catch {
    const fallbackMs = desiredLocalAsUtc - fallbackOffsetHours * 3600 * 1000;
    return { utcDate: new Date(fallbackMs), offsetMinutes: fallbackOffsetHours * 60 };
  }
}

/**
 * Checks real astronomical apparent retrograde motion by comparing geocentric
 * true-of-date ecliptic longitude at `date` vs `date + 24 hours`.
 */
function computeGeoPlanetWithRetro(body: Astronomy.Body, date: Date): PlanetPosition {
  const nextDate = new Date(date.getTime() + 24 * 3600 * 1000);
  const lonNow = Astronomy.Ecliptic(Astronomy.GeoVector(body, date, true)).elon;
  const lonNext = Astronomy.Ecliptic(Astronomy.GeoVector(body, nextDate, true)).elon;
  let delta = ((lonNext - lonNow + 540) % 360) - 180;
  if (delta < -180) delta += 360;
  return lonToPlanetPosition(lonNow, delta < 0);
}

/**
 * Computes the exact tropical Natal Big 3 (Sun, Moon, and Rising/Ascendant) from
 * birth date, optional birth time (HH:MM), and birth city using astronomy-engine + IANA historical DST.
 *
 * Ascendant derivation (verified to 0°00' against Astro.com / Swiss Ephemeris & Astronomy.Horizon):
 *   On the horizon: cos(λ)cos(θ) + sin(λ)(sin(θ)cos(ε) + tan(φ)sin(ε)) = 0
 *   Eastern horizon (rising, p · E > 0):
 *     λ_asc = atan2( +cos(θ), -(sin(θ)cos(ε) + tan(φ)sin(ε)) )
 *   where θ = Local Apparent Sidereal Time, φ = geographic latitude, ε = true obliquity of date.
 */
export function computeNatalChart(
  birthDate: string,
  birthTime?: string,
  cityId = 'istanbul'
): NatalBigThree | null {
  const cleanDate = (birthDate || '').trim().slice(0, 10);
  if (!isRealIsoCalendarDate(cleanDate)) return null;
  const [y, m, d] = cleanDate.split('-').map(Number);
  if ([y, m, d].some((n) => Number.isNaN(n)) || y < 1800 || y > 2200) return null;

  const hasBirthTime = Boolean(birthTime && birthTime.length >= 5);
  let hh = 12;
  let mm = 0;
  if (hasBirthTime && birthTime) {
    const [parsedH, parsedM] = birthTime.split(':').map(Number);
    if (!Number.isNaN(parsedH) && !Number.isNaN(parsedM)) {
      hh = parsedH;
      mm = parsedM;
    }
  }

  const city = getCityById(cityId);
  const { utcDate, offsetMinutes } = localDateTimeToUtc(
    y,
    m,
    d,
    hh,
    mm,
    city.timeZone,
    city.utcOffsetHours
  );

  const time = Astronomy.MakeTime(utcDate);
  const sun = lonToPlanetPosition(Astronomy.SunPosition(time).elon);
  const moon = lonToPlanetPosition(Astronomy.EclipticGeoMoon(time).lon);

  let moonReliable = hasBirthTime;
  let moonSignsOfDay: [ZodiacSignId, ZodiacSignId] | undefined;
  if (!hasBirthTime) {
    const startUtc = localDateTimeToUtc(y, m, d, 0, 1, city.timeZone, city.utcOffsetHours).utcDate;
    const endUtc = localDateTimeToUtc(y, m, d, 23, 59, city.timeZone, city.utcOffsetHours).utcDate;
    const moonStart = lonToPlanetPosition(Astronomy.EclipticGeoMoon(Astronomy.MakeTime(startUtc)).lon).sign;
    const moonEnd = lonToPlanetPosition(Astronomy.EclipticGeoMoon(Astronomy.MakeTime(endUtc)).lon).sign;
    if (moonStart === moonEnd) {
      moonReliable = true;
    } else {
      moonReliable = false;
      moonSignsOfDay = [moonStart, moonEnd];
    }
  }

  let ascendant: PlanetPosition | null = null;
  if (hasBirthTime) {
    const gstHours = Astronomy.SiderealTime(time);
    const lstDeg = (((gstHours * 15 + city.lon) % 360) + 360) % 360;
    const lstRad = (lstDeg * Math.PI) / 180;
    const latRad = (city.lat * Math.PI) / 180;
    const epsRad = (Astronomy.e_tilt(time).tobl * Math.PI) / 180;

    // Eastern horizon intersection (Ascendant): y = +cos(LST), x = -(sin(LST)*cos(eps) + tan(lat)*sin(eps))
    const num = Math.cos(lstRad);
    const den = -(Math.sin(lstRad) * Math.cos(epsRad) + Math.tan(latRad) * Math.sin(epsRad));
    let ascDeg = (Math.atan2(num, den) * 180) / Math.PI;
    ascDeg = ((ascDeg % 360) + 360) % 360;
    ascendant = lonToPlanetPosition(ascDeg);
  }

  return {
    sun,
    moon,
    moonReliable,
    moonSignsOfDay,
    ascendant,
    hasBirthTime,
    resolvedOffsetLabel: formatUtcOffsetLabel(offsetMinutes),
    city,
  };
}

/**
 * Convenience wrapper returning the exact astronomical Ascendant (Rising Sign).
 */
export function computeAscendantSign(
  birthDate: string,
  birthTime?: string,
  cityId = 'istanbul'
): PlanetPosition | null {
  return computeNatalChart(birthDate, birthTime, cityId)?.ascendant || null;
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
      energyTr: 'Yeni kararlar alma ve temiz bir başlangıç yapma dönemi.',
      energyEn: 'A clean slate for fresh goals and new beginnings.',
    };
  }
  if (deg < 67.5) {
    return {
      nameTr: 'Büyüyen Hilal',
      nameEn: 'Waxing Crescent',
      energyTr: 'İlk somut adımı atmak ve planı araştırmaya başlamak için uygun dönem.',
      energyEn: 'Good momentum for taking your first concrete step.',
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
      energyTr: 'Netleşme, sonuçları görme ve artık işine yaramayanı eleme dönemi.',
      energyEn: 'Peak clarity for reviewing progress and dropping what no longer fits.',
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
    dateIso: formatLocalDateIso(date),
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
    nextNewMoonDate: nextNew ? formatLocalDateIso(nextNew.date) : '',
    nextFullMoonDate: nextFull ? formatLocalDateIso(nextFull.date) : '',
    retrogradePlanets,
  };
}

/**
 * Computes exact astronomical Tropical Sun Sign for any birth date/time/city (no cusp calendar errors).
 */
export function getZodiacFromBirthDate(
  birthDate: string,
  birthTime?: string,
  cityId = 'istanbul'
): ZodiacSignId | null {
  const natal = computeNatalChart(birthDate, birthTime, cityId);
  return natal ? natal.sun.sign : null;
}

const SIGN_ELEMENT: Record<ZodiacSignId, 'fire' | 'earth' | 'air' | 'water'> = {
  aries: 'fire', leo: 'fire', sagittarius: 'fire',
  taurus: 'earth', virgo: 'earth', capricorn: 'earth',
  gemini: 'air', libra: 'air', aquarius: 'air',
  cancer: 'water', scorpio: 'water', pisces: 'water',
};

/**
 * Traditional Whole-Sign Astrological Houses (1..12).
 * Each sign experiences today's real Moon & Jupiter positions in a DIFFERENT house!
 */
interface HouseTransitProfile {
  category: GoalCategory;
  nameTr: string;
  nameEn: string;
  headlineWaxingTr: string;
  headlineWaningTr: string;
  headlineWaxingEn: string;
  headlineWaningEn: string;
  insightTr: string;
  insightEn: string;
  actionTr: string;
  actionEn: string;
}

const HOUSE_PROFILES: Record<number, HouseTransitProfile> = {
  1: {
    category: 'growth',
    nameTr: '1. Ev · Kişisel Atılım & Duruş',
    nameEn: '1st House · Identity & Initiative',
    headlineWaxingTr: 'Sahne senin: kişisel duruşun ve cesaretin zirvede',
    headlineWaningTr: 'Kendi ritmine dönme ve kişisel sınırlarını netleştirme günü',
    headlineWaxingEn: 'Spotlight on you: clear confidence and fresh initiative',
    headlineWaningEn: 'Recenter your personal rhythm and sharpen your boundaries',
    insightTr: 'Ay kendi burcundan (1. Ev) geçerken sezgilerin ve dış dünyadaki varlığın doğrudan güçleniyor; başkalarının onayını beklemeden kendi ilk hamleni başlatabilirsin.',
    insightEn: 'With the Moon moving directly through your 1st House, your intuition and presence sharpen — initiate what matters most without waiting for permission.',
    actionTr: 'Bugün tamamen kendi vizyonuna hizmet eden 1 cesur kararı ertelemeden uygula veya kişisel görünürlüğünü artıracak bir adım at.',
    actionEn: 'Act on one bold decision today that serves your personal vision directly, without overthinking outside opinions.',
  },
  2: {
    category: 'finance',
    nameTr: '2. Ev · Gelir, Özdeğer & Kazanç',
    nameEn: '2nd House · Income, Value & Wealth',
    headlineWaxingTr: 'Maddi kazanç, özdeğer ve somut kaynaklar hareketleniyor',
    headlineWaningTr: 'Bütçeyi sadeleştirme ve finansal sağlamlık kazanma penceresi',
    headlineWaxingEn: 'Momentum opens around income, self-worth, and tangible assets',
    headlineWaningEn: 'A grounding window to simplify spending and strengthen cash flow',
    insightTr: 'Ay 2. Evinde ilerlerken odağın somut değer üretmeye, gelir kanallarına ve sahip olduğun kaynakları akıllıca büyütmeye çevriliyor.',
    insightEn: 'The Moon activating your 2nd House puts practical focus on earning power, pricing your worth clearly, and building steady financial security.',
    actionTr: 'Gelir-gider tablonu 10 dakikada gözden geçir, gereksiz bir harcamayı kes veya birikim/yatırım hedefin için otomatik bir aktarım tanımla.',
    actionEn: 'Spend 10 focused minutes reviewing your monthly numbers and automate one concrete transfer toward your savings target.',
  },
  3: {
    category: 'growth',
    nameTr: '3. Ev · İletişim, Öğrenme & Fikirler',
    nameEn: '3rd House · Ideas, Writing & Learning',
    headlineWaxingTr: 'Zihnin keskin: konuşmalar, öğrenme ve yeni fikirler akıyor',
    headlineWaningTr: 'Zihinsel gürültüyü azaltıp tek bir beceriye odaklanma zamanı',
    headlineWaxingEn: 'Sharp mind: outreach, writing, and rapid learning flow effortlessly',
    headlineWaningEn: 'Clear mental clutter and focus deeply on one essential skill',
    insightTr: 'Ay 3. Evinden geçerken iletişim kanalların açık; ertelediğin bir e-posta, kısa bir öğrenme bloğu veya yaratıcı bir beyin fırtınası bugün beklenenden hızlı karşılık bulabilir.',
    insightEn: 'With the Moon lighting up your 3rd House, conversations, pitches, and study sessions carry extra clarity and momentum.',
    actionTr: 'Aklında bekleyen o mesajı veya teklifi bugün gönder; akşamına da 30 dakikalık kesintisiz bir okuma/öğrenme bloğu ekle.',
    actionEn: 'Send the message or pitch you have been drafting, and protect a distraction-free 30-minute learning block today.',
  },
  4: {
    category: 'love',
    nameTr: '4. Ev · Yuva, Kökler & İçsel Huzur',
    nameEn: '4th House · Home, Roots & Sanctuary',
    headlineWaxingTr: 'Yaşam alanını ve içsel huzurunu güçlendirme günü',
    headlineWaningTr: 'Evinde sadeleşme ve duygusal alanını dinlendirme zamanı',
    headlineWaxingEn: 'Build warmth, beauty, and deep grounding in your home sanctuary',
    headlineWaningEn: 'Declutter your physical space and restore emotional calm',
    insightTr: 'Ay 4. Evinde konumlanırken dış dünyanın hızından çok yaşam alanındaki huzur, aile bağları ve duygusal güven zeminin ön plana çıkıyor.',
    insightEn: 'The Moon traversing your 4th House draws attention inward to your living environment, roots, and what genuinely makes you feel safe and restored.',
    actionTr: 'Evinde seni yoran tek bir köşeyi bugün 15 dakikada ferahlat veya sevdiklerinle sakin, telefonsuz bir akşam sohbeti ayarla.',
    actionEn: 'Spend 15 minutes refreshing one corner of your home or share an unhurried, phone-free evening with someone close to your heart.',
  },
  5: {
    category: 'love',
    nameTr: '5. Ev · Yaratıcılık, Aşk & Yaşam Keyfi',
    nameEn: '5th House · Creativity, Romance & Joy',
    headlineWaxingTr: 'Yaratıcı kıvılcım, romantizm ve yaşam keyfi yükseliyor',
    headlineWaningTr: 'Sana gerçekten keyif veren hobileri ve tutkunları hatırlama günü',
    headlineWaxingEn: 'Creative spark, romance, and joyful self-expression take the lead',
    headlineWaningEn: 'Reconnect with the playful pursuits that genuinely light you up',
    insightTr: 'Ay 5. Evinden geçerken kalpten gelen üretimler, estetik dokunuşlar ve aşk/sosyal paylaşımlar doğal bir çekim kazanıyor.',
    insightEn: 'With the Moon in your 5th House, playful creativity, romantic warmth, and artistic inspiration flow much more naturally.',
    actionTr: 'Bugün sadece görev değil keyif için 30 dakika ayır: yaratıcı bir fikrini eskizle veya değer verdiğin birine beklenmedik sıcak bir jest yap.',
    actionEn: 'Carve out 30 joyful minutes purely for creation or affection — sketch a passion idea or surprise someone you care about.',
  },
  6: {
    category: 'wellness',
    nameTr: '6. Ev · Sağlık, Rutin & İş Disiplini',
    nameEn: '6th House · Health, Habits & Daily Craft',
    headlineWaxingTr: 'Günlük rutinlerini ve uyku düzenini toparlamak için iyi bir gün',
    headlineWaningTr: 'Seni yoran alışkanlıkları eleyip günlük ritmini sadeleştirme günü',
    headlineWaxingEn: 'A great day to steady your daily habits, energy, and workflow',
    headlineWaningEn: 'Streamline draining routines and restore calm bodily balance',
    insightTr: 'Ay 6. Evinde ilerlerken büyük sıçramalardan çok küçük günlük disiplinler, uyku-hareket dengesi ve masandaki işleri pürüzsüzleştirmek sana en büyük kazancı getirir.',
    insightEn: 'The Moon in your 6th House rewards quiet precision — small upgrades in movement, nutrition, and daily systems compound rapidly now.',
    actionTr: 'Bugün bedenine iyi gelecek 30 dakikalık bir yürüyüş/esneme bloğunu takvime kilitle ve yarım kalmış 2 küçük işi tek oturuşta kapat.',
    actionEn: 'Lock a 30-minute walk or mobility session into your day and clear 2 small nagging tasks off your list in one focused sprint.',
  },
  7: {
    category: 'love',
    nameTr: '7. Ev · İlişkiler, Ortaklıklar & Denge',
    nameEn: '7th House · Partnerships & Harmony',
    headlineWaxingTr: 'İkili ilişkilerde ve iş ortaklıklarında uyumlu kapılar açılıyor',
    headlineWaningTr: 'İlişkilerde net iletişim ve karşılıklı denge kurma zamanı',
    headlineWaxingEn: 'Supportive alignment opens for partnerships and meaningful alliances',
    headlineWaningEn: 'Bring honest clarity and mutual balance to key one-on-one ties',
    insightTr: 'Ay tam karşıt açıda (7. Ev) hareket ederken tek başına yüklenmek yerine doğru insanlarla iş birliği yapmak, dinlemek ve açık anlaşmalar kurmak önünü açıyor.',
    insightEn: 'With the Moon lighting up your 7th House, progress arrives through thoughtful collaboration, listening deeply, and clear mutual agreements.',
    actionTr: 'İlişkinde veya iş ortaklığında beklentini nazik ve açık bir dille paylaş; birlikte bir plan netleştir.',
    actionEn: 'Reach out for an open, constructive conversation with a partner or collaborator and align on one shared next step.',
  },
  8: {
    category: 'finance',
    nameTr: '8. Ev · Yatırım, Ortak Kaynaklar & Dönüşüm',
    nameEn: '8th House · Investments & Deep Transformation',
    headlineWaxingTr: 'Stratejik finans, uzun vadeli yatırım ve derin dönüşüm odakta',
    headlineWaningTr: 'Eski yükleri ve gizli finansal sızıntıları temizleme penceresi',
    headlineWaxingEn: 'Sharp focus on long-term wealth strategy and deep personal renewal',
    headlineWaningEn: 'Release outdated attachments and plug hidden financial leaks',
    insightTr: 'Ay 8. Evinden geçerken yüzeysel detaylardan çok uzun vadeli strateji, ortak finans/yatırım kararları ve seni tutan eski kalıpları geride bırakma gücü artıyor.',
    insightEn: 'The Moon in your 8th House favors strategic thinking around shared resources, long-term compounding, and letting go of habits you have outgrown.',
    actionTr: 'Uzun vadeli finansal planını, borç/abonelik dengeni veya yatırım hedefini sakin kafayla 15 dakika incele ve net 1 iyileştirme yap.',
    actionEn: 'Review long-term investments, subscriptions, or shared commitments for 15 minutes and make one decisive streamlining upgrade.',
  },
  9: {
    category: 'travel',
    nameTr: '9. Ev · Seyahat, Vizyon & Yeni Ufuklar',
    nameEn: '9th House · Travel, Horizons & Big Vision',
    headlineWaxingTr: 'Uzak rotalar, yeni ufuklar ve büyük vizyonun genişliyor',
    headlineWaningTr: 'Büyük resme kuş bakışı bakıp rotanı netleştirme zamanı',
    headlineWaxingEn: 'Horizons expand: travel dreams, global opportunities, and big vision shine',
    headlineWaningEn: 'Zoom out to the big picture and refine your long-range compass',
    insightTr: 'Ay 9. Evinde yükselirken günlük rutinin dışına çıkmak, uluslararası fırsatlar, yeni şehirler ve ufkunu açan eğitim/deneyimler güçlü destek görüyor.',
    insightEn: 'With the Moon illuminating your 9th House, travel planning, global connections, and expansive big-picture learning receive a strong tailwind.',
    actionTr: 'Hayalindeki rota için uçuş/tarih alarmı kur, vize/bütçe notunu aç ya da ufkunu genişletecek bir uluslararası kaynağa göz at.',
    actionEn: 'Set a flight alert for your dream destination, sketch a 3-day travel outline, or explore one international opportunity today.',
  },
  10: {
    category: 'career',
    nameTr: '10. Ev · Kariyer, Görünürlük & Zirve',
    nameEn: '10th House · Career, Reputation & Mastery',
    headlineWaxingTr: 'Kariyerinde ve profesyonel görünürlüğünde yükseliş penceresi',
    headlineWaningTr: 'İş hedeflerinde öncelikleri ayıklayıp yüksek etkiye odaklanma günü',
    headlineWaxingEn: 'Career momentum peaks: step forward and showcase your mastery',
    headlineWaningEn: 'Prune low-impact busywork and protect your flagship career goal',
    insightTr: 'Ay haritanın tepe noktasında (10. Ev) parlıyor; bugün attığın profesyonel adımlar, sunduğun fikirler ve liderlik duruşun normalden çok daha görünür olur.',
    insightEn: 'The Moon culminates at the top of your chart (10th House), amplifying your professional credibility, leadership, and public impact.',
    actionTr: 'Bugün 25 dakikanı en yüksek getirili kariyer hamlesine ayır: kritik bir projeyi ilerlet, teklif gönder veya çalışmanı görünür kıl.',
    actionEn: 'Dedicate 25 uninterrupted minutes to your highest-impact career move: ship a deliverable, send a bold pitch, or showcase a win.',
  },
  11: {
    category: 'career',
    nameTr: '11. Ev · Hayaller, Topluluk & Gelecek Ağı',
    nameEn: '11th House · Dreams, Network & Future Alliances',
    headlineWaxingTr: 'Gelecek planların ve çevrenle kuracağın iş birlikleri öne çıkıyor',
    headlineWaningTr: 'Vizyonuna hizmet etmeyen kalabalıklardan arınıp ekibini netleştirme günü',
    headlineWaxingEn: 'Future plans and supportive community connections align',
    headlineWaningEn: 'Curate your circle and align your long-term wishes with real allies',
    insightTr: 'Ay 11. Evinde (umutlar ve topluluk evi) ilerlerken vizyonunu paylaşmak, ilham veren insanlarla bağ kurmak ve uzun vadeli planına destek bulmak kolaylaşıyor.',
    insightEn: 'Moving through your 11th House of aspirations and alliances, the Moon favors sharing your goals with inspiring peers and planting future collaborations.',
    actionTr: 'Sana ilham veren 1 kişiye veya topluluğa bugün kısa bir mesaj yaz; uzun vadeli bir fikrini paylaşarak kapı arala.',
    actionEn: 'Message one inspiring peer or collaborator today and share an idea you want to build over the coming year.',
  },
  12: {
    category: 'wellness',
    nameTr: '12. Ev · Dinlenme, Sezgi & Zihinsel Arınma',
    nameEn: '12th House · Rest, Intuition & Quiet Reset',
    headlineWaxingTr: 'Sessiz sezgi güçleniyor: perde arkasında sakin hazırlık zamanı',
    headlineWaningTr: 'Zihinsel arınma, derin dinlenme ve şifa için mükemmel kapanış',
    headlineWaxingEn: 'Quiet intuition deepens: prepare calmly behind the scenes',
    headlineWaningEn: 'Deep mental declutter, rest, and restorative closure',
    insightTr: 'Ay 12. Evinde dinlenme ve bilinçaltı alanında; bugün kendini aşırı zorlamak yerine ekranı erken bırakmak, iç sesini dinlemek ve yarınki atılım için enerji toplamak en akıllıca strateji.',
    insightEn: 'With the Moon in your reflective 12th House, your sharpest edge today is stillness — step back from noise, rest deeply, and let creative clarity surface.',
    actionTr: 'Bu akşam ekranı 45 dakika erken kapat, kısa bir yürüyüş veya 5 dakikalık nefes/günlük rutiniyle zihnini tamamen boşalt.',
    actionEn: 'Log off screens 45 minutes early tonight and reset with a quiet walk, breathwork, or 5 minutes of unhurried journaling.',
  },
};

function computeWholeSignHouse(planetSign: ZodiacSignId, anchorSign: ZodiacSignId): number {
  const pIdx = ZODIAC_ORDER.indexOf(planetSign);
  const aIdx = ZODIAC_ORDER.indexOf(anchorSign);
  return ((pIdx - aIdx + 12) % 12) + 1;
}

/**
 * Links TODAY's real planetary transits (astronomy-engine) via real Whole-Sign Houses
 * (1st–12th House relative to the user's Rising or Sun sign) directly to matching Vision Board goals.
 */
export function generatePersonalizedGuidance(
  sky: DailySkySnapshot,
  userSign: ZodiacSignId,
  items: BoardItem[],
  lang: Language,
  ascendantSign?: ZodiacSignId | null,
  monthlySteps: MonthlyActionStep[] = []
): PersonalizedBoardGuidance {
  const anchorSign = ascendantSign || userSign;
  const usedRisingAnchor = Boolean(ascendantSign);

  const moonHouse = computeWholeSignHouse(sky.moon.sign, anchorSign);
  const jupiterHouse = computeWholeSignHouse(sky.jupiter.sign, anchorSign);
  const houseProfile = HOUSE_PROFILES[moonHouse];
  const luckyCategory = houseProfile.category;

  const moonElement = SIGN_ELEMENT[sky.moon.sign];
  const userElement = SIGN_ELEMENT[userSign];
  const jupiterElement = SIGN_ELEMENT[sky.jupiter.sign];
  const sameElement = moonElement === userElement;
  const jupHarmonic = jupiterElement === userElement;
  const isWaxing = sky.moonPhaseDeg < 180;

  // Match an unachieved board goal strictly from the SAME luckyCategory (prefer unachieved!)
  const matchedGoal =
    items.find(
      (it) => it.goalTitle && it.goalCategory === luckyCategory && !it.isSelfPortrait && !it.achieved
    ) ||
    items.find(
      (it) => it.goalTitle && it.goalCategory === luckyCategory && !it.isSelfPortrait
    );
  const hasMatchedCategory = Boolean(matchedGoal);

  // Pick the most relevant open Monthly Action Plan step for today:
  // 1) Board-linked open step in today's luckyCategory, closest to current month
  // 2) Any open step in today's luckyCategory, closest to current month
  // 3) Any open step in the current month
  const currentMonth = (() => {
    const parts = sky.dateIso.split('-');
    const m = Number(parts[1]);
    return Number.isFinite(m) && m >= 1 && m <= 12 ? m : new Date().getMonth() + 1;
  })();

  const sortByMonthProximity = (list: MonthlyActionStep[]) =>
    [...list].sort((a, b) => {
      const distA = (a.month - currentMonth + 12) % 12;
      const distB = (b.month - currentMonth + 12) % 12;
      if (distA !== distB) return distA - distB;
      const rank = (s: MonthlyActionStep) => (s.linkedItemId ? 0 : s.source === 'custom' ? 1 : 2);
      return rank(a) - rank(b);
    });

  const openSteps = monthlySteps.filter((s) => !s.completed);
  const catOpenSteps = sortByMonthProximity(openSteps.filter((s) => s.category === luckyCategory));
  const currentMonthOpenSteps = sortByMonthProximity(openSteps.filter((s) => s.month === currentMonth));
  const activeStep: MonthlyActionStep | undefined =
    catOpenSteps[0] || currentMonthOpenSteps[0] || sortByMonthProximity(openSteps)[0];

  // Deterministic Cosmic Alignment Score varying realistically by sign, house, & transits (72..98)
  let score = 77;
  if (sameElement) score += 8;
  if (jupHarmonic) score += 6;
  if ([1, 5, 9, 10, 11].includes(moonHouse)) score += 4;
  if ([1, 2, 5, 9, 10, 11].includes(jupiterHouse)) score += 3;
  if (isWaxing) score += 2;
  if (hasMatchedCategory) score += 3;
  if (sky.mercury.isRetrograde) score -= 4;
  if (usedRisingAnchor) score += 2;
  const alignmentScore = Math.max(72, Math.min(98, score));

  const userSignLabel = ZODIAC_META[userSign][lang];
  const anchorSignLabel = ZODIAC_META[anchorSign][lang];
  const moonSignLabel = ZODIAC_META[sky.moon.sign][lang];
  const jupiterSignLabel = ZODIAC_META[sky.jupiter.sign][lang];
  const catLabel = CATEGORY_LABELS[luckyCategory][lang];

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
    const trPlanetNames: Record<DailySkySnapshot['retrogradePlanets'][number], string> = {
      mercury: 'MERKÜR',
      venus: 'VENÜS',
      mars: 'MARS',
      jupiter: 'JÜPİTER',
    };
    retroNote =
      lang === 'tr'
        ? `✦ Retro dönemi aktif (${sky.retrogradePlanets.map((p) => trPlanetNames[p] || p.toUpperCase()).join(', ')} Rx) — yeni kararlar öncesi panondaki öncelikleri sakinlikle gözden geçir.`
        : `✦ Retrograde active (${sky.retrogradePlanets.map((p) => p.toUpperCase()).join(', ')} Rx) — a good moment to review existing board priorities before rushing ahead.`;
  }

  // Dynamic lunar + retrograde timing cue that genuinely changes with sky transits
  const timingCueTr = sky.mercury.isRetrograde
    ? 'Merkür Retrosu aktifken yeni sözleşme yerine mevcut taslağı iyileştirmek ve eksikleri kapatmak daha verimli olur'
    : sky.venus.isRetrograde
    ? 'Venüs Retrosu aktifken harcama ve ilişkilerde acele etmeden net değerlerine göre küçük bir düzenleme yap'
    : isWaxing
    ? `${sky.moonPhaseNameTr} (%${sky.moonIlluminationPct}) dönemindeyken bugün 15 dakikalık somut bir başlangıç hamlesi ivme kazandırır`
    : `${sky.moonPhaseNameTr} (%${sky.moonIlluminationPct}) dönemindeyken yarım kalan pürüzleri temizleyip sadeleşmek önünü açar`;

  const timingCueEn = sky.mercury.isRetrograde
    ? 'while Mercury is retrograde, refining an existing draft and double-checking details beats rushing into brand-new commitments'
    : sky.venus.isRetrograde
    ? 'while Venus is retrograde, a calm alignment check on priorities and spending pays off more than impulsive leaps'
    : isWaxing
    ? `during the ${sky.moonPhaseNameEn} (${sky.moonIlluminationPct}% lit), a focused 15-minute starting move builds strong momentum`
    : `during the ${sky.moonPhaseNameEn} (${sky.moonIlluminationPct}% lit), clearing half-finished loose ends frees up real clarity`;

  const stripOuterQuotes = (raw: string): string =>
    raw.trim().replace(/^[“”"'«»]+|[“”"'«»]+$/g, '').trim();

  if (lang === 'tr') {
    const aspectBadge = usedRisingAnchor
      ? `Yükselen ${anchorSignLabel} · Ay ${moonHouse}. Evde (${moonSignLabel})`
      : `${userSignLabel} · Ay ${moonHouse}. Evde (${moonSignLabel})`;

    const headline = isWaxing ? houseProfile.headlineWaxingTr : houseProfile.headlineWaningTr;
    const cleanGoalTitle = matchedGoal?.goalTitle ? stripOuterQuotes(matchedGoal.goalTitle) : '';
    const cleanStepTitle = activeStep?.title ? stripOuterQuotes(activeStep.title) : '';

    const goalSentence = matchedGoal && cleanGoalTitle
      ? ` Panondaki “${cleanGoalTitle}” (${catLabel}) hedefin bu dönem öne çıkıyor.`
      : ` Panonda ${catLabel} alanına yeni bir hedef fotoğrafı veya küçük bir adım eklemek için verimli bir gün.`;

    const jupSentence = ` Jüpiter ${jupiterSignLabel} burcunda ${jupiterHouse}. Evinde uzun vadeli gelişim alanını öne çıkarıyor.`;

    const body = `${houseProfile.insightTr}${goalSentence}${jupSentence} (${sky.moonPhaseNameTr}, %${sky.moonIlluminationPct} — ${sky.moonEnergyTr})`;

    let actionTip: string;
    let referencedStep: MonthlyActionStep | undefined;
    if (activeStep && cleanStepTitle && activeStep.category === luckyCategory) {
      referencedStep = activeStep;
      actionTip = `Ay ${moonHouse}. Evinde (${moonSignLabel} ${sky.moon.degreeInSign}°): Aylık Planındaki “${cleanStepTitle}” adımına bugün 15 dk ayır — ${timingCueTr}.`;
    } else if (cleanGoalTitle) {
      actionTip = `Ay ${moonHouse}. Evinde (${moonSignLabel} ${sky.moon.degreeInSign}°): Panondaki “${cleanGoalTitle}” hedefin için bugün tek bir somut adım at — ${timingCueTr}.`;
    } else if (activeStep && cleanStepTitle) {
      referencedStep = activeStep;
      actionTip = `Ay ${moonHouse}. Evinde (${moonSignLabel} ${sky.moon.degreeInSign}°): ${houseProfile.actionTr} Ayrıca Aylık Planındaki “${cleanStepTitle}” adımını ilerletebilirsin.`;
    } else {
      actionTip = `${houseProfile.actionTr} (${timingCueTr}.)`;
    }

    return {
      luckyCategory,
      alignmentScore,
      moonHouse,
      jupiterHouse,
      houseThemeLabel: houseProfile.nameTr,
      usedRisingAnchor,
      headline,
      body,
      actionTip,
      aspectBadge,
      retroNote,
      actionPlanStepId: referencedStep?.id,
      actionPlanStepTitle: referencedStep?.title,
      actionPlanStepCompleted: referencedStep?.completed,
      matchedGoalTitle: matchedGoal?.goalTitle,
    };
  }

  const aspectBadge = usedRisingAnchor
    ? `${anchorSignLabel} Rising · Moon in ${moonHouse}H (${moonSignLabel})`
    : `${userSignLabel} · Moon in ${moonHouse}H (${moonSignLabel})`;

  const headline = isWaxing ? houseProfile.headlineWaxingEn : houseProfile.headlineWaningEn;
  const cleanGoalTitle = matchedGoal?.goalTitle ? stripOuterQuotes(matchedGoal.goalTitle) : '';
  const cleanStepTitle = activeStep?.title ? stripOuterQuotes(activeStep.title) : '';

  const goalSentence = matchedGoal && cleanGoalTitle
    ? ` Your vision board goal “${cleanGoalTitle}” (${catLabel}) lines up directly with today’s transit.`
    : ` It’s a good day to check in on your ${catLabel} goals or pin a fresh photo for this life area.`;

  const jupSentence = ` Meanwhile, Jupiter in ${jupiterSignLabel} expands your ${jupiterHouse}H over the longer arc.`;

  const body = `${houseProfile.insightEn}${goalSentence}${jupSentence} (${sky.moonPhaseNameEn}, ${sky.moonIlluminationPct}% lit — ${sky.moonEnergyEn})`;

  let actionTip: string;
  let referencedStep: MonthlyActionStep | undefined;
  if (activeStep && cleanStepTitle && activeStep.category === luckyCategory) {
    referencedStep = activeStep;
    actionTip = `Moon in your ${moonHouse}H (${moonSignLabel} ${sky.moon.degreeInSign}°): Spend 15 minutes on your Monthly Plan step “${cleanStepTitle}” — ${timingCueEn}.`;
  } else if (cleanGoalTitle) {
    actionTip = `Moon in your ${moonHouse}H (${moonSignLabel} ${sky.moon.degreeInSign}°): Take one tangible step toward your board goal “${cleanGoalTitle}” — ${timingCueEn}.`;
  } else if (activeStep && cleanStepTitle) {
    referencedStep = activeStep;
    actionTip = `Moon in your ${moonHouse}H (${moonSignLabel} ${sky.moon.degreeInSign}°): ${houseProfile.actionEn} You can also advance “${cleanStepTitle}” in your Monthly Plan.`;
  } else {
    actionTip = `${houseProfile.actionEn} (${timingCueEn}.)`;
  }

  return {
    luckyCategory,
    alignmentScore,
    moonHouse,
    jupiterHouse,
    houseThemeLabel: houseProfile.nameEn,
    usedRisingAnchor,
    headline,
    body,
    actionTip,
    aspectBadge,
    retroNote,
    actionPlanStepId: referencedStep?.id,
    actionPlanStepTitle: referencedStep?.title,
    actionPlanStepCompleted: referencedStep?.completed,
    matchedGoalTitle: matchedGoal?.goalTitle,
  };
}
