import * as Astronomy from 'astronomy-engine';
import type { GoalCategory, ZodiacSignId } from '../../types/board.ts';
import type { DailySkySnapshot } from '../astronomy.ts';
import { getTheme, type FocusTheme } from './themesData.ts';

export type NatalAnchorInput = {
  sun?: { sign: ZodiacSignId } | null;
  ascendant?: { sign: ZodiacSignId } | null;
  hasBirthTime?: boolean;
};

export type MoonPhaseKey =
  | 'new_moon'
  | 'waxing_crescent'
  | 'first_quarter'
  | 'waxing_gibbous'
  | 'full_moon'
  | 'waning_gibbous'
  | 'last_quarter'
  | 'balsamic';

export type SkyBodyKey =
  | 'sun'
  | 'moon'
  | 'mercury'
  | 'venus'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune'
  | 'pluto';

export type AspectBodyKey = Exclude<SkyBodyKey, 'moon'>;
export type RetroBodyKey = 'mercury' | 'venus' | 'mars' | 'jupiter';

export type MoonAspect = {
  body: AspectBodyKey;
  angle: 0 | 60 | 90 | 120 | 180;
  orb: number;
};

export type SkyContext = {
  phaseKey: MoonPhaseKey;
  aspect: MoonAspect | null;
  activeBodyKey: SkyBodyKey;
  activeRetro: RetroBodyKey | null;
  moonHouse: number | null;
  moonHouseCategory: GoalCategory | null;
  houseAnchor: 'rising' | 'sun' | 'none';
  outerLongitudes: Partial<Record<'saturn' | 'uranus' | 'neptune' | 'pluto', number>>;
};

const SIGN_ORDER: readonly ZodiacSignId[] = [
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

// Single source of truth for whole-sign House 1..12 -> MINE category mapping.
export const HOUSE_CATEGORIES: Record<number, GoalCategory> = {
  1: 'growth',
  2: 'finance',
  3: 'growth',
  4: 'love',
  5: 'love',
  6: 'wellness',
  7: 'love',
  8: 'finance',
  9: 'travel',
  10: 'career',
  11: 'career',
  12: 'wellness',
};

const ASPECT_BODY_ORDER: readonly AspectBodyKey[] = [
  'sun',
  'mercury',
  'venus',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'pluto',
];

const ASPECT_TARGETS: readonly (0 | 60 | 90 | 120 | 180)[] = [0, 60, 90, 120, 180];
const RETRO_ORDER: readonly RetroBodyKey[] = ['mercury', 'venus', 'mars', 'jupiter'];
export const ASPECT_MAX_ORB_DEG = 3;

export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * Single source of truth for 8 Moon phases matching astronomy.ts getMoonPhaseProfile.
 * Boundaries: 22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5. New Moon wraps 0.
 */
export function getMoonPhaseKey(deg: number): MoonPhaseKey {
  const norm = normalizeDeg(deg);
  if (norm < 22.5 || norm >= 337.5) return 'new_moon';
  if (norm < 67.5) return 'waxing_crescent';
  if (norm < 112.5) return 'first_quarter';
  if (norm < 157.5) return 'waxing_gibbous';
  if (norm < 202.5) return 'full_moon';
  if (norm < 247.5) return 'waning_gibbous';
  if (norm < 292.5) return 'last_quarter';
  return 'balsamic';
}

export function shortestArcDeg(lonA: number, lonB: number): number {
  const a = normalizeDeg(lonA);
  const b = normalizeDeg(lonB);
  const diff = Math.abs(a - b);
  return diff > 180 ? 360 - diff : diff;
}

/**
 * Finds the tightest major aspect (0, 60, 90, 120, 180 deg) within <= 3 deg orb
 * between current Moon longitude and the 9 other bodies in fixed tie-break order.
 */
export function computeMoonAspect(
  moonLon: number,
  bodyLons: Partial<Record<AspectBodyKey, number>>,
): MoonAspect | null {
  if (!Number.isFinite(moonLon)) return null;
  let best: MoonAspect | null = null;

  for (const body of ASPECT_BODY_ORDER) {
    const lon = bodyLons[body];
    if (typeof lon !== 'number' || !Number.isFinite(lon)) continue;
    const arc = shortestArcDeg(moonLon, lon);
    let closestAngle: 0 | 60 | 90 | 120 | 180 = 0;
    let closestOrb = Infinity;
    for (const target of ASPECT_TARGETS) {
      const orb = Math.abs(arc - target);
      if (orb < closestOrb) {
        closestOrb = orb;
        closestAngle = target;
      }
    }
    if (closestOrb <= ASPECT_MAX_ORB_DEG + 1e-9) {
      if (!best || closestOrb < best.orb - 1e-9) {
        best = { body, angle: closestAngle, orb: closestOrb };
      }
    }
  }
  return best;
}

export function resolveActiveRetro(
  retrogradePlanets: readonly RetroBodyKey[],
  aspectBody: AspectBodyKey | null,
): RetroBodyKey | null {
  if (!retrogradePlanets.length) return null;
  if (aspectBody && (retrogradePlanets as readonly string[]).includes(aspectBody)) {
    return aspectBody as RetroBodyKey;
  }
  for (const body of RETRO_ORDER) {
    if (retrogradePlanets.includes(body)) return body;
  }
  return null;
}

/**
 * Computes Saturn, Uranus, Neptune, and Pluto ecliptic longitudes with per-body error isolation.
 * Lazy-used only by Astrology so Monthly Plan / ICS bundle and runtime stay light.
 */
export function computeOuterPlanets(
  date: Date = new Date(),
): Partial<Record<'saturn' | 'uranus' | 'neptune' | 'pluto', number>> {
  const result: Partial<Record<'saturn' | 'uranus' | 'neptune' | 'pluto', number>> = {};
  const pairs: readonly ['saturn' | 'uranus' | 'neptune' | 'pluto', Astronomy.Body][] = [
    ['saturn', Astronomy.Body.Saturn],
    ['uranus', Astronomy.Body.Uranus],
    ['neptune', Astronomy.Body.Neptune],
    ['pluto', Astronomy.Body.Pluto],
  ];
  for (const [key, body] of pairs) {
    try {
      const vec = Astronomy.GeoVector(body, date, true);
      const ecl = Astronomy.Ecliptic(vec);
      if (Number.isFinite(ecl.elon)) {
        result[key] = normalizeDeg(ecl.elon);
      }
    } catch {
      // Isolate individual outer planet errors so card still works cleanly.
    }
  }
  return result;
}

/**
 * Checks whether a birth date without a known birth time falls on a Sun-sign cusp day
 * (Sun changes sign between 00:00 UTC and 23:59 UTC).
 */
export function isSunSignCuspUncertain(birthDate?: string, hasBirthTime?: boolean): boolean {
  if (!birthDate || hasBirthTime) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return false;
  try {
    const start = new Date(`${birthDate}T00:00:00Z`);
    const end = new Date(`${birthDate}T23:59:00Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return false;
    const signStart = Math.floor(normalizeDeg(Astronomy.SunPosition(start).elon) / 30);
    const signEnd = Math.floor(normalizeDeg(Astronomy.SunPosition(end).elon) / 30);
    return signStart !== signEnd;
  } catch {
    return false;
  }
}

export function getWholeSignMoonHouse(
  moonSign: ZodiacSignId | undefined,
  natal: NatalAnchorInput | null | undefined,
  sunUncertain = false,
): { house: number | null; category: GoalCategory | null; anchor: 'rising' | 'sun' | 'none' } {
  if (!moonSign || !natal) return { house: null, category: null, anchor: 'none' };
  const moonIdx = SIGN_ORDER.indexOf(moonSign);
  if (moonIdx < 0) return { house: null, category: null, anchor: 'none' };

  if (natal.hasBirthTime && natal.ascendant?.sign) {
    const ascIdx = SIGN_ORDER.indexOf(natal.ascendant.sign);
    if (ascIdx >= 0) {
      const house = ((moonIdx - ascIdx + 12) % 12) + 1;
      return { house, category: HOUSE_CATEGORIES[house] ?? null, anchor: 'rising' };
    }
  }
  if (!sunUncertain && natal.sun?.sign) {
    const sunIdx = SIGN_ORDER.indexOf(natal.sun.sign);
    if (sunIdx >= 0) {
      const house = ((moonIdx - sunIdx + 12) % 12) + 1;
      return { house, category: HOUSE_CATEGORIES[house] ?? null, anchor: 'sun' };
    }
  }
  return { house: null, category: null, anchor: 'none' };
}

export function buildSkyContext(
  sky: DailySkySnapshot | null | undefined,
  natal: NatalAnchorInput | null | undefined,
  options: {
    outerLongitudes?: Partial<Record<'saturn' | 'uranus' | 'neptune' | 'pluto', number>>;
    sunUncertain?: boolean;
  } = {},
): SkyContext | null {
  if (!sky) return null;
  const phaseKey = getMoonPhaseKey(sky.moonPhaseDeg);
  const outer = options.outerLongitudes ?? {};
  const bodyLons: Partial<Record<AspectBodyKey, number>> = {
    sun: sky.sun.longitude,
    mercury: sky.mercury.longitude,
    venus: sky.venus.longitude,
    mars: sky.mars.longitude,
    jupiter: sky.jupiter.longitude,
    ...outer,
  };
  const aspect = computeMoonAspect(sky.moon.longitude, bodyLons);
  const activeBodyKey: SkyBodyKey = aspect ? aspect.body : 'moon';
  const activeRetro = resolveActiveRetro(sky.retrogradePlanets, aspect?.body ?? null);
  const houseInfo = getWholeSignMoonHouse(sky.moon.sign, natal, options.sunUncertain ?? false);

  return {
    phaseKey,
    aspect,
    activeBodyKey,
    activeRetro,
    moonHouse: houseInfo.house,
    moonHouseCategory: houseInfo.category,
    houseAnchor: houseInfo.anchor,
    outerLongitudes: outer,
  };
}

export function lookupThemeByKey(themeKey?: string): FocusTheme | undefined {
  if (!themeKey) return undefined;
  const [group, key] = themeKey.split(':');
  if (group === 'body' || group === 'retro' || group === 'phase') {
    return getTheme(group, key);
  }
  return undefined;
}
