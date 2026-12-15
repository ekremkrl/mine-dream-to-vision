export const CHUNK_RELOAD_KEY = 'mine_chunk_reload_at';

/**
 * Detects stale-deployment dynamic-import / module-script / MIME-mismatch failures
 * across Chrome, Safari, Firefox, and in-app WebViews so ErrorBoundary can recover
 * smoothly without flashing an alarming error screen.
 */
export function isChunkLoadError(error: Error | null | undefined): boolean {
  const msg = String(error?.message || error?.name || '').toLowerCase();
  return (
    msg.includes('chunkloaderror') ||
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('failed to load module script') ||
    msg.includes('loading chunk') ||
    msg.includes('loading module') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('dynamically imported') ||
    msg.includes('mime type') ||
    msg.includes('text/html')
  );
}
