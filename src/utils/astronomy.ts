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
  /** True when birth time was provided OR when the Sun stays in one sign all day (00:01–23:59) */
  sunReliable?: boolean;
  /** Present when birth time is missing and the Sun changes zodiac signs during that calendar day (cusp day) */
  sunSignsOfDay?: [ZodiacSignId, ZodiacSignId];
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

export interface PersonalizedGuidanceOptions {
  /** Board target year; steps from future/past years are NEVER suggested as today's task */
  boardYear?: number;
  plannerVersion?: 1 | 2;
  hasBirthTime?: boolean;
  natalMoonSign?: ZodiacSignId | null;
  moonReliable?: boolean;
}

export interface PersonalizedBoardGuidance {
  luckyCategory: GoalCategory;
  /** Symbolic harmony indicator (72..98) — strictly poetic/reflective, never a prediction */
  alignmentScore: number;
  moonHouse: number; // 1..12 real whole-sign transit house
  jupiterHouse: number; // 1..12 real whole-sign transit house
  houseThemeLabel: string; // e.g. "6. Ev · Beden, Ritüel & Günlük Denge"
  usedRisingAnchor: boolean;
  headline: string;
  body: string;
  actionTip: string;
  durationMinutes?: 5 | 10 | 15;
  focusItemId?: string;
  aspectBadge: string;
  retroNote?: string;
  actionPlanStepId?: string;
  actionPlanStepTitle?: string;
  actionPlanStepCompleted?: boolean;
  matchedGoalTitle?: string;
  /** Deterministic daily key (`astro-daily-YYYY-MM-DD`) preventing duplicate standalone completions */
  dailyStepKey: string;
  /** Short, natural step title saved when completing an independent astrological daily suggestion */
  dailyStepTitle: string;
  /** Calendar month (1..12) of this daily reading */
  dailyStepMonth: number;
  /** Calendar year (e.g. 2026) of this daily reading */
  dailyStepYear: number;
  /** True only when the active board year matches today's calendar year (prevents writing into wrong year) */
  canSaveToBoardPlan: boolean;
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

  let sunReliable = hasBirthTime;
  let sunSignsOfDay: [ZodiacSignId, ZodiacSignId] | undefined;
  let moonReliable = hasBirthTime;
  let moonSignsOfDay: [ZodiacSignId, ZodiacSignId] | undefined;
  if (!hasBirthTime) {
    const startUtc = localDateTimeToUtc(y, m, d, 0, 1, city.timeZone, city.utcOffsetHours).utcDate;
    const endUtc = localDateTimeToUtc(y, m, d, 23, 59, city.timeZone, city.utcOffsetHours).utcDate;
    const startTime = Astronomy.MakeTime(startUtc);
    const endTime = Astronomy.MakeTime(endUtc);

    const sunStart = lonToPlanetPosition(Astronomy.SunPosition(startTime).elon).sign;
    const sunEnd = lonToPlanetPosition(Astronomy.SunPosition(endTime).elon).sign;
    if (sunStart === sunEnd) {
      sunReliable = true;
    } else {
      sunReliable = false;
      sunSignsOfDay = [sunStart, sunEnd];
    }

    const moonStart = lonToPlanetPosition(Astronomy.EclipticGeoMoon(startTime).lon).sign;
    const moonEnd = lonToPlanetPosition(Astronomy.EclipticGeoMoon(endTime).lon).sign;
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
    sunReliable,
    sunSignsOfDay,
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

type MoonPhaseKey =
  | 'new_moon'
  | 'waxing_crescent'
  | 'first_quarter'
  | 'waxing_gibbous'
  | 'full_moon'
  | 'waning_gibbous'
  | 'last_quarter'
  | 'balsamic';

interface MoonPhaseProfile {
  key: MoonPhaseKey;
  nameTr: string;
  nameEn: string;
  energyTr: string;
  energyEn: string;
  /** Distinct traditional lunar-phase flavor woven into daily reflections */
  moodTr: string;
  moodEn: string;
  inviteTr: string;
  inviteEn: string;
}

const MOON_PHASE_PROFILES: Record<MoonPhaseKey, MoonPhaseProfile> = {
  new_moon: {
    key: 'new_moon',
    nameTr: 'Yeni Ay',
    nameEn: 'New Moon',
    energyTr: 'Sessiz bir niyet fısıldama ve taze bir sayfa açma zamanı.',
    energyEn: 'A quiet moment to whisper a fresh wish and welcome a clean page.',
    moodTr: 'Yeni Ay karanlığında henüz şekillenmemiş bir hayale sakin bir yer açmak iyi gelir',
    moodEn: 'under the quiet New Moon, holding gentle space for an unhurried wish feels natural',
    inviteTr: 'Yeni Ay eşiğindeyken bu hayalin sende uyandırdığı hissi tek bir cümleyle fısıldaman bile yeter',
    inviteEn: 'at the New Moon threshold, even one quiet sentence about how this dream feels is plenty',
  },
  waxing_crescent: {
    key: 'waxing_crescent',
    nameTr: 'Büyüyen Hilal',
    nameEn: 'Waxing Crescent',
    energyTr: 'Merakla ilk ufak kıvılcımı yakma ve hayaline göz kırpma dönemi.',
    energyEn: 'A tender spark of curiosity — a lovely time for a playful first peek.',
    moodTr: 'Büyüyen Hilal taze merakı uyandırır; büyük planlar yerine küçük bir keşif çok daha keyifli akar',
    moodEn: 'the Waxing Crescent awakens gentle curiosity, making a tiny peek far sweeter than a big plan',
    inviteTr: 'Büyüyen Hilal ışığında 5–10 dakikalık meraklı bir keşif hayalini hemen canlandırır',
    inviteEn: 'under the Waxing Crescent, a playful 5–10 minute peek brings your dream right to life',
  },
  first_quarter: {
    key: 'first_quarter',
    nameTr: 'İlk Dördün',
    nameEn: 'First Quarter',
    energyTr: 'Tereddüdü yumuşatıp içinden gelen ufak bir kıvılcımı seçme günü.',
    energyEn: 'Softening hesitation and choosing one small spark that feels alive.',
    moodTr: 'İlk Dördün canlı bir hareket enerjisi taşır; seni en çok gülümseten küçük dokunuşu seçmek kolaylaşır',
    moodEn: 'the First Quarter brings a lively spark, making it easier to pick one small touch that excites you',
    inviteTr: 'İlk Dördün canlılığında içine sinen ufak bir adımı hiç büyütmeden denemek iyi hissettirir',
    inviteEn: 'with First Quarter momentum, trying one light move without overthinking feels surprisingly good',
  },
  waxing_gibbous: {
    key: 'waxing_gibbous',
    nameTr: 'Büyüyen Ay',
    nameEn: 'Waxing Gibbous',
    energyTr: 'İncelikleri fark etme, detaylardan keyif alma ve hayalini ısıtma dönemi.',
    energyEn: 'Savoring little details, warming the mood, and letting anticipation grow.',
    moodTr: 'Büyüyen Ay dolunaya yaklaşırken küçük detayları fark etmek ve hayalini biraz daha yakından hissetmek keyif verir',
    moodEn: 'as the Waxing Gibbous nears fullness, savoring fine details brings your vision closer',
    inviteTr: 'Büyüyen Ay altında hayaline seni gülümseten minik bir detay eklemek güzel bir keyif olur',
    inviteEn: 'under the Waxing Gibbous, adding one detail you genuinely love feels deeply satisfying',
  },
  full_moon: {
    key: 'full_moon',
    nameTr: 'Dolunay',
    nameEn: 'Full Moon',
    energyTr: 'Kalbinde parlayanı görme, duygularını fark etme ve gerginliği bırakma zamanı.',
    energyEn: 'Bright emotional clarity — noticing what glows in your heart and softening tension.',
    moodTr: 'Dolunay ışığı kalbinde neyin gerçekten parladığını görünür kılar; acele etmeden fark etmek bile şifa verir',
    moodEn: 'the Full Moon illuminates what truly glows in your heart, inviting appreciation over urgency',
    inviteTr: 'Dolunay ışığında bugüne kadar içinden geçen güzellikleri fark edip kendine teşekkür et',
    inviteEn: 'in the glow of the Full Moon, pause to appreciate what already feels alive in your story',
  },
  waning_gibbous: {
    key: 'waning_gibbous',
    nameTr: 'Küçülen Ay',
    nameEn: 'Waning Gibbous',
    energyTr: 'Şükran, sıcak paylaşımlar ve yaşadıklarını keyifle sindirme dönemi.',
    energyEn: 'Warm gratitude, sharing stories, and savoring what already feels rich.',
    moodTr: 'Küçülen Ay paylaşma ve sindirme atmosferi getirir; küçük bir sohbet ya da şükran anı kalbi yumuşatır',
    moodEn: 'the Waning Gibbous carries an unhurried warmth for gratitude, stories, and quiet reflection',
    inviteTr: 'Küçülen Ay sakinliğinde sevdiğin bir anıyı ya da ilhamı güvendiğin biriyle paylaşabilirsin',
    inviteEn: 'in the calm of the Waning Gibbous, sharing a warm inspiration or memory feels effortless',
  },
  last_quarter: {
    key: 'last_quarter',
    nameTr: 'Son Dördün',
    nameEn: 'Last Quarter',
    energyTr: 'Hafifleme, gereksiz beklentileri bırakma ve kendine nefes alanı açma penceresi.',
    energyEn: 'Lightening up, releasing heavy expectations, and creating breathing room.',
    moodTr: 'Son Dördün üzerine yapışan gereksiz aceleyi bırakıp yalnızca sana iyi gelenlere yer açmanı fısıldar',
    moodEn: 'the Last Quarter gently invites you to set down pressure and keep only what feels true',
    inviteTr: 'Son Dördün hafifliğinde seni yoran bir beklentiyi kenara bırakıp kendine ferah bir an aç',
    inviteEn: 'with Last Quarter lightness, set down one heavy expectation and give yourself breathing room',
  },
  balsamic: {
    key: 'balsamic',
    nameTr: 'Balzamik Ay',
    nameEn: 'Balsamic Moon',
    energyTr: 'Yumuşak dinlenme, hayal kurma ve yeni döngü öncesi dinginleşme günü.',
    energyEn: 'Soft rest, daydreaming, and quiet stillness before a fresh cycle begins.',
    moodTr: 'Balzamik Ay en dingin ve düşsel evredir; bir şey başarmaya çalışmadan yalnızca hayal kurmak bile değerlidir',
    moodEn: 'the Balsamic Moon is the softest, most poetic phase — daydreaming without effort is enough',
    inviteTr: 'Balzamik Ay dinginliğinde hiçbir şeyi zorlamadan birkaç dakika sessizce hayalini izle',
    inviteEn: 'in Balsamic stillness, let yourself simply rest and gaze at your dream for a few quiet minutes',
  },
};

function getMoonPhaseProfile(deg: number): MoonPhaseProfile {
  const norm = ((deg % 360) + 360) % 360;
  if (norm < 22.5 || norm >= 337.5) return MOON_PHASE_PROFILES.new_moon;
  if (norm < 67.5) return MOON_PHASE_PROFILES.waxing_crescent;
  if (norm < 112.5) return MOON_PHASE_PROFILES.first_quarter;
  if (norm < 157.5) return MOON_PHASE_PROFILES.waxing_gibbous;
  if (norm < 202.5) return MOON_PHASE_PROFILES.full_moon;
  if (norm < 247.5) return MOON_PHASE_PROFILES.waning_gibbous;
  if (norm < 292.5) return MOON_PHASE_PROFILES.last_quarter;
  return MOON_PHASE_PROFILES.balsamic;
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
  const phaseInfo = getMoonPhaseProfile(phaseDeg);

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
 * Traditional Western Astrology Zodiac Library (12 signs):
 * Each sign carries its own elemental/modal voice for Sun identity, Rising lens,
 * transiting Moon atmosphere, and retrograde coloring.
 */
interface ZodiacSignVoice {
  sunToneTr: string;
  sunToneEn: string;
  risingLensTr: string;
  risingLensEn: string;
  moonMoodTr: string;
  moonMoodEn: string;
  retroFlavorTr: string;
  retroFlavorEn: string;
}

const ZODIAC_SIGN_VOICE: Record<ZodiacSignId, ZodiacSignVoice> = {
  aries: {
    sunToneTr: 'Koç burcunun doğal kıvılcımı, bugün uzun uzun düşünmek yerine heyecan duyduğun şeye doğrudan yaklaşmanı kolaylaştırır.',
    sunToneEn: 'Your Aries spark prefers direct warmth over overthinking — leaning toward what genuinely excites you feels effortless today.',
    risingLensTr: 'Yükselen Koç duruşunla günün temposu canlı, samimi ve ilk adımı sevdiren bir tonda akıyor.',
    risingLensEn: 'Through your Aries Rising lens, the day carries a crisp, candid energy that loves fresh sparks.',
    moonMoodTr: 'canlı, doğrudan ve heves uyandıran bir kıpırtı',
    moonMoodEn: 'a bright, spirited pulse of enthusiasm',
    retroFlavorTr: 'Koç burcunun sabırsız ateşini yumuşatıp ilk hevesini tazelemeni',
    retroFlavorEn: 'softening Aries impatience so your original spark can breathe again',
  },
  taurus: {
    sunToneTr: 'Boğa burcunun sakin ve duyusal ritmi, bugün hayallerine acele etmeden dokunup keyif almanı destekler.',
    sunToneEn: 'Your Taurus steadiness invites you to savor your dreams slowly through comfort, texture, and calm.',
    risingLensTr: 'Yükselen Boğa merceğinle gün; huzurlu, estetik ve telaşsız bir akış sunuyor.',
    risingLensEn: 'Through your Taurus Rising lens, today unfolds with sensory warmth and unhurried grace.',
    moonMoodTr: 'sakin, duyusal ve insana güven veren bir dinginlik',
    moonMoodEn: 'a calm, tactile sense of comfort and steadiness',
    retroFlavorTr: 'Boğa’nın değer ve keyif anlayışını tazeleyip gerçekten içine sineni seçmeni',
    retroFlavorEn: 'revisiting Taurus pleasures and noticing what truly feels rich and lasting',
  },
  gemini: {
    sunToneTr: 'İkizler burcunun meraklı zihni, bugün küçük bir okuma ya da sohbetle hayaline yeni bir pencere açabilir.',
    sunToneEn: 'Your Gemini curiosity lights up today — a brief read, note, or playful chat can open a fresh angle on a dream.',
    risingLensTr: 'Yükselen İkizler bakışınla gün; hafif, konuşkan ve ilham kıvılcımlarıyla dolu hissettiriyor.',
    risingLensEn: 'Through your Gemini Rising lens, the atmosphere feels breezy, curious, and full of little sparks.',
    moonMoodTr: 'hafif, meraklı ve fikirler arasında gezen bir canlılık',
    moonMoodEn: 'a light, curious breeze of fresh ideas and stories',
    retroFlavorTr: 'İkizler’in hızlı fikir akışında yarım kalmış güzel bir düşünceyi yeniden yakalamanı',
    retroFlavorEn: 'catching a half-finished Gemini thought or conversation that still holds magic',
  },
  cancer: {
    sunToneTr: 'Yengeç burcunun içten sezgisi, bugün hangi hayalin kalbine gerçekten iyi geldiğini zahmetsizce ayırt eder.',
    sunToneEn: 'Your Cancer intuition gently senses which dreams truly feel like home to your heart today.',
    risingLensTr: 'Yükselen Yengeç duyarlılığınla gün; koruyucu, yumuşak ve kalpten bağlara açık akıyor.',
    risingLensEn: 'Through your Cancer Rising lens, the day invites tenderness, warmth, and emotional ease.',
    moonMoodTr: 'yumuşak, içten ve sıcak bir aidiyet hissi',
    moonMoodEn: 'a tender, nostalgic warmth that feels close to home',
    retroFlavorTr: 'Yengeç’in duygusal hafızasından kalbini ısıtan eski bir özlemi hatırlamanı',
    retroFlavorEn: 'remembering a heartfelt Cancer wish or comforting ritual from earlier seasons',
  },
  leo: {
    sunToneTr: 'Aslan burcunun sıcak yaratıcılığı, bugün hayallerini sadece izlemek değil keyifle parlatmak ister.',
    sunToneEn: 'Your Leo warmth wants to bring a little sunshine and personal flair into the dreams you love most.',
    risingLensTr: 'Yükselen Aslan ışığınla gün; cömert, neşeli ve kendini ifade etmeye davetkâr hissettiriyor.',
    risingLensEn: 'Through your Leo Rising lens, today glows with creative generosity and playful self-expression.',
    moonMoodTr: 'sıcak, neşeli ve kalpten gelen bir parıltı',
    moonMoodEn: 'a sunny, expressive glow of creative joy',
    retroFlavorTr: 'Aslan’ın kalpten gelen tutkusunu dış alkıştan bağımsız yeniden sevmeni',
    retroFlavorEn: 'rekindling Leo joy purely for your own delight, independent of applause',
  },
  virgo: {
    sunToneTr: 'Başak burcunun zarif dikkati, bugün büyük hamleler yerine küçük bir detayı güzelleştirerek huzur bulur.',
    sunToneEn: 'Your Virgo eye finds quiet joy in refining one small detail rather than forcing a grand gesture.',
    risingLensTr: 'Yükselen Başak sadeleşmesiyle gün; berrak, özenli ve zihni ferahlatan bir tonda ilerliyor.',
    risingLensEn: 'Through your Virgo Rising lens, the day brings calm clarity and gentle, thoughtful care.',
    moonMoodTr: 'berrak, sade ve özenli bir dinginlik',
    moonMoodEn: 'a clear, thoughtful calm that delights in small details',
    retroFlavorTr: 'Başak’ın mükemmeliyetçi sesini kısıp sevdiğin bir detayı keyifle düzenlemeni',
    retroFlavorEn: 'quieting Virgo perfectionism so you can tend to one small craft with ease',
  },
  libra: {
    sunToneTr: 'Terazi burcunun estetik zarafeti, bugün gözüne ve ruhuna iyi gelen uyumlu ilhamlarla beslenir.',
    sunToneEn: 'Your Libra grace thrives on beauty, balance, and inspirations that feel visually and emotionally harmonious.',
    risingLensTr: 'Yükselen Terazi zarafetinle gün; dengeli, estetik ve keyifli paylaşımlara açık akıyor.',
    risingLensEn: 'Through your Libra Rising lens, today flows with aesthetic harmony and warm connection.',
    moonMoodTr: 'zarif, dengeli ve göze hoş gelen bir uyum',
    moonMoodEn: 'an artful, graceful sense of harmony and ease',
    retroFlavorTr: 'Terazi’nin denge arayışında başkalarını memnun etmek yerine kendi zevkini dinlemeni',
    retroFlavorEn: 'reconnecting with your own Libra taste and harmony rather than pleasing everyone else',
  },
  scorpio: {
    sunToneTr: 'Akrep burcunun derin sezgisi, bugün yüzeysel hevesler yerine ruhuna gerçekten dokunan hayallere yönelir.',
    sunToneEn: 'Your Scorpio depth naturally gravitates toward the dreams that genuinely move you beneath the surface.',
    risingLensTr: 'Yükselen Akrep odağınla gün; samimi, derin ve sessiz bir çekim gücü taşıyor.',
    risingLensEn: 'Through your Scorpio Rising lens, the day carries quiet magnetism and heartfelt focus.',
    moonMoodTr: 'derin, samimi ve duyguları berraklaştıran bir yoğunluk',
    moonMoodEn: 'a deep, soulful stillness that clarifies true desire',
    retroFlavorTr: 'Akrep’in derin sularında uzun süredir içinde taşıdığın samimi bir arzuyu fark etmeni',
    retroFlavorEn: 'honoring a quiet, deeply felt Scorpio longing that has been ripening beneath the surface',
  },
  sagittarius: {
    sunToneTr: 'Yay burcunun geniş ufku, bugün hayallerine biraz daha özgürlük, keşif ve umutla bakmanı sağlar.',
    sunToneEn: 'Your Sagittarius spirit widens the horizon today, greeting your dreams with optimism and room to roam.',
    risingLensTr: 'Yükselen Yay enerjinle gün; ferah, meraklı ve yeni hikayelere açık bir atmosfer kuruyor.',
    risingLensEn: 'Through your Sagittarius Rising lens, today feels spacious, adventurous, and hopeful.',
    moonMoodTr: 'ferah, umutlu ve uzaklara gülümseyen bir keşif hissi',
    moonMoodEn: 'an open-sky feeling of optimism and wanderlust',
    retroFlavorTr: 'Yay’ın büyük vizyonunda sana gerçekten anlam ve neşe katan hikayeyi yeniden hatırlamanı',
    retroFlavorEn: 'revisiting a big Sagittarius vision to reconnect with the meaning that makes it joyful',
  },
  capricorn: {
    sunToneTr: 'Oğlak burcunun sakin olgunluğu, bugün acele etmeden ama kalıcı bir yakınlıkla hayallerini sahiplenir.',
    sunToneEn: 'Your Capricorn poise reminds you that lasting dreams grow best through calm, unhurried care.',
    risingLensTr: 'Yükselen Oğlak duruşunla gün; ağırbaşlı, güvenli ve zamansız bir sakinlik sunuyor.',
    risingLensEn: 'Through your Capricorn Rising lens, the day feels grounded, composed, and quietly reassuring.',
    moonMoodTr: 'sakin, ağırbaşlı ve insana güven veren bir sağlamlık',
    moonMoodEn: 'a composed, grounding steadiness that calms the mind',
    retroFlavorTr: 'Oğlak’ın sorumluluk yükünü hafifletip uzun vadeli hayallerine yeniden sevgiyle bakmanı',
    retroFlavorEn: 'easing Capricorn pressure so your long-term dreams feel inspiring rather than heavy',
  },
  aquarius: {
    sunToneTr: 'Kova burcunun özgün hayal gücü, bugün kalıpların dışına çıkıp sadece sana benzeyen ilhamları sever.',
    sunToneEn: 'Your Aquarius originality loves dreams that feel unmistakably yours — free from anyone else’s template.',
    risingLensTr: 'Yükselen Kova ferahlığınla gün; taze, bağımsız ve yaratıcı fikirlere açık hissettiriyor.',
    risingLensEn: 'Through your Aquarius Rising lens, today carries fresh air, independence, and inventive calm.',
    moonMoodTr: 'ferah, özgün ve zihni açan taze bir hava',
    moonMoodEn: 'a refreshing, original breeze that opens new perspectives',
    retroFlavorTr: 'Kova’nın geleceğe dönük fikirlerinden kalbine en yakın olan özgün hayali tazelemeni',
    retroFlavorEn: 'revisiting an original Aquarius idea or community wish that still lights up your mind',
  },
  pisces: {
    sunToneTr: 'Balık burcunun şiirsel hayal gücü, bugün hayallerini zorlamadan, yumuşak bir akışla kalbinde canlandırır.',
    sunToneEn: 'Your Pisces imagination lets dreams bloom softly today through music, mood, and gentle daydreaming.',
    risingLensTr: 'Yükselen Balık yumuşaklığınla gün; düşsel, dingin ve sezgisel bir zarafetle akıyor.',
    risingLensEn: 'Through your Pisces Rising lens, the day unfolds with poetic softness and quiet intuition.',
    moonMoodTr: 'düşsel, yumuşak ve sezgileri besleyen bir dinginlik',
    moonMoodEn: 'a poetic, dreamy calm tuned to subtle inspiration',
    retroFlavorTr: 'Balık’ın düşsel dünyasında eski bir ilhamı, şarkıyı ya da sessiz hayali yeniden uyandırmanı',
    retroFlavorEn: 'reawakening a poetic Pisces daydream, song, or artistic spark from within',
  },
};

/**
 * Traditional Whole-Sign Astrological Houses (1..12).
 * Warm, emotionally resonant, low-pressure MINE copy — zero financial guilt or corporate PM tone.
 */
interface HouseTransitProfile {
  category: GoalCategory;
  nameTr: string;
  nameEn: string;
  shortThemeTr: string;
  shortThemeEn: string;
  headlineWaxingTr: string;
  headlineWaningTr: string;
  headlineWaxingEn: string;
  headlineWaningEn: string;
  insightTr: string;
  insightEn: string;
  durationMinutes?: 5 | 10 | 15;
  gentleInviteTr: string;
  gentleInviteEn: string;
  jupiterGiftTr: string;
  jupiterGiftEn: string;
  retroHouseFocusTr: string;
  retroHouseFocusEn: string;
}

const HOUSE_PROFILES: Record<number, HouseTransitProfile> = {
  1: {
    category: 'growth',
    nameTr: '1. Ev · Kişisel Işık & Kendin Olma',
    nameEn: '1st House · Presence & Self-Expression',
    shortThemeTr: 'kişisel duruş ve kendin olma alanın',
    shortThemeEn: 'your personal presence and sense of self',
    headlineWaxingTr: 'Kendi renginle parlamak ve iç sesine yakın olmak için güzel bir gün',
    headlineWaningTr: 'Kendi ritmine yaslanıp sadeleşmek sana iyi gelecek',
    headlineWaxingEn: 'A bright day to feel at ease in your own light and intuition',
    headlineWaningEn: 'Lean back into your own quiet rhythm and let yourself breathe',
    insightTr: '1. Ev teması seni başkalarının beklentilerinden uzaklaştırıp kendi hissiyatına yaklaştırır; bugün sadece sana iyi gelen bir detayı seçmek bile enerjiyi tazeler.',
    insightEn: '1st House energy brings you gently home to yourself — choosing even one small thing purely because it feels like you refreshes your whole mood.',
    durationMinutes: 10,
    gentleInviteTr: 'Bugün 10 dakikanı yalnızca kendi tarzına, sevdiğin bir müziğe ya da içinden gelen küçük bir hayale ayır.',
    gentleInviteEn: 'Give yourself 10 unhurried minutes today for your own style, a favorite song, or a dream that feels unmistakably yours.',
    jupiterGiftTr: 'Jüpiter’in 1. Evindeki geçişi özgüvenini ve hayata açık bakışını sakin bir genişlemeyle besliyor.',
    jupiterGiftEn: 'Jupiter in your 1st House quietly expands your self-trust and warmth toward new chapters.',
    retroHouseFocusTr: 'kendini nasıl görmek ve hissetmek istediğini yumuşakça hatırlamanı',
    retroHouseFocusEn: 'gently remembering how you love to show up and feel in your own skin',
  },
  2: {
    category: 'finance',
    nameTr: '2. Ev · Özdeğer, Konfor & Bolluk Hissi',
    nameEn: '2nd House · Self-Worth, Comfort & Abundance',
    shortThemeTr: 'özdeğer ve keyifli konfor alanın',
    shortThemeEn: 'your sense of worth, comfort, and ease',
    headlineWaxingTr: 'Hayatındaki konfor, güzellik ve bolluk hissini besleme günü',
    headlineWaningTr: 'Gerçekten değer verdiğin küçük şeylerin tadını çıkarma zamanı',
    headlineWaxingEn: 'A grounded day to savor beauty, comfort, and quiet abundance',
    headlineWaningEn: 'Notice the simple comforts that already make your life feel rich',
    insightTr: 'Geleneksel astrolojide 2. Ev yalnızca rakamları değil, özdeğeri ve hayatın duyusal tadını anlatır; bugün bir şeye sahip olma baskısı kurmadan seni gerçekten mutlu eden dokuları fark et.',
    insightEn: 'Traditionally, the 2nd House speaks to self-worth and sensory enjoyment as much as resources — today favors savoring quality and ease without any money pressure.',
    durationMinutes: 5,
    gentleInviteTr: '5 dakikanı ayırıp hayatına konfor ya da güzellik katan bir detayı sevgiyle fark et veya hayalindeki bir objenin estetiğine keyifle göz at.',
    gentleInviteEn: 'Take 5 relaxed minutes to savor one everyday comfort or admire the beauty of something you’d love to welcome someday.',
    jupiterGiftTr: 'Jüpiter’in 2. Evdeki varlığı özdeğer duygunu ve yaşam kalitene duyduğun güveni büyütüyor.',
    jupiterGiftEn: 'Jupiter in your 2nd House nurtures a calmer sense of self-worth and quiet material ease.',
    retroHouseFocusTr: 'sana gerçekten huzur ve değer hissi veren şeyleri ayırt etmeni',
    retroHouseFocusEn: 'noticing what genuinely brings you comfort and worth rather than mere noise',
  },
  3: {
    category: 'growth',
    nameTr: '3. Ev · Merak, Sohbet & Yeni Fikirler',
    nameEn: '3rd House · Curiosity, Stories & Ideas',
    shortThemeTr: 'merak, kelimeler ve fikir akışın',
    shortThemeEn: 'your curiosity, words, and everyday inspiration',
    headlineWaxingTr: 'Merakın uyanıyor: küçük bir fikir ya da sohbet gününü aydınlatabilir',
    headlineWaningTr: 'Zihnini dinlendirip hoşuna giden tek bir hikayeye kulak verme zamanı',
    headlineWaxingEn: 'Curiosity sparkles: a brief story, note, or conversation can brighten your day',
    headlineWaningEn: 'Give your mind quiet space and linger with one inspiring idea',
    insightTr: '3. Ev günlük merakın, kısa yazıların ve sıcak sohbetlerin evidir; bugün kendini uzun çalışmalara zorlamak yerine ilham veren küçük bir keşfe açık ol.',
    insightEn: 'The 3rd House governs curiosity, words, and lively connection — today shines brightest through light exploration rather than heavy study.',
    durationMinutes: 10,
    gentleInviteTr: '10 dakikanı ayırıp merak ettiğin bir konuda kısa bir yazı oku, bir sesli not bırak ya da aklından geçen bir kişiye sıcak bir mesaj at.',
    gentleInviteEn: 'Spend 10 light minutes reading something intriguing, jotting a quick note, or texting someone who came to mind.',
    jupiterGiftTr: 'Jüpiter’in 3. Evdeki geçişi öğrenme neşeni, ifade özgürlüğünü ve yeni ilham kanallarını genişletiyor.',
    jupiterGiftEn: 'Jupiter in your 3rd House expands your curiosity, expressive voice, and joyful learning.',
    retroHouseFocusTr: 'yarım kalmış bir notu, kitabı ya da eski bir sohbeti keyifle hatırlamanı',
    retroHouseFocusEn: 'revisiting an unfinished note, book, or warm conversation from earlier',
  },
  4: {
    category: 'love',
    nameTr: '4. Ev · Yuva, Kökler & İçsel Sıcaklık',
    nameEn: '4th House · Home, Roots & Inner Sanctuary',
    shortThemeTr: 'yuva, kökler ve içsel huzur alanın',
    shortThemeEn: 'your home sanctuary, roots, and emotional warmth',
    headlineWaxingTr: 'Evinin atmosferini ve içsel huzurunu ısıtmak için güzel bir gün',
    headlineWaningTr: 'Dış dünyanın hızını kısıp kendi sıcak köşende dinlenme zamanı',
    headlineWaxingEn: 'A tender day to warm your living space and nourish inner calm',
    headlineWaningEn: 'Turn down the outside noise and rest in what feels like home',
    insightTr: '4. Ev kalbinin en güvende hissettiği alanı ve yaşam mekanının ruhunu anlatır; bugün bir odayı baştan yaratmak değil, küçük bir ışık ya da huzur dokunuşu eklemek bile yeter.',
    insightEn: 'The 4th House holds your emotional roots and sanctuary — even a tiny touch of light, warmth, or stillness makes your space feel renewed today.',
    gentleInviteTr: 'Sevdiğin bir içeceği hazırla, evinde gözüne güzel gelen bir köşeye küçük bir dokunuş yap ya da ailenden birinin sesini duy.',
    gentleInviteEn: 'Make a warm drink, add one tiny cozy touch to a favorite corner, or share a gentle check-in with someone who feels like home.',
    jupiterGiftTr: 'Jüpiter’in 4. Evdeki konumu yaşam alanında ferahlık ve kalbinde daha derin bir güven duygusu büyütüyor.',
    jupiterGiftEn: 'Jupiter in your 4th House gently widens your sense of belonging, sanctuary, and warmth at home.',
    retroHouseFocusTr: 'kendini en huzurlu hissettiğin atmosferi ve köklerindeki sıcaklığı hatırlamanı',
    retroHouseFocusEn: 'reconnecting with the atmosphere, memories, and rhythms that make you feel truly safe',
  },
  5: {
    category: 'love',
    nameTr: '5. Ev · Yaratıcılık, Romantizm & Keyif',
    nameEn: '5th House · Creativity, Romance & Delight',
    shortThemeTr: 'yaratıcılık, oyun ve kalpten gelen keyif alanın',
    shortThemeEn: 'your creativity, romance, and playful joy',
    headlineWaxingTr: 'Yaratıcı kıvılcım, oyun ve kalpten gelen neşe bugün ön planda',
    headlineWaningTr: 'Sırf sevdiğin için yaptığın küçük keyifleri hatırlama günü',
    headlineWaxingEn: 'Playful creativity, romance, and simple delight take center stage',
    headlineWaningEn: 'Reconnect with the small pleasures you enjoy purely for their own sake',
    insightTr: '5. Ev sanatın, aşkın ve sonuç beklemeden üretmenin evidir; bugün mükemmel olmaya çalışmadan yalnızca kalbini kıpırdatan bir şeye zaman ayır.',
    insightEn: 'The 5th House celebrates art, affection, and pure play — today blossoms when you follow delight without measuring results.',
    durationMinutes: 15,
    gentleInviteTr: '15 dakikanı yalnızca keyif için ayır: hoşuna giden renkleri incele, bir şey karala ya da kalbine yakın birine küçük bir gülümseme gönder.',
    gentleInviteEn: 'Spend 15 minutes purely for pleasure — browse art you adore, doodle freely, or send an affectionate note.',
    jupiterGiftTr: 'Jüpiter’in 5. Evdeki geçişi yaratıcı cesaretini, romantik sıcaklığı ve yaşam sevincini besliyor.',
    jupiterGiftEn: 'Jupiter in your 5th House brings generous warmth to your creative spirit, romance, and joy.',
    retroHouseFocusTr: 'eskiden çok sevdiğin bir hobiyi, şarkıyı ya da romantik bir kıvılcımı yeniden hatırlamanı',
    retroHouseFocusEn: 'rediscovering an old creative pastime, song, or playful spark you used to adore',
  },
  6: {
    category: 'wellness',
    nameTr: '6. Ev · Beden, Ritüel & Günlük Denge',
    nameEn: '6th House · Body, Rituals & Everyday Ease',
    shortThemeTr: 'beden ritmin ve günlük huzur alanın',
    shortThemeEn: 'your bodily rhythm and gentle daily rituals',
    headlineWaxingTr: 'Bedenine nazik davranıp gününe yumuşak bir ritim katma zamanı',
    headlineWaningTr: 'Seni yoran küçük telaşları bırakıp nefesini tazeleme günü',
    headlineWaxingEn: 'A soothing day to tend your body and invite an easy daily rhythm',
    headlineWaningEn: 'Release small daily frictions and let your body settle into ease',
    insightTr: '6. Ev gündelik yaşamın şifalı küçük ritüellerini anlatır; katı kurallar yerine bedeninin bugün neye ihtiyaç duyduğunu dinlemek sana en çok iyi geleni gösterir.',
    insightEn: 'The 6th House honors the quiet magic of everyday care — listening gently to what your body craves works far better than strict rules.',
    durationMinutes: 10,
    gentleInviteTr: 'Bugün 10 dakikalık yavaş bir yürüyüş, hafif bir esneme ya da ekranı bırakıp içtiğin bir bardak suyla bedenine teşekkür et.',
    gentleInviteEn: 'Offer your body a gentle 10-minute walk, an unhurried stretch, or a quiet cup of tea away from screens.',
    jupiterGiftTr: 'Jüpiter’in 6. Evdeki konumu günlük yaşamında daha ferah, iyileştirici ve sürdürülebilir bir ritim kurmanı destekliyor.',
    jupiterGiftEn: 'Jupiter in your 6th House brings warmth and breathing room to your daily wellbeing and habits.',
    retroHouseFocusTr: 'seni gerçekten dinlendiren küçük günlük ritüellere yeniden dönmeni',
    retroHouseFocusEn: 'returning to the simple everyday habits that genuinely restore your energy',
  },
  7: {
    category: 'love',
    nameTr: '7. Ev · Yakın Bağlar, Aşk & Aynalanma',
    nameEn: '7th House · Connection, Love & Harmony',
    shortThemeTr: 'ikili bağların ve kalpten paylaşımların',
    shortThemeEn: 'your close bonds and heartfelt companionship',
    headlineWaxingTr: 'Sıcak bir sohbet ve kalpten bağlar kurmak için uyumlu bir atmosfer',
    headlineWaningTr: 'Yakın ilişkilerinde yumuşak bir dinleme ve anlayış penceresi',
    headlineWaxingEn: 'A warm atmosphere for meaningful connection and shared moments',
    headlineWaningEn: 'Gentle listening and heartfelt clarity soften your closest ties today',
    insightTr: '7. Ev birebir ilişkilerin, zarif karşılaşmaların ve birlikte olma hissinin evidir; bugün tek başına her şeyi düşünmek yerine sevdiğin biriyle fikir ya da duygu paylaşmak ruhunu hafifletir.',
    insightEn: 'The 7th House illuminates companionship, tenderness, and shared stories — letting someone close into your world feels especially nourishing today.',
    gentleInviteTr: 'Değer verdiğin birine halini hatırını soran içten bir mesaj yaz ya da birlikte keyif alacağınız küçük bir an hayal et.',
    gentleInviteEn: 'Send a thoughtful note to someone dear or daydream about a simple, lovely moment you’d enjoy sharing.',
    jupiterGiftTr: 'Jüpiter’in 7. Evdeki geçişi ilişkilerinde cömertlik, sıcaklık ve destekleyici karşılaşmaları çoğaltıyor.',
    jupiterGiftEn: 'Jupiter in your 7th House invites generosity, warmth, and uplifting companionship into your life.',
    retroHouseFocusTr: 'yakın bağlarında özlediğin sıcaklığı ve samimi iletişimi yeniden fark etmeni',
    retroHouseFocusEn: 'noticing the warmth, reciprocity, and honest tenderness you cherish most in close bonds',
  },
  8: {
    category: 'finance',
    nameTr: '8. Ev · Derinlik, Güven & İçsel Yenilenme',
    nameEn: '8th House · Depth, Trust & Quiet Renewal',
    shortThemeTr: 'derin güven ve içsel yenilenme alanın',
    shortThemeEn: 'your deeper trust and quiet inner renewal',
    headlineWaxingTr: 'Yüzeyin altındaki gerçek arzularını ve içsel gücünü hissetme günü',
    headlineWaningTr: 'Artık sana ağır gelen eski bir düşünceyi nazikçe bırakma zamanı',
    headlineWaxingEn: 'A soulful day to sense what truly matters beneath the surface',
    headlineWaningEn: 'Gently set down an old weight that no longer belongs in your story',
    insightTr: 'Geleneksel astrolojide 8. Ev derin dönüşüm, paylaşılan güven ve kabuk yenileme alanıdır; bugün büyük kararlar almak yerine içindeki sezgisel berraklığa kulak vermek iyi gelir.',
    insightEn: 'Traditionally, the 8th House speaks to quiet renewal and deeper trust — today favors honest inner clarity over rushing into big decisions.',
    durationMinutes: 5,
    gentleInviteTr: '5 dakika sessiz kalıp artık taşımak istemediğin bir endişeyi kağıda yaz ve kenara bırak; kendine biraz güven alanı aç.',
    gentleInviteEn: 'Take 5 quiet minutes to jot down one worry you’re ready to release, making space for calmer trust.',
    jupiterGiftTr: 'Jüpiter’in 8. Evdeki varlığı içsel dayanıklılığını ve paylaşarak büyüme duygunu sessizce güçlendiriyor.',
    jupiterGiftEn: 'Jupiter in your 8th House quietly deepens your resilience, emotional trust, and sense of support.',
    retroHouseFocusTr: 'içinde sessizce olgunlaşan bir dönüşümü aceleye getirmeden anlamanı',
    retroHouseFocusEn: 'giving a quiet inner shift the patience it needs without rushing for answers',
  },
  9: {
    category: 'travel',
    nameTr: '9. Ev · Uzak Rotalar, Ufuk & İlham',
    nameEn: '9th House · Horizons, Travel & Wonder',
    shortThemeTr: 'seyahat, keşif ve geniş ufuklar alanın',
    shortThemeEn: 'your travel dreams, wonder, and wide horizons',
    headlineWaxingTr: 'Uzak şehirler, yeni kültürler ve geniş ufuklar ruhunu çağırıyor',
    headlineWaningTr: 'Hayata biraz daha yukarıdan bakıp umudunu tazeleme günü',
    headlineWaxingEn: 'Distant places, fresh stories, and open horizons call to your imagination',
    headlineWaningEn: 'Zoom out gently and let a wider perspective refresh your spirit',
    insightTr: '9. Ev yolculukların, yeni bakış açılarının ve merakla genişleyen yaşam felsefesinin evidir; bugün ufak bir harita gezintisi ya da yeni bir kültür hikayesi bile ufkunu ferahlatır.',
    insightEn: 'The 9th House belongs to journeys, wonder, and expansive perspective — even a 10-minute virtual wander through a distant street lifts the heart.',
    durationMinutes: 10,
    gentleInviteTr: '10 dakikanı ayırıp görmek istediğin bir şehrin sokak fotoğraflarına, müziğine ya da kısa bir seyahat hikayesine göz at.',
    gentleInviteEn: 'Take 10 minutes to wander through photos, music, or a short travel story from a place you’d love to visit.',
    jupiterGiftTr: 'Jüpiter’in kendi doğal alanı olan 9. Evdeki geçişi keşif neşeni, özgürlük hissini ve büyük hayallerini parlatıyor.',
    jupiterGiftEn: 'Jupiter feels right at home in your 9th House, brightening your wanderlust, optimism, and big-picture dreams.',
    retroHouseFocusTr: 'uzun zamandır aklında olan bir rota ya da merak ettiğin bir hikayeye yeniden göz atmanı',
    retroHouseFocusEn: 'revisiting a place, book, or inspiring horizon that has been calling to you for a while',
  },
  10: {
    category: 'career',
    nameTr: '10. Ev · Emek, Görünürlük & Gurur',
    nameEn: '10th House · Craft, Calling & Quiet Pride',
    shortThemeTr: 'üretim, yön ve görünürlük alanın',
    shortThemeEn: 'your craft, calling, and quiet sense of pride',
    headlineWaxingTr: 'Ortaya koymak istediğin hikaye ve emeğin bugün daha berrak görünüyor',
    headlineWaningTr: 'Şimdiye kadar yürüdüğün yolu takdir edip yönünü yumuşakça hissetme günü',
    headlineWaxingEn: 'Your craft and the story you want to share with the world shine brighter today',
    headlineWaningEn: 'Pause to appreciate how far you’ve come and sense your next chapter calmly',
    insightTr: '10. Ev dünyada bırakmak istediğin izi ve gurur duyduğun emeği simgeler; bugün kendine baskı kurmadan, yaptığın ya da yapmak istediğin güzel bir işin hissini yaşamak motivasyonunu doğalca besler.',
    insightEn: 'The 10th House represents the mark you want to leave and the craft you take pride in — feeling proud of your direction today matters more than hustling.',
    durationMinutes: 10,
    gentleInviteTr: '10 dakikanı ayırıp seni heyecanlandıran bir fikrin küçük bir taslağına bak ya da bugüne kadar gurur duyduğun bir anını hatırla.',
    gentleInviteEn: 'Spend 10 calm minutes admiring a dream project’s mood or recalling one milestone you’re genuinely proud of.',
    jupiterGiftTr: 'Jüpiter’in 10. Evdeki konumu emeğinin görünürlüğünü ve geleceğe dair tatlı özgüvenini büyütüyor.',
    jupiterGiftEn: 'Jupiter in your 10th House gently lifts your creative visibility and confidence in where you’re headed.',
    retroHouseFocusTr: 'hangi işin ya da üretimin sana gerçekten gurur ve anlam verdiğini yeniden hissetmeni',
    retroHouseFocusEn: 'reconnecting with the kind of work or craft that genuinely feels meaningful to you',
  },
  11: {
    category: 'career',
    nameTr: '11. Ev · Hayaller, Dostluk & Gelecek Düşleri',
    nameEn: '11th House · Wishes, Kindred Spirits & Tomorrow',
    shortThemeTr: 'gelecek düşlerin ve sana iyi gelen çevren',
    shortThemeEn: 'your hopes, friendships, and inspiring community',
    headlineWaxingTr: 'Gelecek hayallerin ve sana iyi gelen insanlarla bağın bugün parlıyor',
    headlineWaningTr: 'Kalbine iyi gelen dostlukları ve gerçek dileklerini hatırlama zamanı',
    headlineWaxingEn: 'Your wishes for tomorrow and uplifting friendships glow brightly today',
    headlineWaningEn: 'Appreciate the kindred spirits and heartfelt wishes that light up your path',
    insightTr: 'Klasik astrolojide 11. Ev "iyi ruhun evi" olarak bilinir — umutları, dilekleri ve aynı frekanstaki dostlukları anlatır; bugün bir hayalini paylaşmak ya da panona keyifle bakmak çok iyi gelir.',
    insightEn: 'Classically called the House of Good Spirit, the 11th House holds wishes, friendships, and inspiring circles — gazing warmly at your dreams feels effortless now.',
    durationMinutes: 5,
    gentleInviteTr: 'Vizyon panona 5 dakika sakince bak ya da hayalini anlattığında gözleri parlayan bir dostuna küçük bir merhaba gönder.',
    gentleInviteEn: 'Spend 5 quiet minutes gazing at your vision board or say hello to a friend who always cheers for your dreams.',
    jupiterGiftTr: 'Jüpiter’in 11. Evdeki geçişi dileklerine alan açıyor ve ilham veren insanlarla yollarının kesişmesini kolaylaştırıyor.',
    jupiterGiftEn: 'Jupiter in your 11th House widens your circle of inspiration and keeps hope feeling spacious.',
    retroHouseFocusTr: 'eski bir dostu ya da bir süredir rafta duran tatlı bir gelecek dileğini yeniden hatırlamanı',
    retroHouseFocusEn: 'reconnecting with an old friend or a warm wish for the future you tucked away earlier',
  },
  12: {
    category: 'wellness',
    nameTr: '12. Ev · Dinginlik, Rüyalar & Sezgi',
    nameEn: '12th House · Stillness, Dreams & Intuition',
    shortThemeTr: 'dinginlik, hayal dünyası ve içsel sezgin',
    shortThemeEn: 'your quiet sanctuary, dreams, and subtle intuition',
    headlineWaxingTr: 'Sessizlikte fısıldayan ilhamlara ve iç sesine alan açma günü',
    headlineWaningTr: 'Derin bir nefes, dinginlik ve ruhunu dinlendirme zamanı',
    headlineWaxingEn: 'A gentle day for quiet intuition and inspiration born in stillness',
    headlineWaningEn: 'Give your mind soft rest, quiet breathing room, and restorative calm',
    insightTr: '12. Ev rüyaların, müziklerin ve görünmeyen yaratıcı ilhamın sakin sığınağıdır; bugün bir şey yetiştirmeye çalışmamak, aksine yavaşlamak en kıymetli armağandır.',
    insightEn: 'The 12th House is the quiet sanctuary of dreams, music, and unhurried intuition — slowing down today is not falling behind, it is how clarity arrives.',
    gentleInviteTr: 'Bu akşam birkaç dakika telefonu bir kenara bırak; sevdiğin sakin bir parça açıp zihninin özgürce dinlenmesine izin ver.',
    gentleInviteEn: 'Set your phone aside for a few quiet minutes tonight, play something soothing, and let your imagination rest.',
    jupiterGiftTr: 'Jüpiter’in 12. Evdeki varlığı içsel huzurunu, yaratıcı sezgini ve görünmeyen şans hissini yumuşakça koruyor.',
    jupiterGiftEn: 'Jupiter in your 12th House softly watches over your inner peace, creative dreams, and quiet grace.',
    retroHouseFocusTr: 'kendine dinlenme izni verip rüyalarındaki sessiz ilhamları duymanı',
    retroHouseFocusEn: 'granting yourself genuine rest and noticing the quiet inspirations rising in stillness',
  },
};

type RetroPlanetKey = 'mercury' | 'venus' | 'mars' | 'jupiter';

interface RetroPlanetVoice {
  symbol: string;
  nameTr: string;
  nameEn: string;
  domainLeadTr: string;
  domainLeadEn: string;
  timingCueTr: string;
  timingCueEn: string;
}

const RETRO_PLANET_VOICES: Record<RetroPlanetKey, RetroPlanetVoice> = {
  mercury: {
    symbol: '☿',
    nameTr: 'Merkür Retrosu',
    nameEn: 'Mercury Retrograde',
    domainLeadTr: 'kelimeleri, notları ve eski fikirleri taze bir gözle okumaya davet ediyor',
    domainLeadEn: 'invites a fresh, unhurried look at your words, notes, and earlier ideas',
    timingCueTr: 'Merkür Retrosu sürerken yepyeni kararlar zorlamak yerine eski bir notu ya da fikri keyifle tazelemek çok daha akıcı gelir',
    timingCueEn: 'while Mercury is retrograde, revisiting an old note or idea with fresh eyes flows much more naturally than forcing new decisions',
  },
  venus: {
    symbol: '♀',
    nameTr: 'Venüs Retrosu',
    nameEn: 'Venus Retrograde',
    domainLeadTr: 'güzellik algını, zevklerini ve kalbine gerçekten iyi gelen bağları hatırlatıyor',
    domainLeadEn: 'brings tender reflection to beauty, personal taste, and what genuinely delights your heart',
    timingCueTr: 'Venüs Retrosu döneminde sana gerçekten estetik ve duygusal keyif veren detayları sakinlikle fark etmek iyi gelir',
    timingCueEn: 'during Venus Retrograde, pausing to notice what truly delights your heart and senses brings quiet clarity',
  },
  mars: {
    symbol: '♂',
    nameTr: 'Mars Retrosu',
    nameEn: 'Mars Retrograde',
    domainLeadTr: 'enerjini aceleyle tüketmek yerine gerçek hevesinin nereden doğduğunu dinlemeni öneriyor',
    domainLeadEn: 'invites you to honor your true pace and rediscover what sparks genuine enthusiasm without forcing',
    timingCueTr: 'Mars Retrosu etkisinde kendini hızlanmaya zorlamak yerine içinden gerçekten istek gelen hafif bir kıpırtıyı seç',
    timingCueEn: 'under Mars Retrograde, skipping pressure and following one small spark of genuine enthusiasm works wonders',
  },
  jupiter: {
    symbol: '♃',
    nameTr: 'Jüpiter Retrosu',
    nameEn: 'Jupiter Retrograde',
    domainLeadTr: 'dışarıdaki koşturmadan çok içindeki umudu, anlam duygusunu ve büyük hayallerini besliyor',
    domainLeadEn: 'turns optimism inward, nurturing meaning, quiet gratitude, and your bigger picture from within',
    timingCueTr: 'Jüpiter Retrosu eşliğinde büyük resmi aceleye getirmeden kendi içinde büyüyen umudu hissetmek yeterli',
    timingCueEn: 'with Jupiter Retrograde, savoring your bigger vision from within without rushing the timeline feels deeply grounding',
  },
};

function computeWholeSignHouse(planetSign: ZodiacSignId, anchorSign: ZodiacSignId): number {
  const pIdx = ZODIAC_ORDER.indexOf(planetSign);
  const aIdx = ZODIAC_ORDER.indexOf(anchorSign);
  return ((pIdx - aIdx + 12) % 12) + 1;
}

/** Pure deterministic hash so the same user on the same day always gets consistent, non-random guidance */
function hashSeed(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function buildRetrogradeNote(
  sky: DailySkySnapshot,
  anchorSign: ZodiacSignId,
  usedRisingAnchor: boolean,
  lang: Language
): { note?: string; primaryPlanet?: RetroPlanetKey } {
  if (sky.retrogradePlanets.length === 0) return {};

  // Personal planets take foreground priority over slower Jupiter
  const priority: RetroPlanetKey[] = ['mercury', 'venus', 'mars', 'jupiter'];
  const active = priority.filter((p) => sky.retrogradePlanets.includes(p));
  const primary = active[0];
  if (!primary) return {};

  const planetPos = sky[primary];
  const houseNum = computeWholeSignHouse(planetPos.sign, anchorSign);
  const pVoice = RETRO_PLANET_VOICES[primary];
  const signVoice = ZODIAC_SIGN_VOICE[planetPos.sign];
  const houseVoice = HOUSE_PROFILES[houseNum];
  const signLabel = ZODIAC_META[planetPos.sign][lang];

  const secondary = active[1];
  const secVoice = secondary ? RETRO_PLANET_VOICES[secondary] : undefined;
  const secSignLabel = secondary ? ZODIAC_META[sky[secondary].sign][lang] : '';

  if (lang === 'tr') {
    const housePhrase = usedRisingAnchor
      ? `${houseNum}. Evinde`
      : `Güneş haritana göre ${houseNum}. Ev alanında`;
    const main = `${pVoice.symbol} ${pVoice.nameTr} (${signLabel} · ${housePhrase}): ${signVoice.retroFlavorTr}; aynı zamanda ${houseVoice.retroHouseFocusTr} destekliyor — ${pVoice.domainLeadTr}.`;
    if (secVoice && secondary) {
      return {
        primaryPlanet: primary,
        note: `${main} Eşlik eden ${secVoice.nameTr} (${secSignLabel}) ise ${secVoice.domainLeadTr}.`,
      };
    }
    return { primaryPlanet: primary, note: main };
  }

  const housePhraseEn = usedRisingAnchor
    ? `in your ${houseNum}H`
    : `in your solar ${houseNum}H`;
  const mainEn = `${pVoice.symbol} ${pVoice.nameEn} (${signLabel} ${housePhraseEn}): supports ${signVoice.retroFlavorEn} while ${houseVoice.retroHouseFocusEn} — it ${pVoice.domainLeadEn}.`;
  if (secVoice && secondary) {
    return {
      primaryPlanet: primary,
      note: `${mainEn} Alongside it, ${secVoice.nameEn} (${secSignLabel}) ${secVoice.domainLeadEn}.`,
    };
  }
  return { primaryPlanet: primary, note: mainEn };
}

/**
 * Links TODAY's real planetary transits (astronomy-engine) via Whole-Sign Houses
 * (1st–12th House relative to Rising sign when birth time is known, or Solar-sign overview otherwise)
 * to a warm, personalized reflection & optional gentle invitation aligned with MINE's philosophy.
 */
export function generatePersonalizedGuidance(
  sky: DailySkySnapshot,
  userSign: ZodiacSignId,
  items: BoardItem[],
  lang: Language,
  ascendantSign?: ZodiacSignId | null,
  monthlySteps: MonthlyActionStep[] = [],
  options: PersonalizedGuidanceOptions = {}
): PersonalizedBoardGuidance {
  const anchorSign = ascendantSign || userSign;
  const usedRisingAnchor = Boolean(ascendantSign);

  const moonHouse = computeWholeSignHouse(sky.moon.sign, anchorSign);
  const jupiterHouse = computeWholeSignHouse(sky.jupiter.sign, anchorSign);
  const houseProfile = HOUSE_PROFILES[moonHouse];
  const jupiterProfile = HOUSE_PROFILES[jupiterHouse];
  const luckyCategory = houseProfile.category;

  const moonPhase = getMoonPhaseProfile(sky.moonPhaseDeg);
  const isWaxing = sky.moonPhaseDeg < 180;

  const sunVoice = ZODIAC_SIGN_VOICE[userSign];
  const anchorVoice = ZODIAC_SIGN_VOICE[anchorSign];
  const moonSignVoice = ZODIAC_SIGN_VOICE[sky.moon.sign];

  const moonElement = SIGN_ELEMENT[sky.moon.sign];
  const userElement = SIGN_ELEMENT[userSign];
  const jupiterElement = SIGN_ELEMENT[sky.jupiter.sign];
  const sameElement = moonElement === userElement;
  const jupHarmonic = jupiterElement === userElement;

  // Strictly exclude achieved goals, self-portraits, stickers, and pure inspiration photos (no title)
  const eligibleGoalItems = items.filter(
    (it) =>
      Boolean(it.goalTitle && it.goalTitle.trim()) &&
      !it.isSelfPortrait &&
      !it.isSticker &&
      !it.achieved &&
      it.goalState !== 'inspiration'
  );

  // On V2 boards, distinguish explicitly planned active goals from unplanned dreams
  const isV2 = options.plannerVersion === 2;
  const matchedActiveGoal = eligibleGoalItems.find(
    (it) =>
      it.goalCategory === luckyCategory &&
      (isV2 ? it.goalState === 'active' : it.goalState !== 'dream')
  );
  const matchedDreamOnly = !matchedActiveGoal
    ? eligibleGoalItems.find(
        (it) => it.goalCategory === luckyCategory && it.goalState === 'dream'
      )
    : undefined;
  const matchedBoardItem = matchedActiveGoal || matchedDreamOnly;

  // Parse today's real calendar year & month from sky.dateIso
  const [skyYearNum, skyMonthNum] = (() => {
    const parts = sky.dateIso.split('-');
    const y = Number(parts[0]);
    const m = Number(parts[1]);
    return [
      Number.isFinite(y) && y > 1900 ? y : new Date().getFullYear(),
      Number.isFinite(m) && m >= 1 && m <= 12 ? m : new Date().getMonth() + 1,
    ];
  })();

  // ONLY suggest an open Monthly Plan step that belongs to THIS month (and THIS year when boardYear is known).
  // Never surface future-month or future-year tasks as today's suggestion!
  const isBoardInCurrentYear =
    options.boardYear === undefined || options.boardYear === skyYearNum;

  const itemsById = new Map(items.map((it) => [it.id, it]));
  const isStepEligibleForToday = (step: MonthlyActionStep): boolean => {
    if (step.completed || step.month !== skyMonthNum) return false;
    if (!step.linkedItemId) return true; // Preserve independent user steps
    const linked = itemsById.get(step.linkedItemId);
    if (!linked) return false; // Linked board item was deleted
    if (linked.achieved || linked.isSelfPortrait || linked.isSticker) return false;
    if (linked.goalState === 'inspiration' || linked.goalState === 'dream') return false;
    if (isV2 && linked.goalState !== 'active') return false;
    return true;
  };

  const rankStep = (s: MonthlyActionStep) => (s.linkedItemId ? 0 : s.source === 'custom' ? 1 : 2);
  const currentMonthOpenSteps = isBoardInCurrentYear
    ? monthlySteps
        .filter(isStepEligibleForToday)
        .sort((a, b) => rankStep(a) - rankStep(b))
    : [];

  const linkedMatchedStep = matchedActiveGoal
    ? currentMonthOpenSteps.find((s) => s.linkedItemId === matchedActiveGoal.id)
    : undefined;
  const catCurrentStep = currentMonthOpenSteps.find((s) => s.category === luckyCategory);
  const activeStep: MonthlyActionStep | undefined =
    linkedMatchedStep || catCurrentStep || currentMonthOpenSteps[0];

  // Symbolic harmony indicator (72..98) — deterministic, reflective, never predictive
  let score = 77;
  if (sameElement) score += 8;
  if (jupHarmonic) score += 6;
  if ([1, 5, 9, 10, 11].includes(moonHouse)) score += 4;
  if ([1, 2, 5, 9, 10, 11].includes(jupiterHouse)) score += 3;
  if (isWaxing) score += 2;
  if (matchedBoardItem) score += 3;
  if (sky.mercury.isRetrograde) score -= 4;
  if (usedRisingAnchor) score += 2;
  const alignmentScore = Math.max(72, Math.min(98, score));

  const userSignLabel = ZODIAC_META[userSign][lang];
  const anchorSignLabel = ZODIAC_META[anchorSign][lang];
  const moonSignLabel = ZODIAC_META[sky.moon.sign][lang];
  const jupiterSignLabel = ZODIAC_META[sky.jupiter.sign][lang];
  const catLabel = CATEGORY_LABELS[luckyCategory][lang];

  const { note: retroNote, primaryPlanet } = buildRetrogradeNote(
    sky,
    anchorSign,
    usedRisingAnchor,
    lang
  );

  // Deterministic variation seed per (date, sunSign, anchorSign, moonHouse)
  const seed = hashSeed(`${sky.dateIso}|${userSign}|${anchorSign}|${moonHouse}|${jupiterHouse}`);
  const showPersonalLensFirst = seed % 2 === 0;

  // Dynamic timing cue grounded in active personal retrograde OR the exact 8th-part Moon phase
  const timingCueTr =
    primaryPlanet && primaryPlanet !== 'jupiter'
      ? RETRO_PLANET_VOICES[primaryPlanet].timingCueTr
      : moonPhase.inviteTr;

  const timingCueEn =
    primaryPlanet && primaryPlanet !== 'jupiter'
      ? RETRO_PLANET_VOICES[primaryPlanet].timingCueEn
      : moonPhase.inviteEn;

  const stripOuterQuotes = (raw: string): string =>
    raw.trim().replace(/^[“”"'«»]+|[“”"'«»]+$/g, '').trim();

  const cleanGoalTitle = matchedBoardItem?.goalTitle
    ? stripOuterQuotes(matchedBoardItem.goalTitle)
    : '';
  const cleanStepTitle = activeStep?.title ? stripOuterQuotes(activeStep.title) : '';

  const timedPlanStep = Boolean(activeStep && cleanStepTitle && (activeStep === linkedMatchedStep || activeStep.category === luckyCategory));
  const durationMinutes = timedPlanStep ? 10 :
    (matchedBoardItem && cleanGoalTitle ? undefined : houseProfile.durationMinutes);
  const dailyStepKey = `astro-daily-${sky.dateIso}`;
  const houseDailyTitle = HOUSE_DAILY_STEP_TITLES[moonHouse] || HOUSE_DAILY_STEP_TITLES[1];
  const shortDreamLabel =
    cleanGoalTitle.length > 36 ? `${cleanGoalTitle.slice(0, 35).trimEnd()}…` : cleanGoalTitle;

  if (lang === 'tr') {
    const aspectBadge = usedRisingAnchor
      ? `Yükselen ${anchorSignLabel} · Ay ${moonHouse}. Evde (${moonSignLabel})`
      : `${userSignLabel} Güneş Haritası · ${moonHouse}. Ev (${moonSignLabel})`;

    const headline = isWaxing ? houseProfile.headlineWaxingTr : houseProfile.headlineWaningTr;

    const moonLead = usedRisingAnchor
      ? `${moonSignLabel} burcundaki Ay bugün ${moonHouse}. Evinden (${houseProfile.shortThemeTr}) geçerken ortama ${moonSignVoice.moonMoodTr} katıyor.`
      : `${moonSignLabel} burcundaki Ay bugün Güneş haritana göre ${moonHouse}. Ev alanına (${houseProfile.shortThemeTr}) ${moonSignVoice.moonMoodTr} getiriyor.`;

    const personalVoice =
      usedRisingAnchor && anchorSign !== userSign
        ? showPersonalLensFirst
          ? `${anchorVoice.risingLensTr} ${sunVoice.sunToneTr}`
          : `${sunVoice.sunToneTr} ${anchorVoice.risingLensTr}`
        : sunVoice.sunToneTr;

    const phaseSentence = `${moonPhase.moodTr}.`;

    const goalSentence =
      matchedActiveGoal && cleanGoalTitle
        ? ` Panondaki “${cleanGoalTitle}” (${catLabel}) hayalin bugünün atmosferiyle doğal bir yakınlık kuruyor.`
        : matchedDreamOnly && cleanGoalTitle
        ? ` Panona sakladığın “${cleanGoalTitle}” hayalini bugün sadece birkaç dakika keyifle hatırlaman bile ona yakın hissetmeni sağlar.`
        : '';

    const jupSentence =
      jupiterHouse === moonHouse
        ? ` Jüpiter’in de ${jupiterSignLabel} burcunda aynı alandan geçmesi bu temaya tatlı bir ferahlık ekliyor.`
        : ` ${jupiterProfile.jupiterGiftTr.replace(/\.$/, '')} (${jupiterSignLabel} · ${jupiterHouse}. Ev).`;

    const body = `${moonLead} ${personalVoice} ${houseProfile.insightTr}${goalSentence}${jupSentence} ${phaseSentence.charAt(0).toUpperCase()}${phaseSentence.slice(1)}`;

    const housePrefix = usedRisingAnchor
      ? `Ay ${moonHouse}. Evinde (${moonSignLabel})`
      : `Güneş haritanda ${moonHouse}. Ev (${moonSignLabel})`;

    let actionTip: string;
    let referencedStep: MonthlyActionStep | undefined;
    let dailyStepTitle: string;
    if (timedPlanStep && activeStep) {
      referencedStep = activeStep;
      dailyStepTitle = cleanStepTitle;
      actionTip = `${housePrefix}: İstersen bu ayki planından “${cleanStepTitle}” için 10 dakikalık hafif bir zaman ayır — ${timingCueTr}.`;
    } else if (matchedActiveGoal && cleanGoalTitle) {
      dailyStepTitle = `“${shortDreamLabel}” hayaline küçük bir dokunuş`;
      actionTip = `${housePrefix}: Panondaki “${cleanGoalTitle}” hayaline bugün küçük ve keyifli bir dokunuş yap — ${timingCueTr}.`;
    } else if (matchedDreamOnly && cleanGoalTitle) {
      dailyStepTitle = `“${shortDreamLabel}” hayaliyle kısa bir keyif molası`;
      actionTip = `${housePrefix}: “${cleanGoalTitle}” hayalinle sadece keyif için birkaç dakika vakit geçir; bir görsele bakmak ya da hissini düşünmek bile yeter — ${timingCueTr}.`;
    } else if (activeStep && cleanStepTitle) {
      referencedStep = activeStep;
      dailyStepTitle = cleanStepTitle;
      actionTip = `${housePrefix}: ${houseProfile.gentleInviteTr} İçinden gelirse bu ayki planından “${cleanStepTitle}” adımına da göz atabilirsin.`;
    } else {
      dailyStepTitle = houseDailyTitle.tr;
      actionTip = `${housePrefix}: ${houseProfile.gentleInviteTr} ${timingCueTr.charAt(0).toUpperCase()}${timingCueTr.slice(1)}.`;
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
      durationMinutes,
      focusItemId: referencedStep?.linkedItemId ?? matchedBoardItem?.id,
      actionPlanStepId: referencedStep?.id,
      actionPlanStepTitle: referencedStep?.title,
      actionPlanStepCompleted: referencedStep?.completed,
      matchedGoalTitle: matchedBoardItem?.goalTitle,
      dailyStepKey,
      dailyStepTitle,
      dailyStepMonth: skyMonthNum,
      dailyStepYear: skyYearNum,
      canSaveToBoardPlan: isBoardInCurrentYear,
    };
  }

  // Natural independent English composition
  const aspectBadge = usedRisingAnchor
    ? `${anchorSignLabel} Rising · Moon in ${moonHouse}H (${moonSignLabel})`
    : `${userSignLabel} Solar Chart · ${moonHouse}H (${moonSignLabel})`;

  const headline = isWaxing ? houseProfile.headlineWaxingEn : houseProfile.headlineWaningEn;

  const moonLeadEn = usedRisingAnchor
    ? `With the ${moonSignLabel} Moon moving through your ${moonHouse}H (${houseProfile.shortThemeEn}), today carries ${moonSignVoice.moonMoodEn}.`
    : `From your ${userSignLabel} solar chart, the ${moonSignLabel} Moon touches your ${moonHouse}H (${houseProfile.shortThemeEn}) with ${moonSignVoice.moonMoodEn}.`;

  const personalVoiceEn =
    usedRisingAnchor && anchorSign !== userSign
      ? showPersonalLensFirst
        ? `${anchorVoice.risingLensEn} ${sunVoice.sunToneEn}`
        : `${sunVoice.sunToneEn} ${anchorVoice.risingLensEn}`
      : sunVoice.sunToneEn;

  const phaseSentenceEn = `${moonPhase.moodEn.charAt(0).toUpperCase()}${moonPhase.moodEn.slice(1)}.`;

  const goalSentenceEn =
    matchedActiveGoal && cleanGoalTitle
      ? ` Your dream “${cleanGoalTitle}” (${catLabel}) resonates warmly with today’s sky.`
      : matchedDreamOnly && cleanGoalTitle
      ? ` Even spending a quiet moment daydreaming about “${cleanGoalTitle}” brings its feeling closer today.`
      : '';

  const jupSentenceEn =
    jupiterHouse === moonHouse
      ? ` Jupiter in ${jupiterSignLabel} highlights this same house, lending spacious ease to the day.`
      : ` ${jupiterProfile.jupiterGiftEn.replace(/\.$/, '')} (${jupiterSignLabel} · ${jupiterHouse}H).`;

  const body = `${moonLeadEn} ${personalVoiceEn} ${houseProfile.insightEn}${goalSentenceEn}${jupSentenceEn} ${phaseSentenceEn}`;

  const housePrefixEn = usedRisingAnchor
    ? `Moon in your ${moonHouse}H (${moonSignLabel})`
    : `Solar ${moonHouse}H (${moonSignLabel})`;

  let actionTip: string;
  let referencedStep: MonthlyActionStep | undefined;
  let dailyStepTitle: string;
  if (timedPlanStep && activeStep) {
    referencedStep = activeStep;
    dailyStepTitle = cleanStepTitle;
    actionTip = `${housePrefixEn}: If it feels inviting, give 10 easy minutes to this month’s step “${cleanStepTitle}” — ${timingCueEn}.`;
  } else if (matchedActiveGoal && cleanGoalTitle) {
    dailyStepTitle = `A light touchpoint with “${shortDreamLabel}”`;
    actionTip = `${housePrefixEn}: Enjoy one light, unhurried touchpoint with your dream “${cleanGoalTitle}” today — ${timingCueEn}.`;
  } else if (matchedDreamOnly && cleanGoalTitle) {
    dailyStepTitle = `A quiet daydream moment for “${shortDreamLabel}”`;
    actionTip = `${housePrefixEn}: Spend a few gentle minutes simply enjoying the feeling of “${cleanGoalTitle}” — no pressure to plan anything yet, ${timingCueEn}.`;
  } else if (activeStep && cleanStepTitle) {
    referencedStep = activeStep;
    dailyStepTitle = cleanStepTitle;
    actionTip = `${housePrefixEn}: ${houseProfile.gentleInviteEn} Whenever you feel like it, you can also glance at “${cleanStepTitle}” from this month’s plan.`;
  } else {
    dailyStepTitle = houseDailyTitle.en;
    actionTip = `${housePrefixEn}: ${houseProfile.gentleInviteEn} ${timingCueEn.charAt(0).toUpperCase()}${timingCueEn.slice(1)}.`;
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
    durationMinutes,
    focusItemId: referencedStep?.linkedItemId ?? matchedBoardItem?.id,
    actionPlanStepId: referencedStep?.id,
    actionPlanStepTitle: referencedStep?.title,
    actionPlanStepCompleted: referencedStep?.completed,
    matchedGoalTitle: matchedBoardItem?.goalTitle,
    dailyStepKey,
    dailyStepTitle,
    dailyStepMonth: skyMonthNum,
    dailyStepYear: skyYearNum,
    canSaveToBoardPlan: isBoardInCurrentYear,
  };
}

const HOUSE_DAILY_STEP_TITLES: Record<number, { tr: string; en: string }> = {
  1: {
    tr: 'Kendin için 10 dakikalık keyifli bir mola ver',
    en: 'Take a 10-minute break just for yourself',
  },
  2: {
    tr: 'Hayatında konfor veren küçük bir detayı fark et',
    en: 'Savor one small detail that brings comfort today',
  },
  3: {
    tr: 'Merak ettiğin bir konuda kısa bir ilham notu al',
    en: 'Jot down a short note on something you’re curious about',
  },
  4: {
    tr: 'Yaşam alanında küçük bir köşeyi ferahlat',
    en: 'Refresh one cozy corner in your living space',
  },
  5: {
    tr: 'Sadece keyif için 15 dakika yaratıcı bir şey dene',
    en: 'Spend 15 minutes on something purely creative and fun',
  },
  6: {
    tr: 'Bedenine iyi gelen 10 dakikalık sakin bir yürüyüş yap',
    en: 'Take a gentle 10-minute walk to refresh your body',
  },
  7: {
    tr: 'Sevdiğin birine sıcak bir mesaj gönder',
    en: 'Send a warm message to someone you care about',
  },
  8: {
    tr: 'Seni yoran bir düşünceyi kağıda bırakıp hafifle',
    en: 'Write down one lingering worry and let it go',
  },
  9: {
    tr: 'Görmek istediğin bir yerden ilham karelerine bak',
    en: 'Browse inspiring photos of a place you’d love to visit',
  },
  10: {
    tr: 'Gurur duyduğun bir hayalini tek cümleyle yaz',
    en: 'Write one calm sentence about a dream you feel proud of',
  },
  11: {
    tr: 'Vizyon panona 5 dakika sakince göz at',
    en: 'Spend 5 quiet minutes revisiting your vision board',
  },
  12: {
    tr: 'Ekranı bırakıp bir süre sessizce dinlen',
    en: 'Step away from screens for a little quiet time',
  },
};

export interface CompleteAstrologyStepResult {
  steps: MonthlyActionStep[];
  stepId: string | null;
  stepTitle: string;
  createdStandalone: boolean;
  mode: 'toggled_existing' | 'created_standalone' | 'already_completed' | 'year_mismatch';
}

/**
 * Pure Monthly Plan synchronization handler when the user explicitly completes today's
 * astrological small step:
 * 1. If linked to an existing Monthly Plan step (`actionPlanStepId`), marks that exact step completed.
 * 2. If independent, records ONE concise completed activity under the current calendar month — ONLY
 *    when `boardYear === guidance.dailyStepYear` (never writes into a different year's board!).
 * 3. Strictly idempotent: never creates duplicate activities for the same day/step.
 */
export function completeAstrologyDailyStep(
  monthlySteps: MonthlyActionStep[],
  guidance: PersonalizedBoardGuidance,
  boardYear: number
): CompleteAstrologyStepResult {
  // Case 1: Linked to an existing Monthly Plan step
  if (guidance.actionPlanStepId) {
    const existing = monthlySteps.find((s) => s.id === guidance.actionPlanStepId);
    if (existing) {
      if (existing.completed) {
        return {
          steps: monthlySteps,
          stepId: existing.id,
          stepTitle: existing.title,
          createdStandalone: false,
          mode: 'already_completed',
        };
      }
      return {
        steps: monthlySteps.map((s) =>
          s.id === existing.id ? { ...s, completed: true, autoCompletedBySeal: undefined } : s
        ),
        stepId: existing.id,
        stepTitle: existing.title,
        createdStandalone: false,
        mode: 'toggled_existing',
      };
    }
  }

  // Case 2: Independent daily astrological suggestion — NEVER write into a different year's board!
  if (boardYear !== guidance.dailyStepYear) {
    return {
      steps: monthlySteps,
      stepId: null,
      stepTitle: guidance.dailyStepTitle,
      createdStandalone: false,
      mode: 'year_mismatch',
    };
  }

  const normalizedTitle = guidance.dailyStepTitle.trim().toLowerCase();
  const existingStandalone = monthlySteps.find(
    (s) =>
      s.id === guidance.dailyStepKey ||
      (s.month === guidance.dailyStepMonth &&
        s.source === 'custom' &&
        s.title.trim().toLowerCase() === normalizedTitle)
  );

  if (existingStandalone) {
    if (existingStandalone.completed) {
      return {
        steps: monthlySteps,
        stepId: existingStandalone.id,
        stepTitle: existingStandalone.title,
        createdStandalone: existingStandalone.id === guidance.dailyStepKey,
        mode: 'already_completed',
      };
    }
    return {
      steps: monthlySteps.map((s) =>
        s.id === existingStandalone.id
          ? { ...s, completed: true, autoCompletedBySeal: undefined }
          : s
      ),
      stepId: existingStandalone.id,
      stepTitle: existingStandalone.title,
      createdStandalone: existingStandalone.id === guidance.dailyStepKey,
      mode: 'toggled_existing',
    };
  }

  const safeMonth = Math.max(1, Math.min(12, Math.round(guidance.dailyStepMonth)));
  const monthOrder = monthlySteps.filter((s) => s.month === safeMonth).length;
  const created: MonthlyActionStep = {
    id: guidance.dailyStepKey,
    month: safeMonth,
    category: guidance.luckyCategory,
    title: guidance.dailyStepTitle.trim().slice(0, 120),
    completed: true,
    source: 'custom',
    order: monthOrder,
  };

  return {
    steps: [...monthlySteps, created],
    stepId: created.id,
    stepTitle: created.title,
    createdStandalone: true,
    mode: 'created_standalone',
  };
}

/**
 * Pure Undo handler for a completed astrological step:
 * - Removes a standalone astrological activity (so uncompleted astro prompts never linger in Monthly Plan).
 * - Unchecks an existing Monthly Plan step without deleting it.
 */
export function undoAstrologyDailyStep(
  monthlySteps: MonthlyActionStep[],
  stepId: string,
  createdStandalone: boolean
): MonthlyActionStep[] {
  if (createdStandalone || stepId.startsWith('astro-daily-')) {
    return monthlySteps.filter((s) => s.id !== stepId);
  }
  return monthlySteps.map((s) =>
    s.id === stepId ? { ...s, completed: false, autoCompletedBySeal: undefined } : s
  );
}
