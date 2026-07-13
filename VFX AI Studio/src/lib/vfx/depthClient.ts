// Thin client that owns the depth worker lifecycle and exposes an async infer() API.

export type ModelSize = "small" | "base" | "large";
export type DevicePref = "auto" | "webgpu" | "wasm";

export type DepthProgress =
  | { status: "downloading"; file?: string; progress?: number; loaded?: number; total?: number }
  | { status: "ready" }
  | { status: string; [k: string]: unknown };

export type DepthResult = {
  width: number;
  height: number;
  depth: Uint8Array;
};

export type DepthClientEvents = {
  onProgress?: (p: DepthProgress) => void;
  onReady?: (device: "webgpu" | "wasm") => void;
  onError?: (message: string) => void;
};

export class DepthClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (r: DepthResult) => void; reject: (e: Error) => void }
  >();
  private events: DepthClientEvents;
  device: "webgpu" | "wasm" | null = null;

  constructor(events: DepthClientEvents = {}) {
    this.events = events;
  }

  async init(opts: { model?: ModelSize; devicePref?: DevicePref } = {}): Promise<void> {
    if (this.worker) {
      this.worker.postMessage({ type: "init", model: opts.model, devicePref: opts.devicePref });
      this.device = null;
      return;
    }
    this.worker = new Worker(new URL("../../workers/depth.worker.ts", import.meta.url), {
      type: "module",
    });
    this.worker.onmessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (data.type === "progress") {
        this.events.onProgress?.(data.payload as DepthProgress);
      } else if (data.type === "ready") {
        this.device = data.device;
        this.events.onReady?.(data.device);
      } else if (data.type === "result") {
        const p = this.pending.get(data.id);
        if (p) {
          this.pending.delete(data.id);
          p.resolve({
            width: data.width,
            height: data.height,
            depth: new Uint8Array(data.depth as ArrayBuffer),
          });
        }
      } else if (data.type === "error") {
        if (typeof data.id === "number") {
          const p = this.pending.get(data.id);
          if (p) {
            this.pending.delete(data.id);
            p.reject(new Error(data.message));
          }
        } else {
          this.events.onError?.(data.message);
        }
      }
    };
    this.worker.onerror = (e) => {
      this.events.onError?.(e.message || "Worker error");
    };
    this.worker.postMessage({ type: "init", model: opts.model, devicePref: opts.devicePref });
  }

  infer(image: ImageData): Promise<DepthResult> {
    if (!this.worker) throw new Error("DepthClient not initialized");
    const id = this.nextId++;
    // Copy pixels into a transferable buffer.
    const buf = new Uint8ClampedArray(image.data).buffer;
    return new Promise<DepthResult>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage(
        { type: "infer", id, width: image.width, height: image.height, pixels: buf },
        [buf],
      );
    });
  }

  dispose() {
    for (const [, p] of this.pending) p.reject(new Error("Disposed"));
    this.pending.clear();
    this.worker?.postMessage({ type: "dispose" });
    this.worker?.terminate();
    this.worker = null;
    this.device = null;
  }
}