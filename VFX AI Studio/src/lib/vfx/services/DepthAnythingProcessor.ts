// DepthAnythingProcessor — service wrapper around DepthClient.
// Owns the Web Worker lifecycle, exposes an infer() call, and applies
// depth post-processing (contrast, smoothing, clipping, inversion).

import { DepthClient, type DevicePref, type ModelSize } from "../depthClient";
import {
  DEFAULT_ADJUST,
  processDepth,
  toGrayscaleRGBA,
  type DepthAdjust,
} from "../depthPost";

export type DepthProcessorEvents = {
  onProgress?: (payload: unknown) => void;
  onReady?: (device: "webgpu" | "wasm") => void;
  onError?: (message: string) => void;
};

export type DepthOutput = {
  width: number;
  height: number;
  raw: Uint8Array; // pre-adjust depth (0..255)
  adjusted: Uint8Array; // post-adjust depth (0..255)
  rgba: Uint8ClampedArray; // grayscale RGBA preview
  inferMs: number;
};

export class DepthAnythingProcessor {
  private client: DepthClient | null = null;
  private ready = false;

  constructor(private events: DepthProcessorEvents = {}) {}

  async load(opts: { model?: ModelSize; devicePref?: DevicePref } = {}): Promise<void> {
    this.client = new DepthClient({
      onProgress: (p) => this.events.onProgress?.(p),
      onReady: (d) => {
        this.ready = true;
        this.events.onReady?.(d);
      },
      onError: (m) => this.events.onError?.(m),
    });
    await this.client.init({ model: opts.model, devicePref: opts.devicePref });
    // Wait until worker signals device readiness.
    await new Promise<void>((resolve) => {
      const start = Date.now();
      const tick = () => {
        if (this.client?.device) return resolve();
        if (Date.now() - start > 120_000) return resolve();
        setTimeout(tick, 100);
      };
      tick();
    });
  }

  isReady() {
    return this.ready && !!this.client?.device;
  }

  get device() {
    return this.client?.device ?? null;
  }

  async process(image: ImageData, adjust: DepthAdjust = DEFAULT_ADJUST): Promise<DepthOutput> {
    if (!this.client) throw new Error("DepthAnythingProcessor not loaded");
    const t0 = performance.now();
    const r = await this.client.infer(image);
    const adjusted = processDepth(r.depth, r.width, r.height, adjust);
    return {
      width: r.width,
      height: r.height,
      raw: r.depth,
      adjusted,
      rgba: toGrayscaleRGBA(adjusted),
      inferMs: performance.now() - t0,
    };
  }

  dispose() {
    this.client?.dispose();
    this.client = null;
    this.ready = false;
  }
}

export type { DepthAdjust, ModelSize, DevicePref };
