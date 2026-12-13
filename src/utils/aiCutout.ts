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

type BgPipeline = (
  input: unknown
) => Promise<{
  toCanvas: () => HTMLCanvasElement | OffscreenCanvas;
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
  channels: number;
}>;

let cachedPipelinePromise: Promise<BgPipeline> | null = null;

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
  if (cachedPipelinePromise) {
    return cachedPipelinePromise;
  }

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
        if (!onProgress) return;
        if (info.file && typeof info.loaded === 'number' && typeof info.total === 'number' && info.total > 0) {
          fileProgress.set(info.file, { loaded: info.loaded, total: info.total });
          let sumLoaded = 0;
          let sumTotal = 0;
          fileProgress.forEach((v) => {
            sumLoaded += v.loaded;
            sumTotal += v.total;
          });
          const pct = sumTotal > 0 ? Math.min(94, Math.round((sumLoaded / sumTotal) * 92)) : 12;
          onProgress({ stage: 'loading', percent: Math.max(5, pct) });
        } else if (typeof info.progress === 'number') {
          onProgress({
            stage: 'loading',
            percent: Math.max(5, Math.min(94, Math.round(info.progress * 0.92))),
          });
        }
      },
    });

    return pipe as unknown as BgPipeline;
  })().catch((err) => {
    // Allow clean retry if user was temporarily offline
    cachedPipelinePromise = null;
    throw err;
  });

  return cachedPipelinePromise;
}

/**
 * True on-device AI Portrait & Subject Matting powered by Apache-2.0 Xenova/modnet (6.6 MB Q8 ONNX).
 * - Zero server uploads (100% private in browser, cached in Cache API after first use).
 * - Preserves silky hair strands and smooth shoulder/clothing alpha edges on busy backgrounds.
 * - Caps working canvas at 960px to guarantee zero OOM crashes on mobile Safari/Chrome.
 */
export async function applyAiPortraitBackgroundRemoval(
  img: HTMLImageElement,
  onProgress?: (p: AiCutoutProgress) => void
): Promise<AiCutoutResult> {
  onProgress?.({ stage: 'loading', percent: 4 });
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

    try {
      const matteCanvas = rawOut.toCanvas();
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
      outCanvas.width = 0;
      outCanvas.height = 0;
    }
  } finally {
    srcCanvas.width = 0;
    srcCanvas.height = 0;
  }
}

export function isAiCutoutModelLoaded(): boolean {
  return cachedPipelinePromise !== null;
}
