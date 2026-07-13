// Orchestrates the full Upload → Frames → Depth → Normals → Preview → Export pipeline.
// Cancellation via AbortController. Emits stage + progress events.

import { DepthClient, type DepthProgress, type ModelSize, type DevicePref } from "./depthClient";
import { extractFrames, loadVideo, type VideoInfo } from "./frames";
import { depthToNormalRGBA, DEFAULT_NORMAL_ADJUST, type NormalAdjust } from "./normals";
import { DEFAULT_ADJUST, processDepth, toGrayscaleRGBA, type DepthAdjust } from "./depthPost";
import { encodeFrames } from "./encoder";

export type Stage =
  | "idle"
  | "loading-model"
  | "reading-video"
  | "extracting-frames"
  | "depth"
  | "normals"
  | "preview"
  | "encoding"
  | "done"
  | "cancelled"
  | "error";

export type ProcessedFrame = {
  index: number;
  timestamp: number;
  width: number;
  height: number;
  source: Uint8ClampedArray; // RGBA
  rawDepth: Uint8Array; // raw single-channel depth from the model (0..255)
  depth: Uint8ClampedArray; // post-processed RGBA grayscale
  normal: Uint8ClampedArray; // RGBA
  inferMs: number;
};

export type PipelineEvents = {
  onStage: (s: Stage) => void;
  onModelProgress: (p: DepthProgress) => void;
  onDevice: (d: "webgpu" | "wasm") => void;
  onFrameProgress: (m: FrameMetrics) => void;
  onFrame: (f: ProcessedFrame) => void;
  onVideoInfo: (v: VideoInfo) => void;
  onExport: (blob: Blob) => void;
  onError: (message: string) => void;
};

export type FrameMetrics = {
  phase: "depth" | "normals" | "idle";
  current: number; // 1-based index of the frame just processed
  done: number;
  total: number;
  remaining: number;
  fps: number; // processing throughput (frames per second)
  etaSeconds: number;
};

export type PipelineOptions = {
  fps: number;
  maxSide: number;
  output: "depth" | "normal";
  model?: ModelSize;
  devicePref?: DevicePref;
  adjust?: DepthAdjust;
  normalAdjust?: NormalAdjust;
};

export class VfxPipeline {
  private controller = new AbortController();
  private depth: DepthClient | null = null;
  private frames: ProcessedFrame[] = [];
  private info: VideoInfo | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private running = false;
  private ev: PipelineEvents;

  constructor(ev: PipelineEvents) {
    this.ev = ev;
  }

  get signal() {
    return this.controller.signal;
  }

  isRunning() {
    return this.running;
  }

  getFrames() {
    return this.frames;
  }

  getInfo() {
    return this.info;
  }

  cancel() {
    if (!this.running) return;
    this.controller.abort();
  }

  reset() {
    this.cancel();
    this.depth?.dispose();
    this.depth = null;
    if (this.videoEl) {
      URL.revokeObjectURL(this.videoEl.src);
      this.videoEl = null;
    }
    this.frames = [];
    this.info = null;
    this.controller = new AbortController();
    this.running = false;
    this.ev.onStage("idle");
  }

  async run(file: File, opts: PipelineOptions) {
    if (this.running) return;
    this.reset();
    this.running = true;
    this.controller = new AbortController();
    const signal = this.controller.signal;
    const adjust = opts.adjust ?? DEFAULT_ADJUST;
    const normalAdjust = opts.normalAdjust ?? DEFAULT_NORMAL_ADJUST;

    try {
      // 1. Load video
      this.ev.onStage("reading-video");
      const { video, info } = await loadVideo(file);
      this.videoEl = video;
      this.info = info;
      this.ev.onVideoInfo(info);

      // 2. Load model
      this.ev.onStage("loading-model");
      this.depth = new DepthClient({
        onProgress: (p) => this.ev.onModelProgress(p),
        onReady: (d) => this.ev.onDevice(d),
        onError: (m) => this.ev.onError(m),
      });
      await this.depth.init({ model: opts.model, devicePref: opts.devicePref });
      // Wait until worker signals "ready" by triggering a dummy 4x4 infer.
      await new Promise<void>((resolve) => {
        const start = Date.now();
        const tick = () => {
          if (signal.aborted) return resolve();
          if (this.depth?.device) return resolve();
          if (Date.now() - start > 120_000) return resolve(); // 2 min cap
          setTimeout(tick, 100);
        };
        tick();
      });
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");

      // 3. Phase A — iterate frames: extract + depth. Normals are computed as a
      //    distinct phase after depth finishes for every frame.
      this.ev.onStage("extracting-frames");
      const totalFrames = Math.max(1, Math.floor(info.duration * opts.fps));
      let processed = 0;
      const runStart = performance.now();

      for await (const frame of extractFrames(video, info, {
        fps: opts.fps,
        maxSide: opts.maxSide,
        signal,
      })) {
        if (signal.aborted) throw new DOMException("Aborted", "AbortError");

        this.ev.onStage("depth");
        const t0 = performance.now();
        const depthResult = await this.depth!.infer(frame.imageData);
        const inferMs = performance.now() - t0;

        const adjusted = processDepth(depthResult.depth, depthResult.width, depthResult.height, adjust);
        const depthRGBA = toGrayscaleRGBA(adjusted);

        const pf: ProcessedFrame = {
          index: frame.index,
          timestamp: frame.timestamp,
          width: depthResult.width,
          height: depthResult.height,
          source: new Uint8ClampedArray(frame.imageData.data),
          rawDepth: depthResult.depth,
          depth: depthRGBA,
          // Placeholder — real normals are computed in phase B once depth completes.
          normal: new Uint8ClampedArray(depthResult.width * depthResult.height * 4),
          inferMs,
        };
        this.frames.push(pf);
        processed++;
        const elapsed = (performance.now() - runStart) / 1000;
        const throughput = processed / Math.max(0.001, elapsed);
        const remaining = Math.max(0, totalFrames - processed);
        const etaSeconds = throughput > 0 ? remaining / throughput : 0;
        this.ev.onFrame(pf);
        this.ev.onFrameProgress({
          phase: "depth",
          current: processed,
          done: processed,
          total: totalFrames,
          remaining,
          fps: throughput,
          etaSeconds,
        });
      }

      if (signal.aborted) throw new DOMException("Aborted", "AbortError");

      // Phase B — normals. Only reached if depth generation completed for every
      // extracted frame. Runs across the stored raw-depth buffers.
      this.ev.onStage("normals");
      const normalTotal = this.frames.length;
      const normalStart = performance.now();
      for (let i = 0; i < normalTotal; i++) {
        if (signal.aborted) throw new DOMException("Aborted", "AbortError");
        const pf = this.frames[i];
        const adjustedDepth = processDepth(pf.rawDepth, pf.width, pf.height, adjust);
        pf.normal = depthToNormalRGBA(adjustedDepth, pf.width, pf.height, normalAdjust);
        this.ev.onFrame(pf);
        const done = i + 1;
        const el = (performance.now() - normalStart) / 1000;
        const tp = done / Math.max(0.001, el);
        this.ev.onFrameProgress({
          phase: "normals",
          current: done,
          done,
          total: normalTotal,
          remaining: normalTotal - done,
          fps: tp,
          etaSeconds: tp > 0 ? (normalTotal - done) / tp : 0,
        });
        // Yield to the UI so the preview canvas can repaint between frames.
        await new Promise((r) => setTimeout(r, 0));
      }

      this.ev.onStage("preview");
      this.running = false;
      this.ev.onStage("done");
    } catch (err) {
      this.running = false;
      if ((err as Error)?.name === "AbortError") {
        this.ev.onStage("cancelled");
        return;
      }
      this.ev.onStage("error");
      this.ev.onError(err instanceof Error ? err.message : String(err));
    }
  }

  /**
   * Recompute post-processed depth + normal RGBA for every stored frame using
   * a new adjustment stack. Cheap: reuses the raw depth already in memory.
   */
  reapplyAdjust(adjust: DepthAdjust, strength = 2) {
    for (const pf of this.frames) {
      const adjusted = processDepth(pf.rawDepth, pf.width, pf.height, adjust);
      pf.depth = toGrayscaleRGBA(adjusted);
      pf.normal = depthToNormalRGBA(adjusted, pf.width, pf.height, strength);
    }
  }

  /**
   * Recompute normal RGBA for every stored frame using a fresh depth adjust +
   * normal adjust stack. Cheap: reuses the raw depth already in memory.
   */
  reapplyNormals(depthAdjust: DepthAdjust, normalAdjust: NormalAdjust) {
    for (const pf of this.frames) {
      const adjusted = processDepth(pf.rawDepth, pf.width, pf.height, depthAdjust);
      pf.depth = toGrayscaleRGBA(adjusted);
      pf.normal = depthToNormalRGBA(adjusted, pf.width, pf.height, normalAdjust);
    }
  }

  /**
   * Cheap live-preview path: recompute depth + normal RGBA for a SINGLE frame
   * only. Used while the user is dragging normal-map sliders so we don't
   * rebuild the entire processed sequence per input event.
   */
  reapplyNormalsForFrame(
    index: number,
    depthAdjust: DepthAdjust,
    normalAdjust: NormalAdjust,
  ) {
    const pf = this.frames[index];
    if (!pf) return;
    const adjusted = processDepth(pf.rawDepth, pf.width, pf.height, depthAdjust);
    pf.depth = toGrayscaleRGBA(adjusted);
    pf.normal = depthToNormalRGBA(adjusted, pf.width, pf.height, normalAdjust);
  }

  async export(kind: "depth" | "normal", fps: number): Promise<Blob | null> {
    if (this.frames.length === 0) return null;
    this.running = true;
    this.controller = new AbortController();
    try {
      this.ev.onStage("encoding");
      const w = this.frames[0].width;
      const h = this.frames[0].height;
      const buffers = this.frames.map((f) => (kind === "depth" ? f.depth : f.normal));
      const blob = await encodeFrames(buffers, {
        width: w,
        height: h,
        fps,
        signal: this.controller.signal,
      });
      this.ev.onExport(blob);
      this.ev.onStage("done");
      return blob;
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        this.ev.onStage("cancelled");
        return null;
      }
      this.ev.onStage("error");
      this.ev.onError(err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      this.running = false;
    }
  }
}