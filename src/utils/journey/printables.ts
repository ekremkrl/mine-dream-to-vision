/**
 * Printable gifts for the 2027'ye 7 Kapı campaign.
 * Uses `src/data/printablesManifest.json` (verbatim copy of `public/printables/manifest.json`)
 * as the single mapping source and enforces date locks through `isDoorUnlocked`.
 */
import manifestRaw from '../../data/printablesManifest.json' with { type: 'json' };
import { isDoorUnlocked, type CampaignDef } from './engine.ts';
import { canNativeShareFile, shareOrDownloadBlob, triggerBlobDownload } from '../storage.ts';

export interface PrintableAsset {
  id: string;
  door: number;
  date: string;
  title: string;
  locale: 'tr';
  bonus: boolean;
  pdf: string;
  preview: string;
}

export interface PrintablesManifest {
  campaignId: string;
  locale: 'tr';
  assets: readonly PrintableAsset[];
}

export const PRINTABLES_MANIFEST: PrintablesManifest = manifestRaw as PrintablesManifest;
export const PRINTABLES_COLLECTION_ID = 'collection';
export const PRINTABLES_COLLECTION_FILE = 'collection.pdf';

export type PrintableDownloadFormat = 'pdf' | 'jpg' | 'collection_pdf';

export function resolvePrintableUrl(filename: string, baseUrl = '/'): string {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${base}printables/${filename}`;
}

/**
 * Returns the printable assets mapped to `door` ONLY when the door is unlocked by the
 * journey engine's local-calendar date check. Future doors always return [].
 */
export function getDoorPrintables(
  def: CampaignDef,
  door: number,
  now: Date
): readonly PrintableAsset[] {
  if (PRINTABLES_MANIFEST.campaignId !== def.id) return [];
  if (!isDoorUnlocked(def, door, now)) return [];
  return PRINTABLES_MANIFEST.assets.filter((a) => a.door === door);
}

/** Full 15-design collection PDF is unlocked on the finale door (day 7) and thereafter. */
export function isCollectionUnlocked(def: CampaignDef, now: Date): boolean {
  if (PRINTABLES_MANIFEST.campaignId !== def.id) return false;
  return isDoorUnlocked(def, def.doorCount, now);
}

/**
 * Initiates a printable download with iOS / Android / in-app-browser fallbacks:
 * - On mobile/touch devices that support Web Share API for files (iOS Safari, Android Chrome),
 *   fetches the asset and opens the native share/save sheet.
 * - Otherwise fetches the asset and triggers a reliable Blob download (so cross-platform
 *   browsers save the file with its exact manifest filename instead of only previewing inline).
 * - If fetch or download is blocked (e.g. strict in-app browser WebView), falls back to
 *   opening the static file directly in a new tab.
 */
export async function downloadOrOpenPrintable(
  url: string,
  filename: string,
  title: string,
  mimeType: string
): Promise<'shared' | 'downloaded' | 'opened' | 'cancelled'> {
  const isTouchDevice =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
    const blob = await res.blob();
    const typedBlob = blob.type ? blob : new Blob([blob], { type: mimeType });

    if (isTouchDevice && canNativeShareFile(mimeType, filename)) {
      return await shareOrDownloadBlob(typedBlob, filename, title);
    }

    triggerBlobDownload(typedBlob, filename);
    return 'downloaded';
  } catch {
    if (typeof window !== 'undefined') {
      try {
        const opened = window.open(url, '_blank', 'noopener,noreferrer');
        if (opened) return 'opened';
      } catch {
        // Fallback to direct anchor navigation below
      }
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
    return 'opened';
  }
}
