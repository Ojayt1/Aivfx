// Reconstruct H264 videos from processed frames using ffmpeg.wasm.
// Single-threaded core (no COOP/COEP needed). Streams raw RGBA into ffmpeg
// stdin-style via the virtual FS, then re-encodes to H264 in an MP4 container
// at a chosen quality tier. Progress and cancellation are surfaced through
// callbacks and an AbortSignal.

import { FFmpeg } from "@ffmpeg/ffmpeg";
import { toBlobURL } from "@ffmpeg/util";
import type { ProcessedFrame } from "./pipeline";

export type ExportQuality = "low" | "medium" | "high" | "lossless";
export type ExportKind = "depth" | "normal";

export type FFmpegProgress = (info: {
  ratio: number; // 0..1
  label: string;
  currentFrame?: number;
  totalFrames?: number;
}) => void;

// Map each quality tier to libx264 CRF + preset. Lower CRF = higher quality.
// Lossless uses CRF 0 and the veryslow-ish preset to keep filesize reasonable.
const QUALITY_MAP: Record<ExportQuality, { crf: number; preset: string; pixFmt: string }> = {
  low: { crf: 28, preset: "veryfast", pixFmt: "yuv420p" },
  medium: { crf: 23, preset: "medium", pixFmt: "yuv420p" },
  high: { crf: 18, preset: "slow", pixFmt: "yuv420p" },
  lossless: { crf: 0, preset: "veryfast", pixFmt: "yuv444p" },
};

// ffmpeg.wasm single-thread core hosted on unpkg. Fetched via toBlobURL so the
// worker can `importScripts` it without cross-origin restrictions.
const CORE_BASE = "https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd";

let sharedFfmpeg: FFmpeg | null = null;
let sharedLoad: Promise<FFmpeg> | null = null;

async function getFfmpeg(onLog?: (msg: string) => void): Promise<FFmpeg> {
  if (sharedFfmpeg && sharedFfmpeg.loaded) return sharedFfmpeg;
  if (sharedLoad) return sharedLoad;
  sharedLoad = (async () => {
    const ff = new FFmpeg();
    if (onLog) ff.on("log", ({ message }) => onLog(message));
    const [coreURL, wasmURL] = await Promise.all([
      toBlobURL(`${CORE_BASE}/ffmpeg-core.js`, "text/javascript"),
      toBlobURL(`${CORE_BASE}/ffmpeg-core.wasm`, "application/wasm"),
    ]);
    await ff.load({ coreURL, wasmURL });
    sharedFfmpeg = ff;
    return ff;
  })();
  try {
    return await sharedLoad;
  } finally {
    sharedLoad = null;
  }
}

/**
 * Encode a frame sequence to H264/MP4 via ffmpeg.wasm.
 * Frames are fed as concatenated raw RGBA (frame order preserved by index in
 * the input array — do NOT sort ahead of this call).
 */
export async function encodeH264(
  frames: ProcessedFrame[],
  kind: ExportKind,
  fps: number,
  quality: ExportQuality,
  onProgress?: FFmpegProgress,
  signal?: AbortSignal,
): Promise<Blob> {
  if (frames.length === 0) throw new Error("No frames to encode");

  // Even dimensions are required for yuv420p; pad by 1px if needed.
  const w = frames[0].width + (frames[0].width % 2);
  const h = frames[0].height + (frames[0].height % 2);
  const srcW = frames[0].width;
  const srcH = frames[0].height;

  onProgress?.({ ratio: 0, label: "Loading H264 encoder" });
  const ff = await getFfmpeg();
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  // Concatenate every frame's RGBA payload into a single raw buffer. This is
  // large (w*h*4*N) but ffmpeg.wasm reads it once with -f rawvideo, so we
  // avoid the cost of running PNG encoding for every frame.
  const perFrame = srcW * srcH * 4;
  const raw = new Uint8Array(perFrame * frames.length);
  for (let i = 0; i < frames.length; i++) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const src = kind === "depth" ? frames[i].depth : frames[i].normal;
    raw.set(src, i * perFrame);
    if (i % 8 === 0) {
      onProgress?.({
        ratio: (i / frames.length) * 0.2,
        label: "Packing frames",
        currentFrame: i + 1,
        totalFrames: frames.length,
      });
    }
  }

  await ff.writeFile("input.raw", raw);

  const q = QUALITY_MAP[quality];
  const args = [
    "-f", "rawvideo",
    "-pix_fmt", "rgba",
    "-s", `${srcW}x${srcH}`,
    "-r", String(fps),
    "-i", "input.raw",
    "-c:v", "libx264",
    "-preset", q.preset,
    "-crf", String(q.crf),
    "-pix_fmt", q.pixFmt,
    "-vf", `scale=${w}:${h}:flags=lanczos`,
    "-movflags", "+faststart",
    "-r", String(fps),
    "output.mp4",
  ];

  const progressHandler = ({ progress }: { progress: number }) => {
    // ffmpeg's progress ratio is 0..1 over the encode; occasionally overshoots.
    const p = Math.max(0, Math.min(1, progress));
    onProgress?.({
      ratio: 0.2 + p * 0.75,
      label: `Encoding H264 (${quality})`,
      currentFrame: Math.round(p * frames.length),
      totalFrames: frames.length,
    });
  };
  ff.on("progress", progressHandler);

  // Cancellation: terminating the ffmpeg instance rejects the running exec
  // and forces a reload on the next call.
  const onAbort = () => {
    try {
      ff.terminate();
    } catch {
      /* ignore */
    }
    sharedFfmpeg = null;
  };
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    await ff.exec(args);
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

    onProgress?.({ ratio: 0.97, label: "Muxing MP4" });
    const data = await ff.readFile("output.mp4");
    const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
    // Cleanup virtual FS so back-to-back exports don't accumulate.
    try { await ff.deleteFile("input.raw"); } catch { /* ignore */ }
    try { await ff.deleteFile("output.mp4"); } catch { /* ignore */ }
    onProgress?.({ ratio: 1, label: "Done" });
    return new Blob([bytes as BlobPart], { type: "video/mp4" });
  } finally {
    ff.off("progress", progressHandler);
    signal?.removeEventListener("abort", onAbort);
  }
}

export const QUALITY_LABELS: Record<ExportQuality, string> = {
  low: "Low (CRF 28)",
  medium: "Medium (CRF 23)",
  high: "High (CRF 18)",
  lossless: "Lossless (CRF 0)",
};