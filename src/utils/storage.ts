import type { BoardState, WorkspaceState } from '../types/board';

const DB_NAME = 'myvision_studio_db';
const STORE_NAME = 'boards';
const LEGACY_BOARD_KEY = 'active_board_v1';
const WORKSPACE_KEY = 'workspace_v2';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function normalizeBoard(raw: Partial<BoardState> & { items: BoardState['items'] }, fallbackId: string): BoardState {
  return {
    id: raw.id || fallbackId,
    title: raw.title || 'MINE 2027',
    year: raw.year || 2027,
    updatedAt: raw.updatedAt || new Date().toISOString(),
    themeId: raw.themeId || 'minimalist',
    boardFilter: raw.boardFilter || 'none',
    customBgColor: raw.customBgColor,
    customBgImage: raw.customBgImage,
    showSignature: raw.showSignature ?? true,
    ratioId: raw.ratioId || 'desktop',
    items: Array.isArray(raw.items) ? raw.items : [],
    showClockSafeZone: raw.showClockSafeZone ?? true,
    soundEnabled: raw.soundEnabled ?? true,
    sealedAt: raw.sealedAt,
    personalMantra: raw.personalMantra,
    timeCapsule: raw.timeCapsule,
    monthlySteps: Array.isArray(raw.monthlySteps) ? raw.monthlySteps : [],
    astro: raw.astro || {
      enabled: true,
      birthDate: '',
      zodiacSign: 'sagittarius',
    },
  };
}

export async function saveWorkspaceToDB(workspace: WorkspaceState): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(workspace, WORKSPACE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback silent ignore if IndexedDB is unavailable in restricted mode
  }
}

export async function loadWorkspaceFromDB(): Promise<WorkspaceState | null> {
  try {
    const db = await openDB();
    return await new Promise<WorkspaceState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(WORKSPACE_KEY);

      req.onsuccess = () => {
        const ws = req.result as WorkspaceState | undefined;
        if (ws && Array.isArray(ws.boards) && ws.boards.length > 0) {
          const normalizedBoards = ws.boards.map((b, i) => normalizeBoard(b, `board-${i + 1}`));
          const activeExists = normalizedBoards.some((b) => b.id === ws.activeBoardId);
          resolve({
            activeBoardId: activeExists ? ws.activeBoardId : normalizedBoards[0].id,
            boards: normalizedBoards,
          });
          return;
        }

        // Seamless migration from V1.0 single-board persistence
        const legacyReq = store.get(LEGACY_BOARD_KEY);
        legacyReq.onsuccess = () => {
          const legacy = legacyReq.result as BoardState | undefined;
          if (legacy && Array.isArray(legacy.items)) {
            const migrated = normalizeBoard(legacy, 'board-main-2027');
            resolve({
              activeBoardId: migrated.id,
              boards: [migrated],
            });
          } else {
            resolve(null);
          }
        };
        legacyReq.onerror = () => resolve(null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export function exportBoardToJsonFile(board: BoardState): void {
  const payload = {
    app: 'MINE — Dream to Vision',
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    board,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const safeName = (board.title || 'mine-2027')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/gi, '-')
    .replace(/^-+|-+$/g, '');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName || 'mine-2027'}.mine.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseImportedBoardJson(text: string): BoardState | null {
  try {
    const parsed = JSON.parse(text);
    const candidate = parsed?.board && Array.isArray(parsed.board.items) ? parsed.board : parsed;
    if (!candidate || !Array.isArray(candidate.items)) return null;
    return normalizeBoard(
      {
        ...candidate,
        id: `board-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        updatedAt: new Date().toISOString(),
      },
      `board-${Date.now()}`
    );
  } catch {
    return null;
  }
}

/**
 * Reads an uploaded image file and optimizes its max dimension (up to 1400px)
 * while preserving transparency if PNG/WebP, keeping canvas & IndexedDB fast.
 */
export function fileToOptimizedDataUrl(
  file: File,
  maxDimension = 1400
): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataUrl: reader.result as string, width, height });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const keepPng = file.type === 'image/png' || file.type === 'image/webp';
        const dataUrl = keepPng
          ? canvas.toDataURL('image/png')
          : canvas.toDataURL('image/jpeg', 0.9);
        resolve({ dataUrl, width, height });
      };
      img.onerror = () => reject(new Error('Invalid image'));
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}
