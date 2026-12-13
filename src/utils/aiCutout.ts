import { cropToOpaqueBounds } from './cutout';

export interface AiCutoutProgress {
  stage: 'loading' | 'segmenting';
  percent: number;
}

export interface AiCutoutResult {
  dataUrl: string;
  width: number;
  height: number;
}

const MODEL_ID = 'Xenova/modnet';
const MAX_INFER_EDGE = 960;

type BgPipeline = ((
  input: unknown
) => Promise<{
  toCanvas: () => HTMLCanvasElement | OffscreenCanvas;
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
  channels: number;
}>) & {
  dispose?: () => Promise<void> | void;
};

const IDLE_RELEASE_MS = 120_000;

let cachedPipelinePromise: Promise<BgPipeline> | null = null;
let loadedPipelineInstance: BgPipeline | null = null;
let idleReleaseTimer: ReturnType<typeof setTimeout> | null = null;
let activeInferences = 0;
let latestLoadProgress: AiCutoutProgress | null = null;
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
 * Releases the ONNX Runtime WebAssembly session from RAM when idle or before heavy video encoding
 * (model weights remain cached in the browser Cache API for fast reloads).
 */
export async function releaseAiCutoutMemory(): Promise<void> {
  clearIdleTimer();
  if (activeInferences > 0) return;
  const pipe = loadedPipelineInstance;
  loadedPipelineInstance = null;
  cachedPipelinePromise = null;
  latestLoadProgress = null;
  if (pipe && typeof pipe.dispose === 'function') {
    try {
      await pipe.dispose();
    } catch {
      // Ignore disposal failures across runtime versions
    }
  }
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

async function getModnetPipeline(
  onProgress?: (p: AiCutoutProgress) => void
): Promise<BgPipeline> {
  clearIdleTimer();
  if (onProgress) {
    progressSubscribers.add(onProgress);
    if (latestLoadProgress) {
      onProgress(latestLoadProgress);
    }
  }

  try {
    if (!cachedPipelinePromise) {
      latestLoadProgress = { stage: 'loading', percent: 4 };
      cachedPipelinePromise = (async () => {
        const { env, pipeline } = await import('@huggingface/transformers');
        env.allowLocalModels = false;
        env.useBrowserCache = true;
        // Keep WASM factory loaded directly from same-origin /ort/ (zero blob-script CSP conflict!)
        env.useWasmCache = false;

        const wasmCfg = (env.backends as {
          onnx?: {
            wasm?: {
              numThreads?: number;
              proxy?: boolean;
              wasmPaths?: string | { mjs: string; wasm: string };
            };
          };
        })?.onnx?.wasm;

        if (wasmCfg) {
          wasmCfg.numThreads = 1;
          wasmCfg.proxy = false;
          wasmCfg.wasmPaths = resolveOrtWasmPaths();
        }

        const fileProgress = new Map<string, { loaded: number; total: number }>();

        const pipe = await pipeline('background-removal', MODEL_ID, {
          dtype: 'q8',
          device: 'wasm',
          progress_callback: (info: {
            status?: string;
            file?: string;
            loaded?: number;
            total?: number;
            progress?: number;
          }) => {
            if (info.file && typeof info.loaded === 'number' && typeof info.total === 'number' && info.total > 0) {
              fileProgress.set(info.file, { loaded: info.loaded, total: info.total });
              let sumLoaded = 0;
              let sumTotal = 0;
              fileProgress.forEach((v) => {
                sumLoaded += v.loaded;
                sumTotal += v.total;
              });
              const pct = sumTotal > 0 ? Math.min(94, Math.round((sumLoaded / sumTotal) * 92)) : 12;
              notifyLoadProgress({ stage: 'loading', percent: Math.max(5, pct) });
            } else if (typeof info.progress === 'number') {
              notifyLoadProgress({
                stage: 'loading',
                percent: Math.max(5, Math.min(94, Math.round(info.progress * 0.92))),
              });
            }
          },
        });

        const typedPipe = pipe as unknown as BgPipeline;
        loadedPipelineInstance = typedPipe;
        return typedPipe;
      })().catch((err) => {
        // Allow clean retry if user was temporarily offline
        cachedPipelinePromise = null;
        loadedPipelineInstance = null;
        latestLoadProgress = null;
        throw err;
      });
    }

    return await cachedPipelinePromise;
  } finally {
    if (onProgress) {
      progressSubscribers.delete(onProgress);
    }
  }
}

/**
 * True on-device AI Portrait & Subject Matting powered by Apache-2.0 Xenova/modnet (Q8 ONNX).
 * - Zero server uploads (100% private in browser, cached in Cache API after first use).
 * - Preserves silky hair strands and smooth shoulder/clothing alpha edges on busy backgrounds.
 * - Caps working canvas at 960px & auto-disposes idle WASM sessions to prevent mobile Safari OOM.
 */
export async function applyAiPortraitBackgroundRemoval(
  img: HTMLImageElement,
  onProgress?: (p: AiCutoutProgress) => void
): Promise<AiCutoutResult> {
  activeInferences += 1;
  clearIdleTimer();
  onProgress?.({ stage: 'loading', percent: latestLoadProgress?.percent ?? 4 });

  try {
    const segmenter = await getModnetPipeline(onProgress);

    onProgress?.({ stage: 'segmenting', percent: 95 });
    const { RawImage } = await import('@huggingface/transformers');

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    const scale = Math.min(1, MAX_INFER_EDGE / Math.max(1, natW, natH));
    const w = Math.max(2, Math.round(natW * scale));
    const h = Math.max(2, Math.round(natH * scale));

    // Draw onto a capped offscreen canvas (avoids CORS taint errors & mobile multi-MP OOM)
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = w;
    srcCanvas.height = h;
    const srcCtx = srcCanvas.getContext('2d');
    if (!srcCtx) {
      srcCanvas.width = 0;
      srcCanvas.height = 0;
      throw new Error('CANVAS_UNAVAILABLE');
    }
    srcCtx.drawImage(img, 0, 0, w, h);

    try {
      const rawIn = RawImage.fromCanvas(srcCanvas);
      const rawOut = await segmenter(rawIn);

      // Composite silky alpha matte directly onto our clean full-color canvas
      const outCanvas = document.createElement('canvas');
      outCanvas.width = w;
      outCanvas.height = h;
      const outCtx = outCanvas.getContext('2d');
      if (!outCtx) {
        outCanvas.width = 0;
        outCanvas.height = 0;
        throw new Error('CANVAS_UNAVAILABLE');
      }

      let matteCanvas: HTMLCanvasElement | OffscreenCanvas | null = null;
      try {
        matteCanvas = rawOut.toCanvas();
        outCtx.drawImage(matteCanvas as CanvasImageSource, 0, 0, w, h);

        // Gentle alpha threshold polish to eliminate faint misty background halos while keeping soft hair edges
        const imgData = outCtx.getImageData(0, 0, w, h);
        const px = imgData.data;
        for (let i = 3; i < px.length; i += 4) {
          const a = px[i];
          if (a < 18) {
            px[i] = 0;
          } else if (a > 240) {
            px[i] = 255;
          } else {
            // Smooth contrast ramp on semi-transparent hair/clothing edge
            const norm = (a - 18) / (240 - 18);
            px[i] = Math.round(Math.pow(norm, 1.08) * 255);
          }
        }
        outCtx.putImageData(imgData, 0, 0);

        onProgress?.({ stage: 'segmenting', percent: 100 });
        const cropped = cropToOpaqueBounds(outCanvas, 6);
        return cropped;
      } finally {
        if (matteCanvas) {
          matteCanvas.width = 0;
          matteCanvas.height = 0;
          matteCanvas = null;
        }
        outCanvas.width = 0;
        outCanvas.height = 0;
      }
    } finally {
      srcCanvas.width = 0;
      srcCanvas.height = 0;
    }
  } finally {
    activeInferences = Math.max(0, activeInferences - 1);
    if (activeInferences === 0 && cachedPipelinePromise) {
      scheduleIdleRelease();
    }
  }
}

export function isAiCutoutModelLoaded(): boolean {
  return cachedPipelinePromise !== null;
}
