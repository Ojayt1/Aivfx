// VideoUploader — validates + probes uploaded video files.
// Thin, reusable wrapper around probe.ts with a stable service shape.

import {
  estimateProcessing,
  formatBytes,
  formatDuration,
  isSupportedVideo,
  probeVideo,
  type VideoMeta,
} from "../probe";

export type UploadResult =
  | { ok: true; meta: VideoMeta }
  | { ok: false; reason: string; file: File };

export type UploadOptions = {
  maxSizeBytes?: number;
  signal?: AbortSignal;
};

export class VideoUploader {
  constructor(private opts: UploadOptions = {}) {}

  isSupported(file: File): boolean {
    return isSupportedVideo(file);
  }

  async upload(file: File, override: UploadOptions = {}): Promise<UploadResult> {
    const maxSize = override.maxSizeBytes ?? this.opts.maxSizeBytes;
    if (!this.isSupported(file)) {
      return { ok: false, reason: "Unsupported format", file };
    }
    if (maxSize && file.size > maxSize) {
      return {
        ok: false,
        reason: `File exceeds ${formatBytes(maxSize)} limit`,
        file,
      };
    }
    const meta = await probeVideo(file, { maxSizeBytes: maxSize });
    if (meta.status !== "ok") {
      return { ok: false, reason: meta.reason ?? "Probe failed", file };
    }
    return { ok: true, meta };
  }

  async uploadMany(files: File[], override: UploadOptions = {}): Promise<UploadResult[]> {
    return Promise.all(files.map((f) => this.upload(f, override)));
  }

  estimate(meta: VideoMeta, fps: number, device: "webgpu" | "wasm" | null = null) {
    return estimateProcessing(meta, fps, device);
  }

  static format = { bytes: formatBytes, duration: formatDuration };
}

export type { VideoMeta };
