// Export helpers for depth sequences: individual PNGs, PNG-in-ZIP, and video.

import { zip, strToU8 } from "fflate";
import { depthToPngBlob } from "./depthPost";
import { encodeFrames } from "./encoder";
import type { ProcessedFrame } from "./pipeline";

function pad(n: number, width = 5): string {
  return n.toString().padStart(width, "0");
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export type ExportProgress = (done: number, total: number, label: string) => void;

export async function exportPngSequenceZip(
  frames: ProcessedFrame[],
  onProgress?: ExportProgress,
  signal?: AbortSignal,
): Promise<Blob> {
  const files: Record<string, Uint8Array> = {};
  const total = frames.length;
  for (let i = 0; i < frames.length; i++) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const f = frames[i];
    const png = await depthToPngBlob(f.rawDepth, f.width, f.height);
    files[`depth_${pad(i + 1)}.png`] = new Uint8Array(await png.arrayBuffer());
    onProgress?.(i + 1, total, "Rendering PNGs");
  }
  files["README.txt"] = strToU8(
    `VFX AI — Depth Anything V2 sequence\nFrames: ${frames.length}\nResolution: ${frames[0]?.width}x${frames[0]?.height}\n`,
  );
  return await new Promise<Blob>((resolve, reject) => {
    zip(files, { level: 6 }, (err, data) => {
      if (err) return reject(err);
      resolve(new Blob([data as BlobPart], { type: "application/zip" }));
    });
  });
}

/**
 * Encode a sequence into a video Blob. Attempts MP4 (Safari, recent Chrome)
 * and falls back to WebM. Returns the blob plus the picked container/extension.
 */
export async function exportVideo(
  frames: ProcessedFrame[],
  fps: number,
  kind: "depth" | "normal" = "depth",
  signal?: AbortSignal,
): Promise<{ blob: Blob; ext: "mp4" | "webm"; mime: string }> {
  if (frames.length === 0) throw new Error("No frames to encode");
  const buffers = frames.map((f) => (kind === "depth" ? f.depth : f.normal));
  const w = frames[0].width;
  const h = frames[0].height;

  // encodeFrames uses MediaRecorder; try MP4 mime first via a probe.
  const mp4Mimes = ["video/mp4;codecs=avc1.42E01E", "video/mp4;codecs=avc1", "video/mp4"];
  let preferMp4 = false;
  if (typeof MediaRecorder !== "undefined") {
    preferMp4 = mp4Mimes.some((m) => MediaRecorder.isTypeSupported(m));
  }

  const blob = await encodeFrames(buffers, {
    width: w,
    height: h,
    fps,
    signal,
    // encoder.ts always uses WebM; MP4 requires the caller to pass a mime.
    // We pass mp4 mime when supported by patching encodeFrames below.
    preferredMime: preferMp4 ? mp4Mimes.find((m) => MediaRecorder.isTypeSupported(m)) : undefined,
  });

  const type = blob.type || (preferMp4 ? "video/mp4" : "video/webm");
  const ext: "mp4" | "webm" = type.includes("mp4") ? "mp4" : "webm";
  return { blob, ext, mime: type };
}

/**
 * Bundle a video + the PNG sequence into a single ZIP archive.
 */
export async function exportBundleZip(
  frames: ProcessedFrame[],
  fps: number,
  onProgress?: ExportProgress,
  signal?: AbortSignal,
): Promise<Blob> {
  const files: Record<string, Uint8Array> = {};
  const total = frames.length + 1;

  for (let i = 0; i < frames.length; i++) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const f = frames[i];
    const png = await depthToPngBlob(f.rawDepth, f.width, f.height);
    files[`png/depth_${pad(i + 1)}.png`] = new Uint8Array(await png.arrayBuffer());
    onProgress?.(i + 1, total, "Rendering PNGs");
  }

  onProgress?.(total - 1, total, "Encoding video");
  const video = await exportVideo(frames, fps, "depth", signal);
  files[`video/depth.${video.ext}`] = new Uint8Array(await video.blob.arrayBuffer());
  files["README.txt"] = strToU8(
    `VFX AI — Depth Anything V2 bundle\nFrames: ${frames.length}\nResolution: ${frames[0]?.width}x${frames[0]?.height}\nContains: PNG sequence + ${video.ext.toUpperCase()} video\n`,
  );

  onProgress?.(total, total, "Packaging");
  return await new Promise<Blob>((resolve, reject) => {
    zip(files, { level: 6 }, (err, data) => {
      if (err) return reject(err);
      resolve(new Blob([data as BlobPart], { type: "application/zip" }));
    });
  });
}