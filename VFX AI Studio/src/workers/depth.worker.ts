/// <reference lib="webworker" />
// Depth Anything V2 (small / base / large) running inside a dedicated worker.
// Handles model selection, backend fallback, single-frame inference, and disposal.

import {
  env,
  pipeline,
  RawImage,
  type DepthEstimationPipeline,
} from "@huggingface/transformers";

env.allowLocalModels = false;
env.allowRemoteModels = true;

export type ModelSize = "small" | "base" | "large";
export type DevicePref = "auto" | "webgpu" | "wasm";

const MODEL_IDS: Record<ModelSize, string> = {
  small: "onnx-community/depth-anything-v2-small",
  base: "onnx-community/depth-anything-v2-base",
  large: "onnx-community/depth-anything-v2-large",
};

type InitMsg = { type: "init"; model?: ModelSize; devicePref?: DevicePref };
type InferMsg = {
  type: "infer";
  id: number;
  width: number;
  height: number;
  pixels: ArrayBuffer;
};
type DisposeMsg = { type: "dispose" };
type InMsg = InitMsg | InferMsg | DisposeMsg;

let depthPipe: DepthEstimationPipeline | null = null;
let device: "webgpu" | "wasm" = "wasm";
let currentModel: ModelSize = "small";
let currentPref: DevicePref = "auto";

async function loadPipe(model: ModelSize, dev: "webgpu" | "wasm") {
  return (await pipeline("depth-estimation", MODEL_IDS[model], {
    device: dev,
    dtype: dev === "webgpu" ? "fp32" : "q8",
    progress_callback: (p: unknown) => {
      (self as unknown as Worker).postMessage({ type: "progress", payload: p });
    },
  })) as DepthEstimationPipeline;
}

async function ensurePipeline() {
  if (depthPipe) return depthPipe;

  const canUseWebGPU =
    typeof (self as unknown as { navigator?: { gpu?: unknown } }).navigator?.gpu !== "undefined";
  const wantGPU = currentPref === "auto" ? canUseWebGPU : currentPref === "webgpu";
  device = wantGPU && canUseWebGPU ? "webgpu" : "wasm";

  try {
    depthPipe = await loadPipe(currentModel, device);
  } catch (err) {
    if (device === "webgpu") {
      device = "wasm";
      depthPipe = await loadPipe(currentModel, "wasm");
    } else {
      throw err;
    }
  }

  (self as unknown as Worker).postMessage({ type: "ready", device });
  return depthPipe;
}

self.onmessage = async (ev: MessageEvent<InMsg>) => {
  const msg = ev.data;
  try {
    if (msg.type === "init") {
      const nextModel = msg.model ?? currentModel;
      const nextPref = msg.devicePref ?? currentPref;
      // Reload if selection changed.
      if (depthPipe && (nextModel !== currentModel || nextPref !== currentPref)) {
        try { await depthPipe.dispose?.(); } catch { /* ignore */ }
        depthPipe = null;
      }
      currentModel = nextModel;
      currentPref = nextPref;
      await ensurePipeline();
      return;
    }
    if (msg.type === "dispose") {
      try {
        await depthPipe?.dispose?.();
      } catch {
        /* ignore */
      }
      depthPipe = null;
      return;
    }
    if (msg.type === "infer") {
      const pipe = await ensurePipeline();
      const rgba = new Uint8ClampedArray(msg.pixels);
      // RawImage expects channel-last (RGB or RGBA). We provide RGBA (4 channels).
      const image = new RawImage(rgba, msg.width, msg.height, 4);
      const out = await pipe(image);
      // out.depth is a RawImage-like tensor with normalized values 0..255 (single channel).
      const depth = out.depth;
      const depthData = new Uint8Array(depth.data as unknown as ArrayLike<number>);
      const buffer = depthData.buffer.slice(0);
      (self as unknown as Worker).postMessage(
        {
          type: "result",
          id: msg.id,
          width: depth.width,
          height: depth.height,
          depth: buffer,
        },
        [buffer],
      );
    }
  } catch (err) {
    (self as unknown as Worker).postMessage({
      type: "error",
      id: msg.type === "infer" ? msg.id : undefined,
      message: err instanceof Error ? err.message : String(err),
    });
  }
};

export {};