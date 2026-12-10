import type { BoardThemeId } from '../types/board';

export interface BoardTheme {
  id: BoardThemeId;
  nameTr: string;
  nameEn: string;
  /** Primary background fill for canvas and export */
  canvasBg: string;
  /** Secondary subtle tone for gradients/texture */
  canvasAccent: string;
  /** Subtle surface grain / texture type */
  texture: 'paper' | 'kraft' | 'cork' | 'linen' | 'starlight';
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
    id: 'soft-linen',
    nameTr: 'Keten & Adaçayı',
    nameEn: 'Soft Linen',
    canvasBg: '#E6EAE4',
    canvasAccent: '#D9DFD6',
    texture: 'linen',
    inkColor: '#1E2620',
    mutedInk: '#5C6B5E',
    swatch: '#DCE3DA',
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
