import { BOARD_RATIOS } from '../types/board.ts';
import { clampItemToBoardBounds } from './boardBounds.ts';
import type {
  BoardClipShape,
  BoardFilterId,
  BoardItem,
  BoardRatioId,
  BoardState,
  BoardThemeId,
  BorderStyle,
  DecorationStyle,
  GoalCategory,
  Language,
  TapeColorId,
  TextFontFamily,
} from '../types/board';

const VALID_THEMES = new Set<BoardThemeId>([
  'minimalist',
  'warm-paper',
  'corkboard',
  'soft-linen',
  'blush-atelier',
  'travertine',
  'cream-grid',
  'coastal-mist',
  'espresso-velvet',
  'deep-matcha',
  'burgundy-wine',
  'starlight',
]);

const VALID_FILTERS = new Set<BoardFilterId>([
  'none',
  'portra',
  'editorial-bw',
  'soft-pastel',
  'cinema',
]);

const VALID_RATIOS = new Set<BoardRatioId>(['desktop', 'phone', 'poster']);
const VALID_DECORATIONS = new Set<DecorationStyle>(['none', 'tape-top', 'tape-corners', 'pin']);
const VALID_TAPE_COLORS = new Set<TapeColorId>(['cream', 'kraft', 'sage', 'rose', 'gold', 'ink']);
const VALID_BORDERS = new Set<BorderStyle>(['none', 'minimal', 'polaroid', 'sticker']);
const VALID_CLIP_SHAPES = new Set<BoardClipShape>(['arch', 'circle', 'rounded', 'organic', 'torn']);
const VALID_FONTS = new Set<TextFontFamily>(['serif', 'sans', 'handwriting', 'mono', 'display']);
const VALID_CATEGORIES = new Set<GoalCategory>([
  'career',
  'finance',
  'wellness',
  'travel',
  'love',
  'growth',
]);

const ALLOWED_LOCAL_SAMPLES = new Set([
  'villa.jpg',
  'studio.jpg',
  'wellness.jpg',
  'travel.jpg',
  'freedom.jpg',
]);

// Backward-compatible healing for any #layout= links created before v3.9.0
const LEGACY_SAMPLE_ALIASES: Record<string, string> = {
  'coastal-villa.jpg': 'villa.jpg',
  'creative-studio.jpg': 'studio.jpg',
  'wellness-sunrise.jpg': 'wellness.jpg',
  'travel-amalfi.jpg': 'travel.jpg',
  'financial-freedom.jpg': 'freedom.jpg',
};

function resolveLocalSampleFile(name: string): string | null {
  const mapped = LEGACY_SAMPLE_ALIASES[name] || name;
  return ALLOWED_LOCAL_SAMPLES.has(mapped) ? mapped : null;
}

const CATEGORY_FALLBACK_SAMPLE: Record<GoalCategory, string> = {
  career: 'studio.jpg',
  finance: 'freedom.jpg',
  wellness: 'wellness.jpg',
  travel: 'travel.jpg',
  love: 'villa.jpg',
  growth: 'villa.jpg',
};

const PEXELS_ID_RE = /pexels-photo-(\d{4,12})\.(?:jpe?g|png|webp)/i;
const SAMPLE_FILE_RE = /(?:^|\/)samples\/([a-z0-9_-]+\.jpg)(?:\?.*)?$/i;
const SAFE_HEX_RE = /^#[0-9a-fA-F]{3,8}$/;
const MAX_HASH_PAYLOAD_CHARS = 12_000;
const MAX_SHARED_ITEMS = 16;

export interface CompactSharedItem {
  k: 'px' | 'sm' | 'st' | 'sl' | 'tx';
  x: number;
  y: number;
  w: number;
  h: number;
  r?: number;
  z: number;
  op?: number;
  dc?: DecorationStyle;
  tc?: TapeColorId;
  bs?: BorderStyle;
  cs?: BoardClipShape;
  sh?: 0 | 1;
  fx?: 1;
  // Content refs
  px?: string; // Pexels numeric ID
  sm?: string; // Local sample filename
  st?: string; // Built-in stickerId
  // Text note fields
  tx?: string;
  ff?: TextFontFamily;
  tb?: 'none' | 'paper' | 'dark' | 'custom';
  bc?: string;
  ba?: number;
  cl?: string;
  fs?: number;
  // Optional metadata
  gt?: string;
  cap?: string;
  gc?: GoalCategory;
  tm?: number;
}

export interface SharedLayoutPayload {
  v: 1;
  t: string; // Board title
  pl?: string; // Period label
  th: BoardThemeId;
  bf?: BoardFilterId;
  rt: BoardRatioId;
  mn?: string; // Personal mantra
  it: CompactSharedItem[];
  pc?: number; // Number of private photos replaced with placeholder slots
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  try {
    if (typeof atob === 'function') {
      const bin = atob(padded);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(padded, 'base64'));
  } catch {
    return null;
  }
}

async function deflateBytes(raw: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([new Uint8Array(raw)])
      .stream()
      .pipeThrough(new CompressionStream('deflate-raw'));
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

const MAX_INFLATED_BYTES = 64_000;

async function inflateBytes(compressed: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  try {
    const stream = new Blob([new Uint8Array(compressed)])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_INFLATED_BYTES) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }

    const out = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } catch {
    if (reader) {
      await reader.cancel().catch(() => {});
    }
    return null;
  }
}

function clampNum(raw: unknown, min: number, max: number, fallback: number): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanStr(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : undefined;
}

export interface ShareLayoutOptions {
  /**
   * When false, strips personal mantra, goal titles, photo captions, and personal text notes
   * so only the visual layout geometry, theme, stickers & public photo slots are shared.
   */
  includePersonalText?: boolean;
}

/**
 * Extracts a privacy-safe compact layout from any BoardState.
 * Private local photos (`data:` uploads / camera selfies) are NEVER included in the URL —
 * they become aesthetic category-matched slots so friends can drop in their own photos.
 */
export function buildSharedLayoutPayload(
  board: BoardState,
  options: ShareLayoutOptions = {}
): SharedLayoutPayload {
  const includePersonalText = options.includePersonalText ?? true;
  let privateCount = 0;
  const sorted = [...board.items]
    .sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0))
    .slice(0, MAX_SHARED_ITEMS);

  const items: CompactSharedItem[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const it = sorted[i];
    const base: Omit<CompactSharedItem, 'k'> = {
      x: Math.round(it.x),
      y: Math.round(it.y),
      w: Math.round(it.width),
      h: Math.round(it.height),
      z: i + 1,
      ...(Math.abs(it.rotation) >= 0.2 ? { r: +it.rotation.toFixed(1) } : {}),
      ...(it.opacity !== undefined && it.opacity < 0.99 ? { op: +it.opacity.toFixed(2) } : {}),
      ...(it.decoration !== 'none' ? { dc: it.decoration } : {}),
      ...(it.tapeColor && it.tapeColor !== 'cream' ? { tc: it.tapeColor } : {}),
      ...(it.borderStyle !== 'none' ? { bs: it.borderStyle } : {}),
      ...(it.clipShape && it.clipShape !== 'none' && VALID_CLIP_SHAPES.has(it.clipShape)
        ? { cs: it.clipShape }
        : {}),
      ...(it.shadow === false ? { sh: 0 as const } : {}),
      ...(it.flipX ? { fx: 1 as const } : {}),
      ...(includePersonalText && it.goalTitle ? { gt: it.goalTitle.trim().slice(0, 64) } : {}),
      ...(includePersonalText && it.caption ? { cap: it.caption.trim().slice(0, 48) } : {}),
      ...(it.goalCategory ? { gc: it.goalCategory } : {}),
      ...(it.targetMonth ? { tm: Math.max(1, Math.min(12, Math.round(it.targetMonth))) } : {}),
    };

    if (it.type === 'text') {
      if (!includePersonalText) {
        continue;
      }
      items.push({
        ...base,
        k: 'tx',
        tx: (it.text || '').trim().slice(0, 140),
        ff: it.fontFamily || 'serif',
        tb: it.textBg || 'none',
        ...(it.textBg === 'custom' && it.textBgColor && /^#[0-9a-f]{6}$/i.test(it.textBgColor) ? {bc: it.textBgColor} : {}),
        ...(it.textBgOpacity != null && it.textBgOpacity < 1 ? {ba: it.textBgOpacity} : {}),
        ...(it.textColor && SAFE_HEX_RE.test(it.textColor) ? { cl: it.textColor } : {}),
        ...(it.fontSize ? { fs: Math.round(it.fontSize) } : {}),
      });
      continue;
    }

    if (it.isSticker && it.stickerId) {
      items.push({ ...base, k: 'st', st: it.stickerId.slice(0, 40) });
      continue;
    }

    const src = it.originalSrc || it.src || '';
    const pexelsMatch = src.match(PEXELS_ID_RE);
    if (pexelsMatch) {
      items.push({ ...base, k: 'px', px: pexelsMatch[1] });
      continue;
    }

    const sampleMatch = src.match(SAMPLE_FILE_RE);
    const resolvedSample = sampleMatch ? resolveLocalSampleFile(sampleMatch[1]) : null;
    if (resolvedSample) {
      items.push({ ...base, k: 'sm', sm: resolvedSample });
      continue;
    }

    // Private uploaded photo or portrait -> privacy-safe placeholder slot (NEVER leaks user photo!)
    privateCount += 1;
    items.push({ ...base, k: 'sl' });
  }

  return {
    v: 1,
    t: includePersonalText
      ? (board.title || 'MINE Vision').trim().slice(0, 60)
      : 'MINE Vision',
    ...(board.periodLabel?.trim() ? { pl: board.periodLabel.trim().slice(0, 32) } : {}),
    th: VALID_THEMES.has(board.themeId) ? board.themeId : 'minimalist',
    ...(board.boardFilter && board.boardFilter !== 'none' && VALID_FILTERS.has(board.boardFilter)
      ? { bf: board.boardFilter }
      : {}),
    rt: VALID_RATIOS.has(board.ratioId) ? board.ratioId : 'desktop',
    ...(includePersonalText && board.personalMantra?.trim()
      ? { mn: board.personalMantra.trim().slice(0, 120) }
      : {}),
    it: items,
    ...(privateCount > 0 ? { pc: privateCount } : {}),
  };
}

export async function encodeBoardToShareUrl(
  board: BoardState,
  baseUrl: string,
  options: ShareLayoutOptions = {}
): Promise<{ url: string; privateSlotCount: number; itemCount: number }> {
  const payload = buildSharedLayoutPayload(board, options);
  const rawBytes = new TextEncoder().encode(JSON.stringify(payload));
  const deflated = await deflateBytes(rawBytes);

  const token =
    deflated && deflated.length < rawBytes.length
      ? `z.${bytesToBase64Url(deflated)}`
      : `u.${bytesToBase64Url(rawBytes)}`;

  const cleanBase = baseUrl.split('#')[0];
  return {
    url: `${cleanBase}#layout=${token}`,
    privateSlotCount: payload.pc || 0,
    itemCount: payload.it.length,
  };
}

export async function decodeSharedLayoutFromHash(
  hashStr: string
): Promise<SharedLayoutPayload | null> {
  const cleanHash = hashStr.startsWith('#') ? hashStr.slice(1) : hashStr;
  if (!cleanHash.startsWith('layout=')) return null;
  const token = cleanHash.slice('layout='.length).trim();
  if (!token || token.length > MAX_HASH_PAYLOAD_CHARS) return null;

  let jsonBytes: Uint8Array | null = null;
  if (token.startsWith('z.')) {
    const compressed = base64UrlToBytes(token.slice(2));
    if (!compressed) return null;
    jsonBytes = await inflateBytes(compressed);
  } else if (token.startsWith('u.')) {
    jsonBytes = base64UrlToBytes(token.slice(2));
  } else {
    return null;
  }
  if (!jsonBytes) return null;

  try {
    const parsed = JSON.parse(new TextDecoder().decode(jsonBytes)) as Partial<SharedLayoutPayload>;
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.it)) return null;

    const safeItems: CompactSharedItem[] = [];
    for (const raw of parsed.it.slice(0, MAX_SHARED_ITEMS)) {
      if (!raw || typeof raw !== 'object') continue;
      const k = raw.k;
      if (k !== 'px' && k !== 'sm' && k !== 'st' && k !== 'sl' && k !== 'tx') continue;

      const dc = raw.dc && VALID_DECORATIONS.has(raw.dc) ? raw.dc : undefined;
      const tc = raw.tc && VALID_TAPE_COLORS.has(raw.tc) ? raw.tc : undefined;
      const bs = raw.bs && VALID_BORDERS.has(raw.bs) ? raw.bs : undefined;
      const cs = raw.cs && VALID_CLIP_SHAPES.has(raw.cs) ? raw.cs : undefined;
      const gc = raw.gc && VALID_CATEGORIES.has(raw.gc) ? raw.gc : undefined;
      const tm =
        typeof raw.tm === 'number' && Number.isFinite(raw.tm)
          ? Math.max(1, Math.min(12, Math.round(raw.tm)))
          : undefined;

      // Notes can be as wide as 1.35× the desktop canvas. Re-clamp on import below.
      const low = k === 'tx' ? -1800 : -400;
      const maxSize = k === 'tx' ? 1800 : 1200;
      const base: CompactSharedItem = {
        k,
        x: Math.round(clampNum(raw.x, low, 1400, 80)),
        y: Math.round(clampNum(raw.y, low, 1400, 80)),
        w: Math.round(clampNum(raw.w, 60, maxSize, 220)),
        h: Math.round(clampNum(raw.h, 48, maxSize, 220)),
        z: Math.max(1, Math.min(100, Math.round(clampNum(raw.z, 1, 100, safeItems.length + 1)))),
        ...(raw.r !== undefined ? { r: +clampNum(raw.r, -180, 180, 0).toFixed(1) } : {}),
        ...(raw.op !== undefined ? { op: +clampNum(raw.op, 0.15, 1, 1).toFixed(2) } : {}),
        ...(dc ? { dc } : {}),
        ...(tc ? { tc } : {}),
        ...(bs ? { bs } : {}),
        ...(cs ? { cs } : {}),
        ...(raw.sh === 0 ? { sh: 0 as const } : {}),
        ...(raw.fx === 1 ? { fx: 1 as const } : {}),
        ...(cleanStr(raw.gt, 64) ? { gt: cleanStr(raw.gt, 64) } : {}),
        ...(cleanStr(raw.cap, 48) ? { cap: cleanStr(raw.cap, 48) } : {}),
        ...(gc ? { gc } : {}),
        ...(tm ? { tm } : {}),
      };

      if (k === 'px') {
        if (typeof raw.px !== 'string' || !/^\d{4,12}$/.test(raw.px)) continue;
        base.px = raw.px;
      } else if (k === 'sm') {
        const resolved = typeof raw.sm === 'string' ? resolveLocalSampleFile(raw.sm) : null;
        if (!resolved) continue;
        base.sm = resolved;
      } else if (k === 'st') {
        const sid = cleanStr(raw.st, 40);
        if (!sid) continue;
        base.st = sid;
      } else if (k === 'tx') {
        base.tx = cleanStr(raw.tx, 140) || '';
        base.ff = raw.ff && VALID_FONTS.has(raw.ff) ? raw.ff : 'serif';
        base.tb = raw.tb === 'paper' || raw.tb === 'dark' ? raw.tb : 'none';
        if (raw.tb === 'custom' && typeof raw.bc === 'string' && /^#[0-9a-f]{6}$/i.test(raw.bc)) {
          base.tb = 'custom';
          base.bc = raw.bc;
        }
        if (typeof raw.ba === 'number') base.ba = clampNum(raw.ba, 0, 1, 1);
        if (typeof raw.cl === 'string' && SAFE_HEX_RE.test(raw.cl)) base.cl = raw.cl;
        if (raw.fs !== undefined) base.fs = Math.round(clampNum(raw.fs, 12, 84, 26));
      }

      safeItems.push(base);
    }

    return {
      v: 1,
      t: cleanStr(parsed.t, 60) || 'MINE Vision',
      ...(cleanStr(parsed.pl, 32) ? { pl: cleanStr(parsed.pl, 32) } : {}),
      th: parsed.th && VALID_THEMES.has(parsed.th) ? parsed.th : 'minimalist',
      ...(parsed.bf && VALID_FILTERS.has(parsed.bf) ? { bf: parsed.bf } : {}),
      rt: parsed.rt && VALID_RATIOS.has(parsed.rt) ? parsed.rt : 'desktop',
      ...(cleanStr(parsed.mn, 120) ? { mn: cleanStr(parsed.mn, 120) } : {}),
      it: safeItems,
      ...(typeof parsed.pc === 'number' && parsed.pc > 0 ? { pc: Math.min(16, Math.floor(parsed.pc)) } : {}),
    };
  } catch {
    return null;
  }
}

export function materializeSharedLayoutItems(
  payload: SharedLayoutPayload,
  lang: Language,
  baseUrl: string,
  resolveStickerDataUrl?: (stickerId: string, lang: Language) => string | null
): BoardItem[] {
  const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const unitCorners = () =>
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ] as BoardItem['corners'];

  const items: BoardItem[] = [];
  const now = Date.now();

  payload.it.forEach((entry, idx) => {
    const id = `shared-${now}-${idx}`;
    const common = {
      id,
      x: entry.x,
      y: entry.y,
      width: entry.w,
      height: entry.h,
      rotation: entry.r ?? 0,
      zIndex: entry.z || idx + 1,
      opacity: entry.op,
      corners: unitCorners(),
      decoration: entry.dc ?? 'none',
      tapeColor: entry.tc ?? 'cream',
      borderStyle: entry.bs ?? 'none',
      clipShape: entry.cs,
      shadow: entry.sh !== 0,
      flipX: entry.fx === 1,
      goalTitle: entry.gt,
      goalState: entry.gt ? ('dream' as const) : ('inspiration' as const),
      caption: entry.cap,
      goalCategory: entry.gc,
      targetMonth: entry.tm,
    };

    if (entry.k === 'tx') {
      const dims = BOARD_RATIOS[payload.rt] ?? BOARD_RATIOS.desktop;
      const {x,y} = clampItemToBoardBounds({...common,type:'text'},dims.width,dims.height);
      items.push({
        ...common, x, y,
        type: 'text',
        shadow: entry.sh === 0 ? false : entry.tb !== 'none',
        text: entry.tx || '',
        fontFamily: entry.ff || 'serif',
        textBg: entry.tb || 'none',
        textColor: entry.cl,
        textBgColor: entry.bc,
        textBgOpacity: entry.ba,
        fontSize: entry.fs || 26,
      });
      return;
    }

    if (entry.k === 'st' && entry.st && resolveStickerDataUrl) {
      const dataUrl = resolveStickerDataUrl(entry.st, lang);
      if (dataUrl) {
        items.push({
          ...common,
          type: 'image',
          src: dataUrl,
          originalSrc: dataUrl,
          isSticker: true,
          stickerId: entry.st,
        });
      }
      return;
    }

    if (entry.k === 'px' && entry.px) {
      const url = `https://images.pexels.com/photos/${entry.px}/pexels-photo-${entry.px}.jpeg?auto=compress&cs=tinysrgb&w=900`;
      items.push({ ...common, type: 'image', src: url, originalSrc: url });
      return;
    }

    if (entry.k === 'sm' && entry.sm) {
      const safeFile = resolveLocalSampleFile(entry.sm) || 'villa.jpg';
      const url = `${cleanBase}samples/${safeFile}`;
      items.push({ ...common, type: 'image', src: url, originalSrc: url });
      return;
    }

    if (entry.k === 'sl') {
      const cat: GoalCategory = entry.gc || 'growth';
      const fallbackFile = CATEGORY_FALLBACK_SAMPLE[cat] || 'villa.jpg';
      const url = `${cleanBase}samples/${fallbackFile}`;
      items.push({
        ...common,
        type: 'image',
        src: url,
        originalSrc: url,
        goalTitle:
          entry.gt ||
          (lang === 'tr' ? 'Kendi fotoğrafınla değiştir' : 'Swap with your own photo'),
      });
    }
  });

  return items;
}
