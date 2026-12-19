/**
 * MINE Journey engine — pure, DOM-free, unit-testable.
 * Campaign definition (static) is kept separate from user progress (stored per board under
 * `BoardState.journeys[campaignId]`). All day math uses the device LOCAL calendar date
 * (Date.UTC of local y/m/d) so there is no UTC drift and no DST off-by-one.
 */

export type DoorType = 'carry' | 'imagine' | 'moment' | 'sky' | 'beginning' | 'future' | 'finale';

export interface CampaignDef {
  id: string;
  /** Local YYYY-MM-DD of door 1 */
  startDate: string;
  doorCount: number;
  /** Days before start when the intro / countdown card appears */
  introDays: number;
  /** Local YYYY-MM-DD after which the studio promo is hidden (direct link keeps working) */
  promoEndDate: string;
  /** Board year that receives campaign writes */
  boardYear: number;
  doors: readonly DoorType[];
}

export const NEWYEAR_2027: CampaignDef = {
  id: 'newyear-2027-7',
  startDate: '2026-12-25',
  doorCount: 7,
  /** Visible with a countdown from Dec 19 (6 days before door 1) */
  introDays: 6,
  promoEndDate: '2027-01-07',
  boardYear: 2027,
  doors: ['carry', 'imagine', 'moment', 'sky', 'beginning', 'future', 'finale'],
};

export const CAMPAIGNS: Record<string, CampaignDef> = { [NEWYEAR_2027.id]: NEWYEAR_2027 };

export type DoorRecordState = 'opened' | 'in_progress' | 'completed' | 'skipped';
export type DoorStatus = 'locked' | 'today' | 'past' | DoorRecordState;

export interface JourneyDoorRecord {
  state: DoorRecordState;
  updatedAt: string;
  openedAt?: string;
  completedAt?: string;
  skippedAt?: string;
  /** Short user answer (≤ 280 chars). Never capsule content. */
  response?: string;
  /** Selected theme key (door 2) */
  theme?: string;
  /** Safe references to items created on the board / plan (idempotency) */
  createdItemId?: string;
  createdStepId?: string;
}

export interface JourneyProgress {
  campaignId: string;
  startedAt: string;
  /** True if the user started after door 1's day */
  lateJoin: boolean;
  doors: Record<string, JourneyDoorRecord>;
  finaleViewedAt?: string;
}

export type JourneysMap = Record<string, JourneyProgress>;

export const MAX_RESPONSE_CHARS = 280;
const DAY_MS = 86_400_000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ID_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
const REF_RE = /^[A-Za-z0-9_.:-]{1,80}$/;
const THEME_RE = /^[a-z]{1,24}$/;

export function parseLocalDate(s: string): { y: number; m: number; d: number } | null {
  const m = DATE_RE.exec(s);
  if (!m) return null;
  const y = +m[1];
  const mo = +m[2];
  const d = +m[3];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
  return { y, m: mo, d };
}

export function localDayKey(now: Date): string {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

function localDayOrdinal(now: Date): number {
  return Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS);
}

function dateOrdinal(s: string): number {
  const p = parseLocalDate(s);
  if (!p) return NaN;
  return Math.round(Date.UTC(p.y, p.m - 1, p.d) / DAY_MS);
}

/** 1 on start day, 0 the day before, 8 on the day after a 7-door campaign … */
export function campaignDayNumber(def: CampaignDef, now: Date): number {
  return localDayOrdinal(now) - dateOrdinal(def.startDate) + 1;
}

export type CampaignPhase = 'hidden' | 'intro' | 'active' | 'post' | 'archived';

export function getCampaignPhase(def: CampaignDef, now: Date): CampaignPhase {
  const day = campaignDayNumber(def, now);
  if (day < 1 - def.introDays) return 'hidden';
  if (day < 1) return 'intro';
  if (day <= def.doorCount) return 'active';
  if (localDayOrdinal(now) <= dateOrdinal(def.promoEndDate)) return 'post';
  return 'archived';
}

/** Studio promo visibility: intro → promo end (direct link works regardless). */
export function isPromoVisible(def: CampaignDef, now: Date): boolean {
  const p = getCampaignPhase(def, now);
  return p === 'intro' || p === 'active' || p === 'post';
}

/** Milliseconds until door 1 opens at LOCAL midnight (0 once started). */
export function msUntilStart(def: CampaignDef, now: Date): number {
  const p = parseLocalDate(def.startDate);
  if (!p) return 0;
  const start = new Date(p.y, p.m - 1, p.d, 0, 0, 0, 0).getTime();
  return Math.max(0, start - now.getTime());
}

export function splitCountdown(ms: number): { days: number; hours: number; minutes: number } {
  const totalMin = Math.ceil(ms / 60000);
  return {
    days: Math.floor(totalMin / 1440),
    hours: Math.floor((totalMin % 1440) / 60),
    minutes: totalMin % 60,
  };
}

export function isDoorUnlocked(def: CampaignDef, door: number, now: Date): boolean {
  if (!Number.isInteger(door) || door < 1 || door > def.doorCount) return false;
  return campaignDayNumber(def, now) >= door;
}

export function getDoorStatus(
  def: CampaignDef,
  progress: JourneyProgress | undefined,
  door: number,
  now: Date
): DoorStatus {
  if (!isDoorUnlocked(def, door, now)) return 'locked';
  const rec = progress?.doors[String(door)];
  if (rec) return rec.state;
  return campaignDayNumber(def, now) === door ? 'today' : 'past';
}

export function startProgress(def: CampaignDef, now: Date): JourneyProgress {
  return {
    campaignId: def.id,
    startedAt: now.toISOString(),
    lateJoin: campaignDayNumber(def, now) > 1,
    doors: {},
  };
}

export type DoorAction = 'open' | 'progress' | 'complete' | 'skip';

export interface DoorPatch {
  response?: string;
  theme?: string;
  createdItemId?: string;
  createdStepId?: string;
}

/**
 * Applies a door transition. Locked doors are rejected (returns the same object).
 * Opening never means completed; completed doors stay completed; skipped doors can be revisited.
 */
export function applyDoorAction(
  def: CampaignDef,
  progress: JourneyProgress | undefined,
  door: number,
  action: DoorAction,
  now: Date,
  patch: DoorPatch = {}
): JourneyProgress | undefined {
  if (!isDoorUnlocked(def, door, now)) return progress;
  const base = progress && progress.campaignId === def.id ? progress : startProgress(def, now);
  const key = String(door);
  const prev = base.doors[key];
  const iso = now.toISOString();
  let state: DoorRecordState;
  if (action === 'open') {
    state = !prev || prev.state === 'skipped' ? 'opened' : prev.state;
  } else if (action === 'progress') {
    state = prev?.state === 'completed' ? 'completed' : 'in_progress';
  } else if (action === 'complete') {
    state = 'completed';
  } else {
    if (prev?.state === 'completed') return base === progress ? progress : base;
    state = 'skipped';
  }
  const clean = sanitizePatch(patch);
  const next: JourneyDoorRecord = {
    ...prev,
    ...clean,
    state,
    updatedAt: iso,
    openedAt: prev?.openedAt ?? iso,
    ...(state === 'completed' ? { completedAt: prev?.completedAt ?? iso } : {}),
    ...(action === 'skip' ? { skippedAt: iso } : {}),
  };
  if (
    prev &&
    action === 'open' &&
    prev.state === next.state &&
    Object.keys(clean).length === 0
  ) {
    return base === progress ? progress : base;
  }
  return { ...base, doors: { ...base.doors, [key]: next } };
}

function sanitizePatch(p: DoorPatch): DoorPatch {
  const out: DoorPatch = {};
  if (typeof p.response === 'string') out.response = p.response.trim().slice(0, MAX_RESPONSE_CHARS);
  if (typeof p.theme === 'string' && THEME_RE.test(p.theme)) out.theme = p.theme;
  if (typeof p.createdItemId === 'string' && REF_RE.test(p.createdItemId)) out.createdItemId = p.createdItemId;
  if (typeof p.createdStepId === 'string' && REF_RE.test(p.createdStepId)) out.createdStepId = p.createdStepId;
  return out;
}

export function countDoors(progress: JourneyProgress | undefined, state: DoorRecordState): number {
  if (!progress) return 0;
  return Object.values(progress.doors).filter((d) => d.state === state).length;
}

const isIso = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
const VALID_STATES = new Set<DoorRecordState>(['opened', 'in_progress', 'completed', 'skipped']);

/** Drops anything invalid; never throws. Unknown campaign IDs are kept if well-formed (forward compatible). */
export function sanitizeJourneys(raw: unknown): JourneysMap | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: JourneysMap = {};
  for (const [cid, val] of Object.entries(raw as Record<string, unknown>).slice(0, 12)) {
    if (!ID_RE.test(cid) || !val || typeof val !== 'object') continue;
    const v = val as Record<string, unknown>;
    if (!isIso(v.startedAt)) continue;
    const doors: Record<string, JourneyDoorRecord> = {};
    const rawDoors = v.doors && typeof v.doors === 'object' ? (v.doors as Record<string, unknown>) : {};
    for (const [k, d] of Object.entries(rawDoors).slice(0, 40)) {
      const n = Number(k);
      if (!Number.isInteger(n) || n < 1 || n > 31 || !d || typeof d !== 'object') continue;
      const r = d as Record<string, unknown>;
      if (!VALID_STATES.has(r.state as DoorRecordState) || !isIso(r.updatedAt)) continue;
      doors[String(n)] = {
        state: r.state as DoorRecordState,
        updatedAt: r.updatedAt,
        ...(isIso(r.openedAt) ? { openedAt: r.openedAt } : {}),
        ...(isIso(r.completedAt) ? { completedAt: r.completedAt } : {}),
        ...(isIso(r.skippedAt) ? { skippedAt: r.skippedAt } : {}),
        ...sanitizePatch(r as DoorPatch),
      };
    }
    out[cid] = {
      campaignId: cid,
      startedAt: v.startedAt,
      lateJoin: v.lateJoin === true,
      doors,
      ...(isIso(v.finaleViewedAt) ? { finaleViewedAt: v.finaleViewedAt } : {}),
    };
  }
  return Object.keys(out).length ? out : undefined;
}

const STATE_RANK: Record<DoorRecordState, number> = { opened: 0, skipped: 1, in_progress: 2, completed: 3 };

/** Non-destructive merge (multi-device / multi-tab): completed wins, otherwise newest update wins. */
export function mergeJourneys(a?: JourneysMap, b?: JourneysMap): JourneysMap | undefined {
  if (!a) return b;
  if (!b) return a;
  const out: JourneysMap = { ...a };
  for (const [cid, pb] of Object.entries(b)) {
    const pa = out[cid];
    if (!pa) {
      out[cid] = pb;
      continue;
    }
    const doors: Record<string, JourneyDoorRecord> = { ...pa.doors };
    for (const [k, db] of Object.entries(pb.doors)) {
      const da = doors[k];
      if (!da) {
        doors[k] = db;
        continue;
      }
      const aDone = da.state === 'completed';
      const bDone = db.state === 'completed';
      let win = da;
      let lose = db;
      if (bDone && !aDone) [win, lose] = [db, da];
      else if (aDone === bDone && Date.parse(db.updatedAt) > Date.parse(da.updatedAt)) [win, lose] = [db, da];
      else if (aDone === bDone && db.updatedAt === da.updatedAt && STATE_RANK[db.state] > STATE_RANK[da.state])
        [win, lose] = [db, da];
      doors[k] = {
        ...lose,
        ...win,
        createdItemId: win.createdItemId ?? lose.createdItemId,
        createdStepId: win.createdStepId ?? lose.createdStepId,
      };
    }
    out[cid] = {
      ...pa,
      startedAt: Date.parse(pb.startedAt) < Date.parse(pa.startedAt) ? pb.startedAt : pa.startedAt,
      lateJoin: pa.lateJoin && pb.lateJoin,
      doors,
      finaleViewedAt: pa.finaleViewedAt ?? pb.finaleViewedAt,
    };
  }
  return out;
}

export interface BoardRef {
  id: string;
  year: number;
  journeys?: JourneysMap;
}

export type BoardResolution =
  | { kind: 'bound'; boardId: string }
  | { kind: 'candidate'; boardId: string }
  | { kind: 'none' };

/**
 * Picks the board that receives campaign writes. A board already holding progress for this campaign
 * is always preferred (stable across board switches). Never returns a board of another year.
 */
export function resolveJourneyBoard(
  def: CampaignDef,
  boards: readonly BoardRef[],
  activeBoardId: string
): BoardResolution {
  const bound = boards.find((b) => b.year === def.boardYear && b.journeys?.[def.id]);
  if (bound) return { kind: 'bound', boardId: bound.id };
  const active = boards.find((b) => b.id === activeBoardId && b.year === def.boardYear);
  if (active) return { kind: 'candidate', boardId: active.id };
  const any = boards.find((b) => b.year === def.boardYear);
  return any ? { kind: 'candidate', boardId: any.id } : { kind: 'none' };
}

/** Anonymous campaign link: no username, board ID or answers. */
export function buildCampaignShareUrl(origin: string, campaignId: string): string {
  return `${origin.replace(/\/+$/, '')}/?journey=${encodeURIComponent(campaignId)}&ref=share`;
}

/** Reads `?journey=<id>` / `#journey` deep links; returns a known campaign id or null. */
export function parseJourneyLink(search: string, hash: string): { campaignId: string; referral: boolean } | null {
  const h = hash.toLowerCase();
  if (h === '#journey' || h === '#advent') return { campaignId: NEWYEAR_2027.id, referral: false };
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(search);
  } catch {
    return null;
  }
  const id = params.get('journey');
  if (!id) return null;
  const def = CAMPAIGNS[id] ?? (id === '1' ? NEWYEAR_2027 : null);
  if (!def) return null;
  return { campaignId: def.id, referral: params.get('ref') === 'share' };
}

/** Dedupe key store (localStorage-like). Returns true the first time a key is seen. */
export function markOnce(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined,
  storageKey: string,
  key: string
): boolean {
  if (!storage) return true;
  try {
    const raw = storage.getItem(storageKey);
    const list: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    if (Array.isArray(list) && list.includes(key)) return false;
    const next = [...(Array.isArray(list) ? list : []), key].slice(-200);
    storage.setItem(storageKey, JSON.stringify(next));
    return true;
  } catch {
    return true;
  }
}

/** localStorage key holding campaign IDs whose house the user has already seen once. Independent of progress. */
export const JOURNEY_INTRO_SEEN_KEY = 'mine_journey_intro_seen_v1';

/** True if `key` was already recorded by `markOnce` under `storageKey` (read-only). */
export function hasMark(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  storageKey: string,
  key: string
): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(storageKey);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) && list.includes(key);
  } catch {
    return false;
  }
}

export interface EntrySummary {
  phase: CampaignPhase;
  /** Countdown to door 1 (intro only) */
  countdown: { days: number; hours: number; minutes: number };
  /** Door number for today (active only, otherwise 0) */
  todayDoor: number;
  todayStatus: DoorStatus | null;
  /** Unlocked doors (today + earlier) the user has not opened yet */
  unopened: number;
  completed: number;
}

/** Pure data for the compact studio card: countdown before Dec 25, today's door + unopened doors after. */
export function getEntrySummary(def: CampaignDef, progress: JourneyProgress | undefined, now: Date): EntrySummary {
  const phase = getCampaignPhase(def, now);
  const day = campaignDayNumber(def, now);
  let unopened = 0;
  for (let n = 1; n <= def.doorCount; n++) {
    const st = getDoorStatus(def, progress, n, now);
    if (st === 'today' || st === 'past') unopened++;
  }
  const active = phase === 'active';
  return {
    phase,
    countdown: splitCountdown(msUntilStart(def, now)),
    todayDoor: active ? day : 0,
    todayStatus: active ? getDoorStatus(def, progress, day, now) : null,
    unopened,
    completed: countDoors(progress, 'completed'),
  };
}
