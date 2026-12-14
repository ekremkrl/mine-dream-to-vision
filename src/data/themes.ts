import type { BoardState, BoardThemeId } from '../types/board';

export type ThemeTextureType =
  | 'paper'
  | 'kraft'
  | 'cork'
  | 'linen'
  | 'blush'
  | 'stone'
  | 'dotgrid'
  | 'mist'
  | 'velvet'
  | 'matcha'
  | 'wine'
  | 'starlight';

export interface BoardTheme {
  id: BoardThemeId;
  nameTr: string;
  nameEn: string;
  /** Primary background fill for canvas and export */
  canvasBg: string;
  /** Secondary subtle tone for gradients/texture */
  canvasAccent: string;
  /** Subtle surface grain / texture type */
  texture: ThemeTextureType;
  /** Ink color used for default text & watermark */
  inkColor: string;
  mutedInk: string;
  swatch: string;
  isDark?: boolean;
}

export const BOARD_THEMES: BoardTheme[] = [
  {
    id: 'minimalist',
    nameTr: 'Minimalist',
    nameEn: 'Minimalist',
    canvasBg: '#F7F5F0',
    canvasAccent: '#EFECE5',
    texture: 'paper',
    inkColor: '#1C1B18',
    mutedInk: '#78756E',
    swatch: '#F7F5F0',
  },
  {
    id: 'warm-paper',
    nameTr: 'Sıcak Kağıt',
    nameEn: 'Warm Paper',
    canvasBg: '#EFE6D8',
    canvasAccent: '#E4D7C3',
    texture: 'kraft',
    inkColor: '#2B231B',
    mutedInk: '#7C6C5A',
    swatch: '#EAE0D0',
  },
  {
    id: 'cream-grid',
    nameTr: 'Noktalı Planlayıcı',
    nameEn: 'Dot Grid',
    canvasBg: '#FBF7EA',
    canvasAccent: '#F3ECD8',
    texture: 'dotgrid',
    inkColor: '#23201A',
    mutedInk: '#807664',
    swatch: '#F8F2DF',
  },
  {
    id: 'blush-atelier',
    nameTr: 'Pudra Atölye',
    nameEn: 'Blush Atelier',
    canvasBg: '#F6EAE7',
    canvasAccent: '#EDDCD7',
    texture: 'blush',
    inkColor: '#2E2020',
    mutedInk: '#836766',
    swatch: '#F1DFDA',
  },
  {
    id: 'travertine',
    nameTr: 'Traverten Taş',
    nameEn: 'Travertine',
    canvasBg: '#E7E2D9',
    canvasAccent: '#D9D2C6',
    texture: 'stone',
    inkColor: '#24211D',
    mutedInk: '#6E685F',
    swatch: '#DFD9CE',
  },
  {
    id: 'soft-linen',
    nameTr: 'Keten & Adaçayı',
    nameEn: 'Linen & Sage',
    canvasBg: '#E6EAE4',
    canvasAccent: '#D9DFD6',
    texture: 'linen',
    inkColor: '#1E2620',
    mutedInk: '#5C6B5E',
    swatch: '#DCE3DA',
  },
  {
    id: 'coastal-mist',
    nameTr: 'Sahil Sisi',
    nameEn: 'Coastal Mist',
    canvasBg: '#E5ECF0',
    canvasAccent: '#D5E1E8',
    texture: 'mist',
    inkColor: '#1C262E',
    mutedInk: '#5D6E7B',
    swatch: '#DAE4EB',
  },
  {
    id: 'corkboard',
    nameTr: 'Mantar Pano',
    nameEn: 'Corkboard',
    canvasBg: '#C8A57E',
    canvasAccent: '#B79168',
    texture: 'cork',
    inkColor: '#2B1F14',
    mutedInk: '#59422C',
    swatch: '#C49E75',
  },
  {
    id: 'espresso-velvet',
    nameTr: 'Espresso Kadife',
    nameEn: 'Espresso Velvet',
    canvasBg: '#2B221D',
    canvasAccent: '#1F1814',
    texture: 'velvet',
    inkColor: '#F5EFE6',
    mutedInk: '#BCAFA1',
    swatch: '#2D231E',
    isDark: true,
  },
  {
    id: 'deep-matcha',
    nameTr: 'Derin Matcha',
    nameEn: 'Deep Matcha',
    canvasBg: '#202D24',
    canvasAccent: '#18221B',
    texture: 'matcha',
    inkColor: '#F1F3EE',
    mutedInk: '#A3B4A6',
    swatch: '#223127',
    isDark: true,
  },
  {
    id: 'burgundy-wine',
    nameTr: 'Bordo Editoryal',
    nameEn: 'Burgundy Wine',
    canvasBg: '#3A1D24',
    canvasAccent: '#2A1419',
    texture: 'wine',
    inkColor: '#F7EEF0',
    mutedInk: '#C9A9B0',
    swatch: '#422129',
    isDark: true,
  },
  {
    id: 'starlight',
    nameTr: 'Gece Gökyüzü',
    nameEn: 'Starlight',
    canvasBg: '#161920',
    canvasAccent: '#1E232D',
    texture: 'starlight',
    inkColor: '#F3EEE3',
    mutedInk: '#A3A8B4',
    swatch: '#1A1E27',
    isDark: true,
  },
];

export function getThemeById(id: BoardThemeId): BoardTheme {
  return BOARD_THEMES.find((t) => t.id === id) || BOARD_THEMES[0];
}

function isHexColorDark(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.48;
}

/**
 * Resolves the effective board theme taking optional custom background color into account,
 * automatically adjusting ink contrast so text and signatures always remain crisp.
 */
export function resolveBoardTheme(
  state: Pick<BoardState, 'themeId' | 'customBgColor' | 'customBgImage'>
): BoardTheme {
  const base = getThemeById(state.themeId);
  if (state.customBgColor) {
    const dark = isHexColorDark(state.customBgColor);
    return {
      ...base,
      canvasBg: state.customBgColor,
      canvasAccent: state.customBgColor,
      swatch: state.customBgColor,
      isDark: dark,
      inkColor: dark ? '#F5F1E9' : '#1C1B18',
      mutedInk: dark ? 'rgba(245, 241, 233, 0.72)' : 'rgba(28, 27, 24, 0.62)',
    };
  }
  return base;
}
