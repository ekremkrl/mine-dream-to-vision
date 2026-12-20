import type { BoardItem, BoardState, WorkspaceState } from '../types/board.ts';
import { getSupabaseClient, signOutCloud } from './supabaseClient.ts';
import { mergeJourneys } from './journey/engine.ts';

export const SB_MEDIA_PREFIX = 'sb-media://';
const USER_MEDIA_BUCKET = 'user-media';
const SIGNED_URL_TTL_SECONDS = 60 * 60 * 6; // 6 hours

export type CloudSyncState = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface CloudSyncResult {
  ok: boolean;
  workspace?: WorkspaceState;
  revision?: number;
  schemaVersion?: number;
  syncedAt?: string;
  conflictResolved?: boolean;
  requiresMigration?: boolean;
  schemaOutdated?: boolean;
  error?: string;
}

export const CLOUD_CLIENT_SCHEMA_VERSION = 2;

export interface CloudCasRpcRow {
  status: 'OK' | 'REVISION_CONFLICT' | 'SCHEMA_TOO_OLD' | 'UNAUTHENTICATED';
  revision: number;
  schema_version: number;
  updated_at: string;
  workspace_json: WorkspaceState | null;
}

export interface CloudCasClient {
  rpcCas: (params: {
    p_workspace_json: WorkspaceState;
    p_expected_revision: number;
    p_client_schema_version: number;
  }) => Promise<{
    data: CloudCasRpcRow[] | CloudCasRpcRow | null;
    error: { code?: string; message?: string } | null;
  }>;
  fallbackLegacyUpsert?: (payload: {
    user_id: string;
    workspace_json: WorkspaceState;
    revision: number;
    updated_at: string;
  }) => Promise<{ error: { message?: string } | null }>;
}

const SIGNED_MEDIA_URL_RE =
  /\/storage\/v1\/object\/sign\/user-media\/([^?#/]+\/[a-f0-9]{16,128}\.[a-z0-9]{2,8})(?:\?|$)/i;

/**
 * Recovers canonical `sb-media://{uid}/{hash}.{ext}` directly from a Supabase signed URL
 * without relying on volatile RAM caches (survives page reload & IndexedDB round-trip).
 */
export function extractMediaRefFromSignedUrl(val: string | undefined): string | null {
  if (!val || typeof val !== 'string') return null;
  const m = val.match(SIGNED_MEDIA_URL_RE);
  if (!m) return null;
  return `${SB_MEDIA_PREFIX}${decodeURIComponent(m[1])}`;
}

export function workspaceHasV2Boards(ws: WorkspaceState): boolean {
  return ws.boards.some(
    (b) =>
      b.plannerVersion === 2 ||
      (typeof b.schemaVersion === 'number' && b.schemaVersion >= 2) ||
      Boolean(b.dismissedStageKeys && b.dismissedStageKeys.length > 0) ||
      b.items.some((it) => Boolean(it.goalState || it.planKind))
  );
}

function parseTimestampMs(iso: string | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function mergeTwoBoardsNonDestructively(localBoard: BoardState, remoteBoard: BoardState): BoardState {
  const localMs = parseTimestampMs(localBoard.updatedAt);
  const remoteMs = parseTimestampMs(remoteBoard.updatedAt);
  const localNewer =
    localMs > remoteMs ||
    (localMs === remoteMs && localBoard.items.length >= remoteBoard.items.length);

  const primary = localNewer ? localBoard : remoteBoard;
  const secondary = localNewer ? remoteBoard : localBoard;

  // Never downgrade V2 back to V1 during cross-device merge
  const mergedPlannerVersion: 1 | 2 | undefined =
    localBoard.plannerVersion === 2 || remoteBoard.plannerVersion === 2
      ? 2
      : primary.plannerVersion ?? secondary.plannerVersion;
  const mergedSchemaVersion = Math.max(
    localBoard.schemaVersion || 1,
    remoteBoard.schemaVersion || 1,
    mergedPlannerVersion === 2 ? CLOUD_CLIENT_SCHEMA_VERSION : 1
  );

  // Preserve V2 item metadata if the winning side came from an older V1 client that stripped it
  const secondaryItemsById = new Map(secondary.items.map((it) => [it.id, it]));
  const mergedItems = primary.items.map((it) => {
    const other = secondaryItemsById.get(it.id);
    if (!other) return it;
    return {
      ...it,
      achieved: Boolean(it.achieved || other.achieved),
      goalState: it.goalState ?? other.goalState,
      planKind: it.planKind ?? other.planKind,
      kindSource: it.kindSource ?? other.kindSource,
      categorySource: it.categorySource ?? other.categorySource,
      monthSource: it.monthSource ?? other.monthSource,
      planStartMonth: it.planStartMonth ?? other.planStartMonth,
      planTone: it.planTone ?? other.planTone,
    };
  });

  // Union dismissedStageKeys so deletions from either device stay suppressed
  const dismissedUnion = Array.from(
    new Set([...(localBoard.dismissedStageKeys || []), ...(remoteBoard.dismissedStageKeys || [])])
  );
  const dismissedSet = new Set(dismissedUnion);

  // Step-level non-destructive merge: keep custom/edited/completed steps from both devices
  const mergedStepsById = new Map(primary.monthlySteps.map((s) => [s.id, { ...s }]));
  for (const secStep of secondary.monthlySteps) {
    const existing = mergedStepsById.get(secStep.id);
    if (existing) {
      mergedStepsById.set(secStep.id, {
        ...existing,
        completed: Boolean(existing.completed || secStep.completed),
        stageKey: existing.stageKey ?? secStep.stageKey,
        templateKey: existing.templateKey ?? secStep.templateKey,
        editedFields: existing.editedFields?.length ? existing.editedFields : secStep.editedFields,
      });
    } else {
      const isSuppressed =
        (secStep.stageKey && dismissedSet.has(secStep.stageKey)) || dismissedSet.has(secStep.id);
      const isUserValuable =
        secStep.source === 'custom' ||
        secStep.completed ||
        Boolean(secStep.editedFields && secStep.editedFields.length > 0);
      if (isUserValuable && !isSuppressed) {
        mergedStepsById.set(secStep.id, { ...secStep });
      }
    }
  }

  const mergedJourneys = mergeJourneys(primary.journeys, secondary.journeys);

  return {
    ...primary,
    plannerVersion: mergedPlannerVersion,
    ...(mergedSchemaVersion >= 2 ? { schemaVersion: mergedSchemaVersion } : {}),
    ...(dismissedUnion.length > 0 ? { dismissedStageKeys: dismissedUnion } : {}),
    items: mergedItems,
    monthlySteps: Array.from(mergedStepsById.values()),
    ...(mergedJourneys ? { journeys: mergedJourneys } : {}),
  };
}

/**
 * Pure conflict-safe merge for multi-device / guest-to-account migration:
 * - Preserves every board present only locally (e.g. guest board created before signing in)
 * - Preserves every board present only in the cloud (e.g. created on desktop/phone)
 * - When a board exists on both sides, performs non-destructive V2-aware merge preserving
 *   completions, custom/edited steps, dismissedStageKeys, and V2 metadata from both sides.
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

    byId.set(localBoard.id, mergeTwoBoardsNonDestructively(localBoard, remoteBoard));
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

function canonicalizeSignedUrlsInWorkspace(
  ws: WorkspaceState,
  cache: ReadonlyMap<string, string>
): WorkspaceState {
  const toRef = (val: string | undefined): string | undefined => {
    if (!val) return val;
    return cache.get(val) ?? extractMediaRefFromSignedUrl(val) ?? val;
  };
  return {
    activeBoardId: ws.activeBoardId,
    boards: ws.boards.map((board) => ({
      ...board,
      customBgImage: toRef(board.customBgImage),
      items: board.items.map((item): BoardItem => ({
        ...item,
        src: toRef(item.src),
        originalSrc: toRef(item.originalSrc),
        achievedPhotoSrc: toRef(item.achievedPhotoSrc),
      })),
    })),
  };
}

/**
 * Strips temporary signed URLs back to their canonical `sb-media://` refs (both via session cache
 * AND stateless regex so reloads never leak expiring URLs) and uploads any new inline `data:` assets.
 */
async function prepareWorkspaceForCloudPush(
  userId: string,
  ws: WorkspaceState
): Promise<WorkspaceState> {
  const normalized = canonicalizeSignedUrlsInWorkspace(ws, signedUrlToRefCache);
  const sb = await getSupabaseClient();
  if (!sb) return normalized;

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

    if (accountDeletionLock) throw new Error('ACCOUNT_DELETION_IN_PROGRESS');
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

async function pullAndMergeCloudWorkspaceUnlocked(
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
    // First-time cloud user: push existing local boards via atomic CAS (revision 0)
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

function isMissingCasRpcError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === '42883' ||
    err.code === 'PGRST202' ||
    /upsert_user_workspace_cas|could not find the function/i.test(err.message || '')
  );
}

/**
 * Atomic CAS workspace push with server-side revision & schema_version enforcement:
 * - Calls `upsert_user_workspace_cas(p_workspace_json, p_expected_revision, p_client_schema_version)`.
 * - On `REVISION_CONFLICT`: performs non-destructive step-level merge with the returned remote
 *   workspace and retries ONCE against the new revision (never silently overwrites peer writes!).
 * - On `SCHEMA_TOO_OLD`: immediately rejects write so older clients cannot strip V2 fields.
 * - Temporary V2 safety gate: if migration `002_v2_atomic_workspace_sync.sql` is not yet applied
 *   on live Supabase AND the workspace contains V2 boards, refuses blind upsert and returns
 *   `CLOUD_MIGRATION_REQUIRED_FOR_V2` while preserving legacy V1 cloud access unchanged.
 */
async function pushCloudWorkspaceUnlocked(
  userId: string,
  workspace: WorkspaceState,
  currentRevision = 0,
  options?: {
    client?: CloudCasClient;
    clientSchemaVersion?: number;
    skipMediaUpload?: boolean;
  }
): Promise<CloudSyncResult> {
  if (!verifySealedCapsulesStayEncrypted(workspace)) {
    return { ok: false, error: 'SEALED_CAPSULE_PLAINTEXT_BLOCKED' };
  }

  const clientSchemaVersion = options?.clientSchemaVersion ?? CLOUD_CLIENT_SCHEMA_VERSION;
  let casClient: CloudCasClient;

  if (options?.client) {
    casClient = options.client;
  } else {
    const sb = await getSupabaseClient();
    if (!sb) return { ok: false, error: 'CLOUD_NOT_CONFIGURED' };
    casClient = {
      rpcCas: async (params) => {
        const res = await sb.rpc('upsert_user_workspace_cas', params);
        return {
          data: (res.data as CloudCasRpcRow[] | CloudCasRpcRow | null) ?? null,
          error: res.error ? { code: res.error.code, message: res.error.message } : null,
        };
      },
      fallbackLegacyUpsert: async (payload) => {
        const res = await sb.from('user_workspaces').upsert(payload, { onConflict: 'user_id' });
        return { error: res.error ? { message: res.error.message } : null };
      },
    };
  }

  const cloudReady = options?.skipMediaUpload
    ? canonicalizeSignedUrlsInWorkspace(workspace, signedUrlToRefCache)
    : await prepareWorkspaceForCloudPush(userId, workspace);

  const attemptCas = async (
    payloadWs: WorkspaceState,
    expectedRev: number
  ): Promise<
    | { kind: 'ok'; row: CloudCasRpcRow }
    | { kind: 'conflict'; row: CloudCasRpcRow }
    | { kind: 'schema_old'; row: CloudCasRpcRow }
    | { kind: 'missing_rpc' }
    | { kind: 'error'; message: string }
  > => {
    const { data, error } = await casClient.rpcCas({
      p_workspace_json: payloadWs,
      p_expected_revision: expectedRev,
      p_client_schema_version: clientSchemaVersion,
    });
    if (error) {
      if (isMissingCasRpcError(error)) return { kind: 'missing_rpc' };
      return { kind: 'error', message: error.message || 'PUSH_FAILED' };
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return { kind: 'error', message: 'EMPTY_CAS_RESPONSE' };
    if (row.status === 'OK') return { kind: 'ok', row };
    if (row.status === 'REVISION_CONFLICT') return { kind: 'conflict', row };
    if (row.status === 'SCHEMA_TOO_OLD') return { kind: 'schema_old', row };
    return { kind: 'error', message: row.status || 'CAS_REJECTED' };
  };

  const first = await attemptCas(cloudReady, currentRevision);

  if (first.kind === 'ok') {
    return {
      ok: true,
      revision: first.row.revision,
      schemaVersion: first.row.schema_version,
      syncedAt: first.row.updated_at || new Date().toISOString(),
    };
  }

  if (first.kind === 'schema_old') {
    return {
      ok: false,
      schemaOutdated: true,
      revision: first.row.revision,
      schemaVersion: first.row.schema_version,
      error: 'CLIENT_SCHEMA_OUTDATED',
    };
  }

  if (first.kind === 'conflict') {
    const remoteWs = first.row.workspace_json;
    if (!remoteWs) {
      return {
        ok: false,
        revision: first.row.revision,
        error: 'REVISION_CONFLICT',
      };
    }
    const hydratedRemote = options?.skipMediaUpload
      ? remoteWs
      : await hydrateCloudWorkspaceMedia(remoteWs);
    const mergedUiWorkspace = mergeCloudAndLocalWorkspaces(workspace, hydratedRemote);
    const mergedCloudPayload = options?.skipMediaUpload
      ? canonicalizeSignedUrlsInWorkspace(mergedUiWorkspace, signedUrlToRefCache)
      : await prepareWorkspaceForCloudPush(userId, mergedUiWorkspace);

    const retry = await attemptCas(mergedCloudPayload, first.row.revision);
    if (retry.kind === 'ok') {
      return {
        ok: true,
        workspace: mergedUiWorkspace,
        revision: retry.row.revision,
        schemaVersion: retry.row.schema_version,
        syncedAt: retry.row.updated_at || new Date().toISOString(),
        conflictResolved: true,
      };
    }
    return {
      ok: false,
      workspace: mergedUiWorkspace,
      revision: retry.kind === 'conflict' ? retry.row.revision : first.row.revision,
      error: retry.kind === 'schema_old' ? 'CLIENT_SCHEMA_OUTDATED' : 'REVISION_CONFLICT_UNRESOLVED',
    };
  }

  if (first.kind === 'missing_rpc') {
    // Safe temporary V2 block until migration 002_v2_atomic_workspace_sync.sql is approved & applied:
    // NEVER perform an unsafe blind upsert on a workspace containing V2 boards!
    if (workspaceHasV2Boards(cloudReady)) {
      return {
        ok: false,
        requiresMigration: true,
        error: 'CLOUD_MIGRATION_REQUIRED_FOR_V2',
      };
    }
    // Existing pre-V2 cloud users continue working without disruption
    if (casClient.fallbackLegacyUpsert) {
      const nextRevision = Math.max(1, currentRevision + 1);
      const nowIso = new Date().toISOString();
      const legacyRes = await casClient.fallbackLegacyUpsert({
        user_id: userId,
        workspace_json: cloudReady,
        revision: nextRevision,
        updated_at: nowIso,
      });
      if (legacyRes.error) {
        return { ok: false, error: legacyRes.error.message || 'PUSH_FAILED' };
      }
      return { ok: true, revision: nextRevision, syncedAt: nowIso };
    }
  }

  return {
    ok: false,
    error: first.kind === 'error' ? first.message : 'PUSH_FAILED',
  };
}

export type DeleteAccountErrorCode =
  | 'SYNC_BUSY'
  | 'CLOUD_NOT_CONFIGURED'
  | 'NOT_SIGNED_IN'
  | 'SESSION_EXPIRED'
  | 'SERVICE_UNAVAILABLE'
  | 'PARTIAL_DELETE'
  | 'DELETE_FAILED'
  | 'UNCONFIRMED';

export type DeleteAccountResult =
  | { ok: true; storageCleanupUnconfirmed?: boolean }
  | { ok: false; error: DeleteAccountErrorCode; retryable: boolean };

/**
 * Maps the `delete-account` Edge Function response to a result. Success is reported ONLY when the
 * function explicitly confirms that the auth user was deleted (`{ ok: true, deleted: true }`).
 * Pure: unit-tested without a network.
 */
export function interpretDeleteAccountResponse(
  data: unknown,
  error: { name?: string; context?: { status?: number } } | null | undefined
): DeleteAccountResult {
  if (!error) {
    const body = data as { ok?: unknown; deleted?: unknown; storageResidual?: unknown } | null | undefined;
    if (body && body.ok === true && body.deleted === true) {
      return body.storageResidual === true ? { ok: true, storageCleanupUnconfirmed: true } : { ok: true };
    }
    return { ok: false, error: 'UNCONFIRMED', retryable: true };
  }
  const status = typeof error.context?.status === 'number' ? error.context.status : 0;
  if (status === 401 || status === 403) return { ok: false, error: 'SESSION_EXPIRED', retryable: false };
  if (status === 409) return { ok: false, error: 'PARTIAL_DELETE', retryable: true };
  if (status === 404 || status === 0 || error.name === 'FunctionsFetchError' || error.name === 'FunctionsRelayError') {
    return { ok: false, error: 'SERVICE_UNAVAILABLE', retryable: true };
  }
  return { ok: false, error: 'DELETE_FAILED', retryable: true };
}

/**
 * True when a server-side `auth.getUser()` probe proves the account no longer exists
 * (GoTrue: 403 `user_not_found`, "User from sub claim in JWT does not exist").
 * An invalid/expired JWT is NOT proof of deletion. Pure: unit-tested.
 */
export function isDeletedUserProbeError(
  err: { status?: number; code?: string; message?: string } | null | undefined
): boolean {
  if (!err) return false;
  if (err.code === 'user_not_found') return true;
  return /user.*(does not exist|not found)/i.test(err.message || '');
}

// While an account deletion runs (and after it succeeds) this tab must not upload media or write the
// workspace: a late write could recreate cloud data after the server removed it.
let accountDeletionLock = false;
let syncOpsInFlight = 0;
export function isAccountDeletionInProgress(): boolean {
  return accountDeletionLock;
}
async function trackSyncOp<T>(op: () => Promise<T>): Promise<T> {
  syncOpsInFlight++;
  try {
    return await op();
  } finally {
    syncOpsInFlight--;
  }
}
/** Resolves true once no sync operation is running, false if some are still running at the timeout. */
export async function waitForSyncOpsToSettle(timeoutMs = 15000): Promise<boolean> {
  const start = Date.now();
  while (syncOpsInFlight > 0 && Date.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, 100));
  }
  return syncOpsInFlight === 0;
}

/** Test hook: runs `op` as a tracked sync operation (same path as push/pull). */
export const __trackSyncOpForTest = <T>(op: () => Promise<T>) => trackSyncOp(op);

/** Clears this browser's Supabase session even if the network sign-out call fails. */
async function clearLocalCloudSession(): Promise<void> {
  try {
    await signOutCloud();
  } catch {
    /* fall through to local cleanup */
  }
  try {
    const sb = await getSupabaseClient();
    await sb?.auth.signOut({ scope: 'local' });
  } catch {
    /* ignore */
  }
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && /^sb-.*-auth-token/.test(k)) localStorage.removeItem(k);
    }
  } catch {
    /* storage unavailable */
  }
}

/**
 * Cloud account & cloud data deletion via the `delete-account` Edge Function
 * (private storage + workspace/profile rows + auth user, server side).
 * - Blocks new sync writes in this tab and waits for in-flight ones before calling the server.
 * - There is NO client-side fallback: deleting rows without the auth user would report a false success.
 * - If the response is lost or unclear, a server-side `getUser()` probe decides; without proof the
 *   result stays unconfirmed (never "deleted", never "not deleted").
 * - A failed sign-out after a confirmed deletion does not turn the result into a failure.
 * - Boards stored on this device are never touched (cloud deletion only).
 */
export async function deleteCloudAccount(): Promise<DeleteAccountResult> {
  const sb = await getSupabaseClient();
  if (!sb) return { ok: false, error: 'CLOUD_NOT_CONFIGURED', retryable: false };

  const { data: sessionData } = await sb.auth.getSession();
  const session = sessionData.session;
  const token = session?.access_token;
  if (!token || !session?.user?.id) return { ok: false, error: 'NOT_SIGNED_IN', retryable: false };

  accountDeletionLock = true;
  if (!(await waitForSyncOpsToSettle())) {
    // A sync is still running: do not start a server-side deletion underneath it.
    accountDeletionLock = false;
    return { ok: false, error: 'SYNC_BUSY', retryable: true };
  }

  let result: DeleteAccountResult;
  try {
    const { data, error } = await sb.functions.invoke('delete-account', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    result = interpretDeleteAccountResponse(data, error as { name?: string; context?: { status?: number } } | null);
  } catch {
    result = { ok: false, error: 'SERVICE_UNAVAILABLE', retryable: true };
  }

  // Lost/unclear response (or a retry after the server already deleted the user): ask the server.
  const firstError = result.ok ? null : result.error;
  if (firstError && firstError !== 'PARTIAL_DELETE') {
    try {
      const probe = await sb.auth.getUser(token);
      if (isDeletedUserProbeError(probe.error as { status?: number; code?: string; message?: string } | null)) {
        // Auth record is gone, but the lost response means storage cleanup was not confirmed.
        result = { ok: true, storageCleanupUnconfirmed: true };
      } else if (firstError !== 'SESSION_EXPIRED' && probe.error) {
        result = { ok: false, error: 'UNCONFIRMED', retryable: true };
      }
    } catch {
      if (firstError === 'SERVICE_UNAVAILABLE') result = { ok: false, error: 'UNCONFIRMED', retryable: true };
    }
  }

  if (!result.ok) {
    accountDeletionLock = false;
    return result;
  }

  uploadedRefCache.clear();
  signedUrlToRefCache.clear();
  await clearLocalCloudSession();
  // The deleted session is gone from this tab; a later sign-in (new account) must be able to sync.
  accountDeletionLock = false;
  return result;
}

/** User-facing copy for a failed deletion. Claims "not deleted" only when the server said so. */
export function deleteAccountErrorMessage(code: DeleteAccountErrorCode, isTr: boolean): string {
  switch (code) {
    case 'SESSION_EXPIRED':
    case 'NOT_SIGNED_IN':
      return isTr
        ? 'Oturumun doğrulanamadı. Tekrar giriş yapıp yeniden dene.'
        : 'Your session could not be verified. Sign in again and retry.';
    case 'PARTIAL_DELETE':
      return isTr
        ? 'Silme işlemi yarıda kaldı; hesabın henüz silinmedi. Lütfen tekrar dene; sorun sürerse minedreamtovision@gmail.com adresine yaz.'
        : 'Deletion did not finish and your account has not been deleted yet. Please retry; if it keeps failing, email minedreamtovision@gmail.com.';
    case 'CLOUD_NOT_CONFIGURED':
      return isTr ? 'Bulut hesabı bu cihazda etkin değil.' : 'Cloud Account is not enabled on this device.';
    case 'SYNC_BUSY':
      return isTr
        ? 'Şu an bir eşitleme sürüyor; silme başlatılmadı. Birkaç saniye sonra tekrar dene.'
        : 'A sync is still running, so deletion was not started. Please try again in a few seconds.';
    default:
      return isTr
        ? 'Silme işleminin sonucu doğrulanamadı. Tekrar dene; sorun sürerse minedreamtovision@gmail.com adresine yaz.'
        : 'We could not confirm whether deletion finished. Please retry; if it keeps failing, email minedreamtovision@gmail.com.';
  }
}

const DELETION_BLOCKED: CloudSyncResult = { ok: false, error: 'ACCOUNT_DELETION_IN_PROGRESS' };

/** Pushes the workspace (and uploads media). Refused while an account deletion runs in this tab. */
export async function pushCloudWorkspace(
  ...args: Parameters<typeof pushCloudWorkspaceUnlocked>
): Promise<CloudSyncResult> {
  if (accountDeletionLock) return DELETION_BLOCKED;
  try {
    return await trackSyncOp(() => pushCloudWorkspaceUnlocked(...args));
  } catch (e) {
    if (accountDeletionLock) return DELETION_BLOCKED;
    throw e;
  }
}

/** Pulls and merges the cloud workspace. Refused while an account deletion runs in this tab. */
export async function pullAndMergeCloudWorkspace(
  ...args: Parameters<typeof pullAndMergeCloudWorkspaceUnlocked>
): Promise<CloudSyncResult> {
  if (accountDeletionLock) return DELETION_BLOCKED;
  return trackSyncOp(() => pullAndMergeCloudWorkspaceUnlocked(...args));
}
