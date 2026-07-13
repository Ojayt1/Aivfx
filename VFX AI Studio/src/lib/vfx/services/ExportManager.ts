// ExportManager — PNG-zip / WebM / MP4 / bundle-zip export facade.

import {
  exportBundleZip,
  exportPngSequenceZip,
  exportVideo,
  downloadBlob,
  type ExportProgress,
} from "../exportSequence";
import { VideoEncoder } from "./VideoEncoder";
import type { ExportKind, ExportQuality } from "../ffmpegExport";
import type { ProcessedFrame } from "../pipeline";

export type ExportFormat = "png-zip" | "webm" | "mp4" | "bundle-zip";

export type ExportFrame = {
  index: number;
  timestamp: number;
  width: number;
  height: number;
  source: Uint8ClampedArray;
  rawDepth: Uint8Array;
  depth?: Uint8ClampedArray;
  normal?: Uint8ClampedArray;
  inferMs?: number;
};

export type BaseExportParams = {
  frames: ExportFrame[];
  fps: number;
  kind: ExportKind;
  onProgress?: ExportProgress;
  signal?: AbortSignal;
};

export type Mp4ExportParams = BaseExportParams & { quality: ExportQuality };

function pick(frames: ExportFrame[], kind: ExportKind): Uint8ClampedArray[] {
  return frames
    .map((f) => (kind === "depth" ? f.depth : f.normal))
    .filter((b): b is Uint8ClampedArray => !!b);
}

function toProcessed(frames: ExportFrame[]): ProcessedFrame[] {
  return frames.map((f) => ({
    index: f.index,
    timestamp: f.timestamp,
    width: f.width,
    height: f.height,
    source: f.source,
    rawDepth: f.rawDepth,
    depth: f.depth ?? new Uint8ClampedArray(f.width * f.height * 4),
    normal: f.normal ?? new Uint8ClampedArray(f.width * f.height * 4),
    inferMs: f.inferMs ?? 0,
  }));
}

export class ExportManager {
  private encoder = new VideoEncoder();

  async exportPngZip(params: BaseExportParams): Promise<Blob> {
    if (!params.frames.length) throw new Error("No frames to export");
    return exportPngSequenceZip(toProcessed(params.frames), params.onProgress, params.signal);
  }

  async exportWebm(
    params: BaseExportParams,
  ): Promise<{ blob: Blob; ext: "mp4" | "webm"; mime: string }> {
    if (!params.frames.length) throw new Error("No frames to export");
    return exportVideo(toProcessed(params.frames), params.fps, params.kind, params.signal);
  }

  async exportMp4(params: Mp4ExportParams): Promise<Blob> {
    if (!params.frames.length) throw new Error("No frames to export");
    const total = params.frames.length;
    return this.encoder.encodeMP4({
      frames: toProcessed(params.frames),
      fps: params.fps,
      kind: params.kind,
      quality: params.quality,
      onProgress: ({ ratio, label }) =>
        params.onProgress?.(Math.round(ratio * total), total, label ?? "encode"),
      signal: params.signal,
    });
  }

  async exportBundle(params: {
    frames: ExportFrame[];
    fps: number;
    onProgress?: ExportProgress;
    signal?: AbortSignal;
  }): Promise<Blob> {
    return exportBundleZip(toProcessed(params.frames), params.fps, params.onProgress, params.signal);
  }

  download(blob: Blob, filename: string) {
    downloadBlob(blob, filename);
  }
}

export type { ExportProgress, ExportKind, ExportQuality };
