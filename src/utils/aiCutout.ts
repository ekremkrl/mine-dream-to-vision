import { cropToOpaqueBounds } from './cutout.ts';

export interface AiCutoutProgress {
  stage: 'loading' | 'segmenting';
  percent: number;
}

export interface AiCutoutResult {
  dataUrl: string;
  width: number;
  height: number;
}

const MAX_INFER_EDGE = 960;
const IDLE_RELEASE_MS = 90_000;

type WorkerResponseMsg =
  | { type: 'progress'; id: number; stage: 'loading' | 'segmenting'; percent: number }
  | { type: 'result'; id: number; width: number; height: number; alphaBuffer: ArrayBuffer }
  | { type: 'error'; id: number; message: string };

interface PendingJob {
  resolve: (res: { width: number; height: number; alpha: Uint8Array }) => void;
  reject: (err: Error) => void;
  onProgress?: (p: AiCutoutProgress) => void;
}

let activeWorker: Worker | null = null;
let modelWarmed = false;
let nextJobId = 1;
let idleReleaseTimer: ReturnType<typeof setTimeout> | null = null;
let activeInferences = 0;
let latestLoadProgress: AiCutoutProgress | null = null;
const pendingJobs = new Map<number, PendingJob>();
const progressSubscribers = new Set<(p: AiCutoutProgress) => void>();

function notifyLoadProgress(progress: AiCutoutProgress): void {
  latestLoadProgress = progress;
  progressSubscribers.forEach((cb) => {
    try {
      cb(progress);
    } catch {
      // Ignore subscriber errors
    }
  });
}

function clearIdleTimer(): void {
  if (idleReleaseTimer !== null) {
    clearTimeout(idleReleaseTimer);
    idleReleaseTimer = null;
  }
}

function scheduleIdleRelease(): void {
  clearIdleTimer();
  if (typeof setTimeout === 'undefined') return;
  idleReleaseTimer = setTimeout(() => {
    idleReleaseTimer = null;
    if (activeInferences === 0) {
      void releaseAiCutoutMemory();
    }
  }, IDLE_RELEASE_MS);
}

/**
 * Terminates the dedicated AI Cutout Web Worker immediately when idle or before heavy Reels video
 * encoding, returning the entire ~150–250 MB ONNX WASM linear heap directly back to iOS Safari
 * (downloaded model weights stay cached in the browser Cache API for instant reloads).
 */
export async function releaseAiCutoutMemory(): Promise<void> {
  clearIdleTimer();
  if (activeInferences > 0) return;
  if (activeWorker) {
    try {
      activeWorker.terminate();
    } catch {
      // Ignore worker termination errors
    }
    activeWorker = null;
  }
  modelWarmed = false;
  latestLoadProgress = null;
  pendingJobs.forEach((job) => job.reject(new Error('AI_CUTOUT_RELEASED')));
  pendingJobs.clear();
}

function resolveOrtWasmPaths(): { mjs: string; wasm: string } {
  const baseHref =
    typeof window !== 'undefined'
      ? new URL(import.meta.env.BASE_URL || '/', window.location.origin).href
      : '/';
  const isOlderSafari =
    typeof navigator !== 'undefined' &&
    /^((?!chrome|android).)*safari/i.test(navigator.userAgent) &&
    !('gpu' in navigator);
  const suffix = isOlderSafari ? '' : '.asyncify';
  return {
    mjs: `${baseHref}ort/ort-wasm-simd-threaded${suffix}.mjs`,
    wasm: `${baseHref}ort/ort-wasm-simd-threaded${suffix}.wasm`,
  };
}

function ensureCutoutWorker(): Worker {
  if (activeWorker) return activeWorker;
  if (typeof Worker === 'undefined') {
    throw new Error('WEB_WORKER_UNAVAILABLE');
  }
  const worker = new Worker(new URL('../workers/aiCutout.worker.ts', import.meta.url), {
    type: 'module',
  });

  worker.onmessage = (event: MessageEvent<WorkerResponseMsg>) => {
    const msg = event.data;
    if (!msg) return;
    const job = pendingJobs.get(msg.id);

    if (msg.type === 'progress') {
      const progress: AiCutoutProgress = { stage: msg.stage, percent: msg.percent };
      notifyLoadProgress(progress);
      job?.onProgress?.(progress);
      return;
    }

    if (msg.type === 'result') {
      modelWarmed = true;
      pendingJobs.delete(msg.id);
      job?.resolve({
        width: msg.width,
        height: msg.height,
        alpha: new Uint8Array(msg.alphaBuffer),
      });
      return;
    }

    if (msg.type === 'error') {
      pendingJobs.delete(msg.id);
      job?.reject(new Error(msg.message || 'AI_CUTOUT_WORKER_FAILED'));
    }
  };

  worker.onerror = () => {
    const err = new Error('AI_CUTOUT_WORKER_CRASHED');
    pendingJobs.forEach((job) => job.reject(err));
    pendingJobs.clear();
    if (activeWorker === worker) {
      activeWorker = null;
      modelWarmed = false;
      latestLoadProgress = null;
    }
    try {
      worker.terminate();
    } catch {
      // Ignore cleanup errors
    }
  };

  activeWorker = worker;
  return worker;
}

/**
 * Pure matte compositor applying a 1-channel AI alpha mask onto an RGBA pixel buffer
 * with smooth contrast polish to remove faint background mist while preserving soft hair edges.
 */
export function applyAlphaMatteToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  alphaMask: Uint8Array,
  maskWidth: number,
  maskHeight: number
): void {
  const sameDims = width === maskWidth && height === maskHeight;
  for (let y = 0; y < height; y++) {
    const my = sameDims ? y : Math.min(maskHeight - 1, Math.floor((y * maskHeight) / height));
    const maskRowOffset = my * maskWidth;
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const mx = sameDims ? x : Math.min(maskWidth - 1, Math.floor((x * maskWidth) / width));
      const a = alphaMask[maskRowOffset + mx];
      const idx = (rowOffset + x) * 4 + 3;
      if (a < 18) {
        rgba[idx] = 0;
      } else if (a > 240) {
        rgba[idx] = 255;
      } else {
        const norm = (a - 18) / (240 - 18);
        rgba[idx] = Math.round(Math.pow(norm, 1.08) * 255);
      }
    }
  }
}

/**
 * True on-device AI Portrait & Subject Matting powered by Apache-2.0 Xenova/modnet (Q8 ONNX)
 * running inside a dedicated off-main-thread Web Worker.
 * - Zero server uploads (100% private in browser, cached in Cache API after first use).
 * - Preserves silky hair strands and smooth shoulder/clothing alpha edges on busy backgrounds.
 * - Caps working canvas at 960px & terminates idle Worker to truly reclaim WASM RAM on iOS Safari.
 */
export async function applyAiPortraitBackgroundRemoval(
  img: HTMLImageElement,
  onProgress?: (p: AiCutoutProgress) => void
): Promise<AiCutoutResult> {
  activeInferences += 1;
  clearIdleTimer();
  if (onProgress) {
    progressSubscribers.add(onProgress);
    onProgress({ stage: 'loading', percent: latestLoadProgress?.percent ?? 4 });
  }

  try {
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    const scale = Math.min(1, MAX_INFER_EDGE / Math.max(1, natW, natH));
    const w = Math.max(2, Math.round(natW * scale));
    const h = Math.max(2, Math.round(natH * scale));

    const workCanvas = document.createElement('canvas');
    workCanvas.width = w;
    workCanvas.height = h;
    const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
    if (!workCtx) {
      workCanvas.width = 0;
      workCanvas.height = 0;
      throw new Error('CANVAS_UNAVAILABLE');
    }

    try {
      workCtx.drawImage(img, 0, 0, w, h);
      const srcImageData = workCtx.getImageData(0, 0, w, h);
      // Copy RGBA buffer so we can transfer ownership cleanly to the Worker while keeping original pixels for compositing
      const transferCopy = new Uint8ClampedArray(srcImageData.data);
      const worker = ensureCutoutWorker();
      const jobId = nextJobId++;

      const matte = await new Promise<{ width: number; height: number; alpha: Uint8Array }>(
        (resolve, reject) => {
          pendingJobs.set(jobId, { resolve, reject, onProgress });
          worker.postMessage(
            {
              type: 'segment',
              id: jobId,
              width: w,
              height: h,
              rgbaBuffer: transferCopy.buffer,
              ortWasmPaths: resolveOrtWasmPaths(),
            },
            [transferCopy.buffer]
          );
        }
      );

      applyAlphaMatteToRgba(srcImageData.data, w, h, matte.alpha, matte.width, matte.height);
      workCtx.putImageData(srcImageData, 0, 0);

      onProgress?.({ stage: 'segmenting', percent: 100 });
      return cropToOpaqueBounds(workCanvas, 6);
    } finally {
      workCanvas.width = 0;
      workCanvas.height = 0;
    }
  } finally {
    if (onProgress) {
      progressSubscribers.delete(onProgress);
    }
    activeInferences = Math.max(0, activeInferences - 1);
    if (activeInferences === 0 && activeWorker) {
      scheduleIdleRelease();
    }
  }
}

export function isAiCutoutModelLoaded(): boolean {
  return modelWarmed && activeWorker !== null;
}
