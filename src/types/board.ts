import type { JourneysMap } from '../utils/journey/engine.ts';

export type Language = 'tr' | 'en';

export type ActiveTab = 'studio' | 'plan' | 'astrology' | 'capsule';

export type BoardThemeId =
  | 'minimalist'
  | 'warm-paper'
  | 'corkboard'
  | 'soft-linen'
  | 'blush-atelier'
  | 'travertine'
  | 'cream-grid'
  | 'coastal-mist'
  | 'espresso-velvet'
  | 'deep-matcha'
  | 'burgundy-wine'
  | 'starlight';

export type BoardRatioId = 'desktop' | 'phone' | 'poster';

export type GoalCategory =
  | 'career'
  | 'finance'
  | 'wellness'
  | 'travel'
  | 'love'
  | 'growth';

export type GoalState = 'inspiration' | 'dream' | 'active';

export type PlanKind =
  | 'purchase'
  | 'trip'
  | 'habit'
  | 'performance'
  | 'savings'
  | 'project'
  | 'skill'
  | 'relationship'
  | 'home'
  | 'pet'
  | 'general';

export type MetaSource = 'suggested' | 'manual';

export type StepEditedField = 'title' | 'month' | 'category' | 'order';

export type DecorationStyle = 'none' | 'tape-top' | 'tape-corners' | 'pin';

export type TapeColorId = 'cream' | 'kraft' | 'sage' | 'rose' | 'gold' | 'ink';

export type BorderStyle = 'none' | 'minimal' | 'polaroid' | 'sticker';

export type BoardClipShape = 'none' | 'arch' | 'circle' | 'rounded' | 'organic' | 'torn';

export type AppliedCutoutShape =
  | 'arch'
  | 'polaroid'
  | 'circle'
  | 'rounded'
  | 'organic'
  | 'heart'
  | 'torn';

export type TextFontFamily = 'serif' | 'sans' | 'handwriting' | 'mono' | 'display';

export type BoardFilterId = 'none' | 'portra' | 'editorial-bw' | 'soft-pastel' | 'cinema';

export interface QuadPoint {
  x: number; // normalized around [0..1] relative to item width
  y: number; // normalized around [0..1] relative to item height
}

/** Four corners in order: Top-Left, Top-Right, Bottom-Right, Bottom-Left */
export type QuadCorners = [QuadPoint, QuadPoint, QuadPoint, QuadPoint];

export const DEFAULT_CORNERS: QuadCorners = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export interface BoardItem {
  id: string;
  type: 'image' | 'text';
  x: number; // canvas coordinate (in logical board px)
  y: number;
  width: number;
  height: number;
  rotation: number; // degrees
  zIndex: number;
  /** Original uploaded image data URL (kept so user can re-cut non-destructively) */
  originalSrc?: string;
  /** Active displayed image data URL (cutout or original) */
  src?: string;
  /** 4-corner free-transform offsets for perspective / shape warping */
  corners: QuadCorners;
  flipX?: boolean;
  decoration: DecorationStyle;
  tapeColor?: TapeColorId;
  borderStyle: BorderStyle;
  /** Optional non-destructive editorial frame mask (arch, torn, circle, organic, rounded) */
  clipShape?: BoardClipShape;
  /** Last manually baked CutoutModal shape so reopening Shape Studio highlights it cleanly */
  appliedShape?: AppliedCutoutShape;
  shadow: boolean;
  /** Optional editorial transparency (0.15..1, defaults to 1) */
  opacity?: number;
  locked?: boolean;
  isSticker?: boolean;
  /** Editorial sticker catalog ID so bilingual SVG stickers localize on TR <-> EN switch */
  stickerId?: string;
  /** Caption shown on polaroid or text note */
  caption?: string;
  /** Text item properties */
  text?: string;
  fontFamily?: TextFontFamily;
  textColor?: string;
  textBg?: 'none' | 'paper' | 'dark' | 'custom';
  textBgColor?: string;
  textBgOpacity?: number;
  fontSize?: number;
  /** Vision Board Goal Metadata (also editable on the 3D flip backside) */
  goalTitle?: string;
  goalWhy?: string;
  goalCategory?: GoalCategory;
  targetMonth?: number; // 1..12
  /** V2 Monthly Plan lifecycle: inspiration (default) -> dream (saved note) -> active (user approved into plan) */
  goalState?: GoalState;
  planKind?: PlanKind;
  kindSource?: MetaSource;
  categorySource?: MetaSource;
  monthSource?: MetaSource;
  /** Anchored start month (1..12) recorded when activated so calendar rollover never rewrites past tasks */
  planStartMonth?: number;
  /** Optional plural/we tone hint preserved when user selects a collaborative intent */
  planTone?: 'singular' | 'plural';
  achieved?: boolean;
  /** Real-life proof photo & memory when the dream came true (Before/After Story Card) */
  achievedPhotoSrc?: string;
  achievedDate?: string; // YYYY-MM-DD
  achievedNote?: string;
  /** Special flag for the user's own centerpiece portrait ("Final Step") */
  isSelfPortrait?: boolean;
  warmHarmony?: boolean;
}

export interface TimeCapsuleLetter {
  /** Empty string ("") while cryptographically sealed; populated only once unsealed (or legacy pre-V3) */
  message: string;
  unlockDate: string; // YYYY-MM-DD (default e.g. 2028-01-01)
  sealedAt: string; // ISO timestamp
  openedAt?: string; // ISO timestamp once wax seal is opened
  promises?: string[];
  /** Early-unlock protection mode: strong passcode + timelock, or strict timelock-only */
  lockMode?: 'passcode' | 'strict';
  /** V3.0 AES-256-GCM ciphertext (base64) of { message, promises } — zero plaintext at rest */
  encryptedPayload?: string;
  /** V3.0 12-byte AES-GCM IV (base64) for encryptedPayload */
  payloadIv?: string;
  /** V3.0 League of Entropy quicknet round number for unlockDate 00:00 local time */
  timelockRound?: number;
  /** V3.0 BLS12-381 Fujisaki-Okamoto IBE wrapped 32-byte CEK (base64) — unlocks with ZERO passcode on unlock day */
  timelockWrappedKey?: string;
  /** V3.0 Optional PBKDF2 (210k SHA-256) + AES-256-GCM wrapped 32-byte CEK (base64) for early break */
  passcodeWrappedKey?: string;
  /** V3.0 12-byte AES-GCM IV (base64) for passcodeWrappedKey */
  passcodeWrapIv?: string;
  /** V3.0 PBKDF2 iteration count (210000) */
  pbkdf2Iterations?: number;
  /** V3.9 Envelope version (2 = AES-GCM with metadata AAD binding unlockDate|lockMode|timelockRound) */
  cryptoVersion?: number;
  /** Legacy V2.5 salted SHA-256 digest (kept only for backward compatibility with pre-V3 capsules) */
  passcodeHash?: string;
  /** 16-byte CSPRNG hex salt for PBKDF2 / legacy passcode verification */
  passcodeSalt?: string;
}

export type MonthlyStepSource =
  | 'board-prep'
  | 'board-target'
  | 'board-review'
  | 'board-stage'
  | 'rhythm'
  | 'custom';

export interface MonthlyActionStep {
  id: string;
  month: number; // 1..12
  category: GoalCategory;
  title: string;
  completed: boolean;
  linkedItemId?: string;
  source?: MonthlyStepSource;
  /** V2 stable logical stage key (scoped to item + semantic stage; independent of title/lang/order) */
  stageKey?: string;
  /** V2 bilingual template key so unedited system steps localize cleanly on TR <-> EN switch */
  templateKey?: string;
  /** V2 field-level user edit protection */
  editedFields?: StepEditedField[];
  /** Optional explicit user sort order within a month */
  order?: number;
  /** True only when completion was automatically set by sealing/achieving the linked board photo */
  autoCompletedBySeal?: boolean;
  /** Preserved goal title context when a linked photo is removed while keeping a completed/manual step */
  detachedGoalTitle?: string;
}

export interface AstroProfile {
  enabled: boolean;
  birthDate: string; // YYYY-MM-DD (optional)
  birthTime?: string; // HH:MM (optional for Ascendant)
  birthCityId?: string; // city id for Ascendant lat/lon
  zodiacSign: ZodiacSignId;
}

export type ZodiacSignId =
  | 'aries'
  | 'taurus'
  | 'gemini'
  | 'cancer'
  | 'leo'
  | 'virgo'
  | 'libra'
  | 'scorpio'
  | 'sagittarius'
  | 'capricorn'
  | 'aquarius'
  | 'pisces';

export type RitualFrequency = 'daily' | 'weekly' | 'lunar_monthly';

export interface VisionRitualState {
  enabled: boolean;
  frequency: RitualFrequency;
  /** Local reminder time in HH:MM (24h), default "08:30" */
  time: string;
  /** Local YYYY-MM-DD dates on which user completed their 15s focus check-in */
  checkedInDates: string[];
  /** Most recent local YYYY-MM-DD date user engaged with ritual */
  lastActiveDate?: string;
  /** True once smart fatigue brake stepped daily -> weekly */
  fatigueAutoStepped?: boolean;
  /** ISO timestamp of last recurring calendar alarm export/sync */
  calendarSyncedAt?: string;
}

export interface BoardState {
  id: string;
  title: string;
  year: number;
  /** Optional custom period label (e.g. "2027", "90 Days", "Summer", "Our Year") */
  periodLabel?: string;
  updatedAt: string;
  themeId: BoardThemeId;
  /** Optional analog film harmony filter applied uniformly across all board photos */
  boardFilter?: BoardFilterId;
  /** Optional custom solid background hex color overriding the selected theme fill */
  customBgColor?: string;
  /** Optional custom background wallpaper image data URL */
  customBgImage?: string;
  /** Whether to show the subtle bottom-right MINE watermark on live canvas (default true) */
  showSignature?: boolean;
  ratioId: BoardRatioId;
  items: BoardItem[];
  /** Per-aspect-ratio saved item geometry so Desktop <-> Phone <-> Poster switching never shrinks or loses custom placement */
  ratioLayouts?: RatioLayoutsMap;
  showClockSafeZone: boolean;
  soundEnabled: boolean;
  sealedAt?: string;
  personalMantra?: string;
  /** Sealed wax-envelope letter to future self */
  timeCapsule?: TimeCapsuleLetter;
  /** Personalized Daily/Weekly/Lunar vision ritual & streak state */
  ritual?: VisionRitualState;
  /** Monthly Plan engine version: undefined/1 = Legacy board (never auto-mutated); 2 = Monthly Plan V2 */
  plannerVersion?: 1 | 2;
  /** Schema version for stale-client / older-PWA write protection (2 = Monthly Plan V2) */
  schemaVersion?: number;
  /** Persistently dismissed auto-step stageKeys/IDs so refresh/resync never resurrects deleted steps */
  dismissedStageKeys?: string[];
  monthlySteps: MonthlyActionStep[];
  astro: AstroProfile;
  /** Optional seasonal journey progress keyed by campaign ID (e.g. 'newyear-2027-7') */
  journeys?: JourneysMap;
}

export interface RatioItemLayout {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  fontSize?: number;
}

export type RatioLayoutsMap = Partial<Record<BoardRatioId, Record<string, RatioItemLayout>>>;

export interface WorkspaceState {
  activeBoardId: string;
  boards: BoardState[];
}

export interface BoardDimensions {
  width: number;
  height: number;
  labelTr: string;
  labelEn: string;
  ratioLabel: string;
}

export const BOARD_RATIOS: Record<BoardRatioId, BoardDimensions> = {
  desktop: {
    width: 1200,
    height: 750,
    labelTr: 'Masaüstü',
    labelEn: 'Desktop',
    ratioLabel: '16:10',
  },
  phone: {
    width: 630,
    height: 1120,
    labelTr: 'Telefon Kilit Ekranı',
    labelEn: 'Phone Lock Screen',
    ratioLabel: '9:16',
  },
  poster: {
    width: 900,
    height: 1125,
    labelTr: 'Poster / Sosyal',
    labelEn: 'Poster / Share',
    ratioLabel: '4:5',
  },
};

/** Returns the board's active display period (custom periodLabel if set, else numeric year) */
export function getBoardPeriodLabel(board: Pick<BoardState, 'periodLabel' | 'year'>): string {
  const custom = board.periodLabel?.trim();
  return custom ? custom : String(board.year);
}

/** Converts a board period label into a clean ASCII-safe filename slug */
export function toFilenamePeriodSlug(label: string): string {
  const slug = label
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return slug || 'Vision';
}

