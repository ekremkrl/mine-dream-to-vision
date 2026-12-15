import type { BoardItem, BoardState, WorkspaceState } from '../types/board.ts';
import { getSupabaseClient, signOutCloud } from './supabaseClient.ts';

export const SB_MEDIA_PREFIX = 'sb-media://';
const USER_MEDIA_BUCKET = 'user-media';
const SIGNED_URL_TTL_SECONDS = 60 * 60 * 6; // 6 hours

export type CloudSyncState = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface CloudSyncResult {
  ok: boolean;
  workspace?: WorkspaceState;
  revision?: number;
  syncedAt?: string;
  error?: string;
}

function parseTimestampMs(iso: string | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Pure conflict-safe merge for multi-device / guest-to-account migration:
 * - Preserves every board present only locally (e.g. guest board created before signing in)
 * - Preserves every board present only in the cloud (e.g. created on desktop/phone)
 * - When a board exists on both sides, keeps the newer `updatedAt` version
 *   (tie-breaks toward the board with more items so an empty default never overwrites real work).
 */
export function mergeCloudAndLocalWorkspaces(
  local: WorkspaceState,
  remote: WorkspaceState
): WorkspaceState {
  const byId = new Map<string, BoardState>();

  for (const board of remote.boards) {
    byId.set(board.id, board);
  }

  for (const localBoard of local.boards) {
    const remoteBoard = byId.get(localBoard.id);
    if (!remoteBoard) {
      // Skip merging a completely empty default starter board if the cloud already has populated boards
      const isPristineEmptyLocal =
        local.boards.length === 1 &&
        localBoard.items.length === 0 &&
        !localBoard.timeCapsule &&
        remote.boards.some((b) => b.items.length > 0 || Boolean(b.timeCapsule));
      if (!isPristineEmptyLocal) {
        byId.set(localBoard.id, localBoard);
      }
      continue;
    }

    const localMs = parseTimestampMs(localBoard.updatedAt);
    const remoteMs = parseTimestampMs(remoteBoard.updatedAt);
    if (localMs > remoteMs) {
      byId.set(localBoard.id, localBoard);
    } else if (localMs === remoteMs && localBoard.items.length > remoteBoard.items.length) {
      byId.set(localBoard.id, localBoard);
    }
  }

  const mergedBoards = Array.from(byId.values()).sort(
    (a, b) => parseTimestampMs(b.updatedAt) - parseTimestampMs(a.updatedAt)
  );

  const activeBoardId = byId.has(local.activeBoardId)
    ? local.activeBoardId
    : byId.has(remote.activeBoardId)
      ? remote.activeBoardId
      : mergedBoards[0]?.id || local.activeBoardId;

  return {
    activeBoardId,
    boards: mergedBoards.length > 0 ? mergedBoards : local.boards,
  };
}

/**
 * Privacy invariant: ensures sealed Time Capsules NEVER carry plaintext `message`
 * when synced to the cloud (must stay AES-256-GCM encrypted on-device).
 */
export function verifySealedCapsulesStayEncrypted(ws: WorkspaceState): boolean {
  for (const board of ws.boards) {
    const cap = board.timeCapsule;
    if (!cap || !cap.sealedAt || cap.openedAt) continue;
    if (cap.message && cap.message.trim().length > 0) return false;
    if (!cap.encryptedPayload || cap.encryptedPayload.length < 16) return false;
  }
  return true;
}

export function isInlineMediaDataUrl(val: string | undefined): val is string {
  return typeof val === 'string' && /^data:(?:image|audio)\/[a-z0-9.+-]+;base64,/i.test(val);
}

export function isSupabaseMediaRef(val: string | undefined): val is string {
  return typeof val === 'string' && val.startsWith(SB_MEDIA_PREFIX);
}

/**
 * Collects all unique inline `data:image/...` and `data:audio/...` URLs across the workspace
 * so they can be deduplicated and offloaded to private Supabase Storage instead of bloating Postgres JSONB.
 */
export function collectDataUrlsFromWorkspace(ws: WorkspaceState): string[] {
  const unique = new Set<string>();
  const inspect = (val: string | undefined) => {
    if (isInlineMediaDataUrl(val)) unique.add(val);
  };

  for (const board of ws.boards) {
    inspect(board.customBgImage);
    for (const item of board.items) {
      inspect(item.src);
      inspect(item.originalSrc);
      inspect(item.achievedPhotoSrc);
    }
  }
  return Array.from(unique);
}

export function collectMediaRefsFromWorkspace(ws: WorkspaceState): string[] {
  const unique = new Set<string>();
  const inspect = (val: string | undefined) => {
    if (isSupabaseMediaRef(val)) unique.add(val);
  };

  for (const board of ws.boards) {
    inspect(board.customBgImage);
    for (const item of board.items) {
      inspect(item.src);
      inspect(item.originalSrc);
      inspect(item.achievedPhotoSrc);
    }
  }
  return Array.from(unique);
}

export function replaceMediaUrlsInWorkspace(
  ws: WorkspaceState,
  replacements: Map<string, string>
): WorkspaceState {
  if (replacements.size === 0) return ws;
  const swap = (val: string | undefined): string | undefined =>
    val && replacements.has(val) ? replacements.get(val) : val;

  return {
    activeBoardId: ws.activeBoardId,
    boards: ws.boards.map((board) => ({
      ...board,
      customBgImage: swap(board.customBgImage),
      items: board.items.map((item): BoardItem => ({
        ...item,
        src: swap(item.src),
        originalSrc: swap(item.originalSrc),
        achievedPhotoSrc: swap(item.achievedPhotoSrc),
      })),
    })),
  };
}

function decodeDataUrl(dataUrl: string): { mime: string; ext: string; bytes: Uint8Array } | null {
  const match = dataUrl.match(/^data:((?:image|audio)\/[a-z0-9.+-]+);base64,(.+)$/i);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const base64 = match[2];
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const extMap: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'audio/webm': 'webm',
      'audio/mp4': 'm4a',
      'audio/ogg': 'ogg',
    };
    const ext = extMap[mime] || 'bin';
    return { mime: mime === 'image/jpg' ? 'image/jpeg' : mime, ext, bytes };
  } catch {
    return null;
  }
}

export async function sha256HexBytes(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Per-session cache: maps local dataUrl -> `sb-media://{uid}/{hash}.{ext}` and reverse for instant syncs
const uploadedRefCache = new Map<string, string>();
const signedUrlToRefCache = new Map<string, string>();

/**
 * Strips temporary signed URLs back to their canonical `sb-media://` refs and uploads any new
 * inline `data:` images/audio to private `user-media/{uid}/{sha256}.{ext}` storage (deduped).
 */
async function prepareWorkspaceForCloudPush(
  userId: string,
  ws: WorkspaceState
): Promise<WorkspaceState> {
  const sb = await getSupabaseClient();
  if (!sb) return ws;

  // 1. Re-canonicalize any signed URLs previously hydrated during pull back to `sb-media://`
  const reverseMap = new Map<string, string>(signedUrlToRefCache);
  const normalized = replaceMediaUrlsInWorkspace(ws, reverseMap);

  // 2. Upload any remaining inline data: URLs to private user-media bucket (content-hashed)
  const dataUrls = collectDataUrlsFromWorkspace(normalized);
  if (dataUrls.length === 0) return normalized;

  const uploadMap = new Map<string, string>();
  for (const dataUrl of dataUrls) {
    const cachedRef = uploadedRefCache.get(dataUrl);
    if (cachedRef && cachedRef.startsWith(`${SB_MEDIA_PREFIX}${userId}/`)) {
      uploadMap.set(dataUrl, cachedRef);
      continue;
    }

    const decoded = decodeDataUrl(dataUrl);
    if (!decoded || decoded.bytes.byteLength > 9 * 1024 * 1024) continue;

    const hash = await sha256HexBytes(decoded.bytes);
    const objectPath = `${userId}/${hash}.${decoded.ext}`;
    const mediaRef = `${SB_MEDIA_PREFIX}${objectPath}`;

    const { error } = await sb.storage.from(USER_MEDIA_BUCKET).upload(objectPath, decoded.bytes, {
      contentType: decoded.mime,
      upsert: false,
    });

    // 409 / "already exists" means content-hashed file is already stored -> safe dedupe hit!
    const alreadyExists =
      error &&
      (/already exists|duplicate/i.test(error.message || '') ||
        (error as { statusCode?: string | number }).statusCode === '409' ||
        (error as { statusCode?: string | number }).statusCode === 409);

    if (!error || alreadyExists) {
      uploadedRefCache.set(dataUrl, mediaRef);
      uploadMap.set(dataUrl, mediaRef);
    }
  }

  return replaceMediaUrlsInWorkspace(normalized, uploadMap);
}

/**
 * Hydrates `sb-media://{uid}/{hash}.{ext}` references from a pulled cloud workspace
 * into temporary signed HTTPS URLs usable directly by `<img>` and canvas export.
 */
async function hydrateCloudWorkspaceMedia(ws: WorkspaceState): Promise<WorkspaceState> {
  const sb = await getSupabaseClient();
  if (!sb) return ws;

  const refs = collectMediaRefsFromWorkspace(ws);
  if (refs.length === 0) return ws;

  const paths = refs.map((r) => r.slice(SB_MEDIA_PREFIX.length));
  const { data, error } = await sb.storage
    .from(USER_MEDIA_BUCKET)
    .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);

  if (error || !data) return ws;

  const hydrateMap = new Map<string, string>();
  for (let i = 0; i < refs.length; i++) {
    const signed = data[i]?.signedUrl;
    if (signed) {
      hydrateMap.set(refs[i], signed);
      signedUrlToRefCache.set(signed, refs[i]);
    }
  }
  return replaceMediaUrlsInWorkspace(ws, hydrateMap);
}

export async function pullAndMergeCloudWorkspace(
  userId: string,
  localWorkspace: WorkspaceState
): Promise<CloudSyncResult> {
  const sb = await getSupabaseClient();
  if (!sb) return { ok: false, error: 'CLOUD_NOT_CONFIGURED' };

  const { data, error } = await sb
    .from('user_workspaces')
    .select('workspace_json, revision, updated_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    return { ok: false, error: error.message || 'PULL_FAILED' };
  }

  if (!data?.workspace_json) {
    // First-time cloud user: push existing local boards directly to cloud
    return pushCloudWorkspace(userId, localWorkspace, 0);
  }

  const remoteRaw = data.workspace_json as WorkspaceState;
  const hydratedRemote = await hydrateCloudWorkspaceMedia(remoteRaw);
  const merged = mergeCloudAndLocalWorkspaces(localWorkspace, hydratedRemote);
  return {
    ok: true,
    workspace: merged,
    revision: Number(data.revision) || 1,
    syncedAt: typeof data.updated_at === 'string' ? data.updated_at : new Date().toISOString(),
  };
}

export async function pushCloudWorkspace(
  userId: string,
  workspace: WorkspaceState,
  currentRevision = 0
): Promise<CloudSyncResult> {
  if (!verifySealedCapsulesStayEncrypted(workspace)) {
    return { ok: false, error: 'SEALED_CAPSULE_PLAINTEXT_BLOCKED' };
  }
  const sb = await getSupabaseClient();
  if (!sb) return { ok: false, error: 'CLOUD_NOT_CONFIGURED' };

  const cloudReady = await prepareWorkspaceForCloudPush(userId, workspace);
  const nextRevision = Math.max(1, currentRevision + 1);
  const nowIso = new Date().toISOString();

  const { error } = await sb.from('user_workspaces').upsert(
    {
      user_id: userId,
      workspace_json: cloudReady,
      revision: nextRevision,
      updated_at: nowIso,
    },
    { onConflict: 'user_id' }
  );

  if (error) {
    return { ok: false, error: error.message || 'PUSH_FAILED' };
  }

  return {
    ok: true,
    revision: nextRevision,
    syncedAt: nowIso,
  };
}

/**
 * KVKK / GDPR 1-click cloud account & data deletion:
 * Invokes `delete-account` Edge Function (removes private storage + DB rows + auth.users),
 * then clears local auth session.
 */
export async function deleteCloudAccount(): Promise<{ ok: true } | { ok: false; error: string }> {
  const sb = await getSupabaseClient();
  if (!sb) return { ok: false, error: 'CLOUD_NOT_CONFIGURED' };

  const { data: sessionData } = await sb.auth.getSession();
  const session = sessionData.session;
  const token = session?.access_token;
  const userId = session?.user?.id;
  if (!token || !userId) return { ok: false, error: 'NOT_SIGNED_IN' };

  const { error: fnError } = await sb.functions.invoke('delete-account', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (fnError) {
    // Fallback when Edge Function is not yet deployed: delete all user storage objects,
    // workspace data, and profile row directly under strict RLS, then sign out.
    try {
      const { data: files } = await sb.storage.from(USER_MEDIA_BUCKET).list(userId, { limit: 1000 });
      if (files && files.length > 0) {
        const paths = files.map((f) => `${userId}/${f.name}`);
        await sb.storage.from(USER_MEDIA_BUCKET).remove(paths);
      }
      const { error: wsErr } = await sb.from('user_workspaces').delete().eq('user_id', userId);
      const { error: profErr } = await sb.from('profiles').delete().eq('id', userId);
      if (wsErr || profErr) {
        return { ok: false, error: wsErr?.message || profErr?.message || 'DELETE_ACCOUNT_FAILED' };
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : fnError.message || 'DELETE_ACCOUNT_FAILED',
      };
    }
  }

  uploadedRefCache.clear();
  signedUrlToRefCache.clear();
  await signOutCloud();
  return { ok: true };
}
