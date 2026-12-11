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

export type DecorationStyle = 'none' | 'tape-top' | 'tape-corners' | 'pin';

export type TapeColorId = 'cream' | 'kraft' | 'sage' | 'rose' | 'gold' | 'ink';

export type BorderStyle = 'none' | 'minimal' | 'polaroid' | 'sticker';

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
  shadow: boolean;
  locked?: boolean;
  isSticker?: boolean;
  /** Caption shown on polaroid or text note */
  caption?: string;
  /** Text item properties */
  text?: string;
  fontFamily?: TextFontFamily;
  textColor?: string;
  textBg?: 'none' | 'paper' | 'dark';
  fontSize?: number;
  /** Vision Board Goal Metadata (also editable on the 3D flip backside) */
  goalTitle?: string;
  goalWhy?: string;
  goalCategory?: GoalCategory;
  targetMonth?: number; // 1..12 (2027)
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
  message: string;
  unlockDate: string; // YYYY-MM-DD (default e.g. 2028-01-01)
  sealedAt: string; // ISO timestamp
  openedAt?: string; // ISO timestamp once wax seal is opened
  promises?: string[];
  /** Early-unlock protection mode: strong passcode or strict date-only lock */
  lockMode?: 'passcode' | 'strict';
  /** Salted SHA-256 digest of early-break passcode (never plaintext) */
  passcodeHash?: string;
  /** Random hex salt for passcode verification */
  passcodeSalt?: string;
}

export type MonthlyStepSource = 'board-prep' | 'board-target' | 'board-review' | 'rhythm' | 'custom';

export interface MonthlyActionStep {
  id: string;
  month: number; // 1..12
  category: GoalCategory;
  title: string;
  completed: boolean;
  linkedItemId?: string;
  source?: MonthlyStepSource;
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

export interface BoardState {
  id: string;
  title: string;
  year: number;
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
  showClockSafeZone: boolean;
  soundEnabled: boolean;
  sealedAt?: string;
  personalMantra?: string;
  /** Sealed wax-envelope letter to future self */
  timeCapsule?: TimeCapsuleLetter;
  monthlySteps: MonthlyActionStep[];
  astro: AstroProfile;
}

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
