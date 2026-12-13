/**
 * Dedicated Web Worker for On-Device AI Portrait Matting (`Xenova/modnet` Q8 ONNX).
 *
 * Why a dedicated Worker?
 * 1. Keeps the main UI thread 100% responsive during model load & inference on iOS/Android.
 * 2. Calling `worker.terminate()` after idle or before Reels MP4 encoding immediately returns
 *    the entire ~150–250 MB ONNX Runtime WebAssembly linear memory heap back to iOS Safari
 *    (preventing tab OOM crashes!).
 */

interface SegmentRequest {
  type: 'segment';
  id: number;
  width: number;
  height: number;
  rgbaBuffer: ArrayBuffer;
  ortWasmPaths: { mjs: string; wasm: string };
}

type WorkerResponse =
  | { type: 'progress'; id: number; stage: 'loading' | 'segmenting'; percent: number }
  | { type: 'result'; id: number; width: number; height: number; alphaBuffer: ArrayBuffer }
  | { type: 'error'; id: number; message: string };

type BgPipeline = (input: unknown) => Promise<{
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
  channels: number;
}>;

const MODEL_ID = 'Xenova/modnet';

let pipelinePromise: Promise<BgPipeline> | null = null;
let rawImageCtor: (new (data: Uint8ClampedArray, width: number, height: number, channels: 1 | 2 | 3 | 4) => unknown) | null = null;

function postResp(msg: WorkerResponse, transfer?: Transferable[]) {
  if (transfer && transfer.length > 0) {
    (self as unknown as { postMessage: (m: unknown, t: Transferable[]) => void }).postMessage(msg, transfer);
  } else {
    self.postMessage(msg);
  }
}

async function getPipeline(
  reqId: number,
  ortWasmPaths: { mjs: string; wasm: string }
): Promise<BgPipeline> {
  if (!pipelinePromise) {
    pipelinePromise = (async () => {
      const mod = await import('@huggingface/transformers');
      const { env, pipeline, RawImage } = mod;
      rawImageCtor = RawImage as unknown as typeof rawImageCtor;

      env.allowLocalModels = false;
      env.useBrowserCache = true;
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
        wasmCfg.wasmPaths = ortWasmPaths;
      }

      const fileProgress = new Map<string, { loaded: number; total: number }>();

      const pipe = await pipeline('background-removal', MODEL_ID, {
        dtype: 'q8',
        device: 'wasm',
        progress_callback: (rawInfo: unknown) => {
          const info = (rawInfo || {}) as {
            file?: string;
            loaded?: number;
            total?: number;
            progress?: number;
          };
          if (
            info.file &&
            typeof info.loaded === 'number' &&
            typeof info.total === 'number' &&
            info.total > 0
          ) {
            fileProgress.set(info.file, { loaded: info.loaded, total: info.total });
            let sumLoaded = 0;
            let sumTotal = 0;
            fileProgress.forEach((v) => {
              sumLoaded += v.loaded;
              sumTotal += v.total;
            });
            const pct = sumTotal > 0 ? Math.min(94, Math.round((sumLoaded / sumTotal) * 92)) : 12;
            postResp({ type: 'progress', id: reqId, stage: 'loading', percent: Math.max(5, pct) });
          } else if (typeof info.progress === 'number') {
            postResp({
              type: 'progress',
              id: reqId,
              stage: 'loading',
              percent: Math.max(5, Math.min(94, Math.round(info.progress * 0.92))),
            });
          }
        },
      });

      return pipe as unknown as BgPipeline;
    })().catch((err) => {
      pipelinePromise = null;
      throw err;
    });
  }

  return pipelinePromise;
}

self.onmessage = async (event: MessageEvent<SegmentRequest>) => {
  const msg = event.data;
  if (!msg || msg.type !== 'segment') return;

  try {
    postResp({ type: 'progress', id: msg.id, stage: 'loading', percent: 4 });
    const segmenter = await getPipeline(msg.id, msg.ortWasmPaths);
    if (!rawImageCtor) {
      const mod = await import('@huggingface/transformers');
      rawImageCtor = mod.RawImage as unknown as typeof rawImageCtor;
    }

    postResp({ type: 'progress', id: msg.id, stage: 'segmenting', percent: 95 });
    const rgba = new Uint8ClampedArray(msg.rgbaBuffer);
    const rawIn = new rawImageCtor!(rgba, msg.width, msg.height, 4);
    const rawOut = await segmenter(rawIn);

    const outW = rawOut.width;
    const outH = rawOut.height;
    const pixelCount = outW * outH;
    const alpha = new Uint8Array(pixelCount);
    const data = rawOut.data;
    const ch = rawOut.channels;

    if (ch === 1) {
      alpha.set(data.subarray(0, pixelCount));
    } else if (ch === 4) {
      for (let i = 0; i < pixelCount; i++) {
        alpha[i] = data[i * 4 + 3];
      }
    } else {
      for (let i = 0; i < pixelCount; i++) {
        alpha[i] = data[i * ch];
      }
    }

    postResp(
      {
        type: 'result',
        id: msg.id,
        width: outW,
        height: outH,
        alphaBuffer: alpha.buffer,
      },
      [alpha.buffer]
    );
  } catch (err) {
    postResp({
      type: 'error',
      id: msg.id,
      message: err instanceof Error ? err.message : 'AI_CUTOUT_WORKER_FAILED',
    });
  }
};
