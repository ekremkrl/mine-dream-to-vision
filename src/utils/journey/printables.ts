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

/** Fetched printable blobs, kept so a tap can hand the file to the share sheet synchronously. */
const printableBlobs = new Map<string, Blob>();
const printableFetches = new Map<string, Promise<Blob>>();

function fetchPrintable(url: string, mimeType: string): Promise<Blob> {
  const ready = printableBlobs.get(url);
  if (ready) return Promise.resolve(ready);
  let pending = printableFetches.get(url);
  if (!pending) {
    pending = fetch(url, { credentials: 'same-origin' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP_${res.status}`);
        const blob = await res.blob();
        const typed = blob.type ? blob : new Blob([blob], { type: mimeType });
        printableBlobs.set(url, typed);
        return typed;
      })
      .finally(() => printableFetches.delete(url));
    printableFetches.set(url, pending);
  }
  return pending;
}

/** Warms the cache for a door's files when its card opens (files are ~100 KB each). */
export function prefetchPrintable(url: string, mimeType: string): void {
  void fetchPrintable(url, mimeType).catch(() => {
    // Retried on tap
  });
}

/**
 * Saves a printable without ever navigating the app away (no new tab, no page change):
 * - Touch devices with file sharing (iOS Safari, Android Chrome) get the native share/save sheet.
 *   The file is prefetched when the card opens, so the share call stays inside the tap gesture.
 * - Everything else gets a Blob download with the manifest filename.
 * - If the file cannot be fetched, returns 'failed' and the caller shows a retry message.
 */
export async function downloadOrOpenPrintable(
  url: string,
  filename: string,
  title: string,
  mimeType: string
): Promise<'shared' | 'downloaded' | 'cancelled' | 'failed'> {
  const isTouchDevice =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  let blob: Blob;
  try {
    blob = printableBlobs.get(url) ?? (await fetchPrintable(url, mimeType));
  } catch {
    return 'failed';
  }
  if (isTouchDevice && canNativeShareFile(mimeType, filename)) {
    return shareOrDownloadBlob(blob, filename, title);
  }
  triggerBlobDownload(blob, filename);
  return 'downloaded';
}
