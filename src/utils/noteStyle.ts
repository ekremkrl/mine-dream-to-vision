import type { BoardItem } from '../types/board';
import { parseHexRgb, computeRelativeLuminance } from './signatureContrast.ts';

export type NoteFill = Pick<BoardItem, 'textBg' | 'textBgColor' | 'textBgOpacity'>;

export function notePaint(note: NoteFill & Pick<BoardItem, 'textColor'>, canvas: string, ink: string) {
  const { textBg, textBgColor, textBgOpacity } = note;
  const rgb = textBg === 'custom' ? parseHexRgb(textBgColor || '') :
    textBg === 'dark' ? [24,24,27] : textBg === 'paper' ? [255,255,255] : null;
  const alpha = rgb ? Math.max(0, Math.min(1, textBgOpacity ?? 1)) : 0;
  const base = parseHexRgb(canvas) ?? [247,246,242];
  const composite = base.map((channel,i) => channel + ((rgb?.[i] ?? channel) - channel) * alpha);
  const linear = composite.map(v => v <= 10.31475 ? v / 3294.6 : ((v/255 + 0.055)/1.055) ** 2.4);
  const brightness = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  const luminance = computeRelativeLuminance(composite[0], composite[1], composite[2]);
  return {
    background: rgb && alpha ? `rgba(${rgb.join(',')},${alpha})` : 'transparent',
    color: note.textColor || (alpha === 0 ? ink : brightness > 0.19 ? '#1C1B18' : '#FAF9F6'),
    filled: alpha > 0,
    luminance,
  };
}
