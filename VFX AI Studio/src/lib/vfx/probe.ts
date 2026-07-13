/**
 * Robust client-side video probe.
 *
 * Extracts: resolution, duration, size, container/codec (best effort), fps
 * (measured via requestVideoFrameCallback when available, otherwise estimated),
 * and a JPEG thumbnail data URL captured at ~10% into the clip.
 */

export const SUPPORTED_MIME = [
  "video/mp4",
  "video/quicktime", // .mov
  "video/x-msvideo", // .avi
  "video/avi",
  "video/webm",
] as const;

export const SUPPORTED_EXT = ["mp4", "mov", "avi", "webm"] as const;

export type ProbeStatus = "ok" | "unsupported" | "too-large" | "error";

export interface VideoMeta {
  id: string;
  file: File;
  status: ProbeStatus;
  reason?: string;
  // Metadata
  width: number;
  height: number;
  duration: number; // seconds
  fps: number; // best-effort
  codec: string; // container/codec label
  container: string;
  size: number; // bytes
  thumbnail: string | null; // data URL
}

export function isSupportedVideo(file: File): boolean {
  const mime = file.type.toLowerCase();
  if (SUPPORTED_MIME.includes(mime as (typeof SUPPORTED_MIME)[number])) return true;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return (SUPPORTED_EXT as readonly string[]).includes(ext);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function formatDuration(s: number): string {
  if (!isFinite(s) || s <= 0) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

function containerFromFile(file: File): string {
  const mime = file.type.toLowerCase();
  if (mime.includes("mp4")) return "MP4";
  if (mime.includes("quicktime")) return "MOV";
  if (mime.includes("webm")) return "WebM";
  if (mime.includes("avi") || mime.includes("msvideo")) return "AVI";
  const ext = file.name.split(".").pop()?.toUpperCase() ?? "";
  return ext || "Video";
}

function codecFromMime(mime: string, container: string): string {
  // Parse RFC 6381 hints (e.g. video/mp4; codecs="avc1.64001f,mp4a.40.2")
  const m = /codecs="?([^";]+)/i.exec(mime);
  if (m) {
    const first = m[1].split(",")[0].trim();
    if (first.startsWith("avc")) return "H.264 (AVC)";
    if (first.startsWith("hev") || first.startsWith("hvc")) return "H.265 (HEVC)";
    if (first.startsWith("vp09")) return "VP9";
    if (first.startsWith("vp8")) return "VP8";
    if (first.startsWith("av01")) return "AV1";
    return first;
  }
  // Fallback per container
  if (container === "MP4") return "H.264 (assumed)";
  if (container === "MOV") return "H.264 (assumed)";
  if (container === "WebM") return "VP8/VP9";
  if (container === "AVI") return "Unknown";
  return "Unknown";
}

async function measureFps(video: HTMLVideoElement): Promise<number> {
  // Prefer requestVideoFrameCallback for accurate FPS measurement.
  const anyVid = video as HTMLVideoElement & {
    requestVideoFrameCallback?: (
      cb: (now: number, metadata: { mediaTime: number; presentedFrames: number }) => void,
    ) => number;
  };

  if (typeof anyVid.requestVideoFrameCallback === "function") {
    return await new Promise<number>((resolve) => {
      const samples: number[] = [];
      let first: { time: number; frames: number } | null = null;
      let last: { time: number; frames: number } | null = null;
      const start = performance.now();
      const tick = (
        _now: number,
        meta: { mediaTime: number; presentedFrames: number },
      ) => {
        samples.push(meta.mediaTime);
        if (!first) first = { time: meta.mediaTime, frames: meta.presentedFrames };
        last = { time: meta.mediaTime, frames: meta.presentedFrames };
        const elapsed = performance.now() - start;
        if (samples.length >= 8 || elapsed > 700) {
          if (first && last && last.frames > first.frames && last.time > first.time) {
            const fps = (last.frames - first.frames) / (last.time - first.time);
            resolve(Math.max(1, Math.min(120, Math.round(fps * 100) / 100)));
          } else {
            resolve(30);
          }
          return;
        }
        anyVid.requestVideoFrameCallback!(tick);
      };
      try {
        video.play().catch(() => {});
        anyVid.requestVideoFrameCallback!(tick);
      } catch {
        resolve(30);
      }
      window.setTimeout(() => resolve(30), 1200);
    });
  }
  return 30;
}

async function captureThumbnail(video: HTMLVideoElement): Promise<string | null> {
  try {
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return null;
    const maxSide = 320;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, cw, ch);
    return canvas.toDataURL("image/jpeg", 0.75);
  } catch {
    return null;
  }
}

export interface ProbeOptions {
  maxSizeBytes?: number;
}

export async function probeVideo(file: File, opts: ProbeOptions = {}): Promise<VideoMeta> {
  const id = `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`;
  const container = containerFromFile(file);
  const base: VideoMeta = {
    id,
    file,
    status: "ok",
    width: 0,
    height: 0,
    duration: 0,
    fps: 0,
    codec: "Unknown",
    container,
    size: file.size,
    thumbnail: null,
  };

  if (!isSupportedVideo(file)) {
    return { ...base, status: "unsupported", reason: `Unsupported format (${file.type || file.name.split(".").pop()})` };
  }
  if (opts.maxSizeBytes && file.size > opts.maxSizeBytes) {
    return {
      ...base,
      status: "too-large",
      reason: `Exceeds max size (${formatBytes(opts.maxSizeBytes)})`,
    };
  }

  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = "anonymous";
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      const to = window.setTimeout(() => reject(new Error("Timed out reading video")), 15000);
      video.onloadedmetadata = () => {
        window.clearTimeout(to);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(to);
        reject(new Error("Browser could not decode this file"));
      };
    });

    // Seek to ~10% for a representative thumbnail
    const seekTo = Math.min(Math.max(0.1, video.duration * 0.1), Math.max(0, video.duration - 0.1));
    await new Promise<void>((resolve) => {
      const done = () => {
        video.onseeked = null;
        resolve();
      };
      video.onseeked = done;
      try {
        video.currentTime = seekTo;
      } catch {
        resolve();
      }
      window.setTimeout(done, 2500);
    });

    const thumbnail = await captureThumbnail(video);
    const fps = await measureFps(video);
    try {
      video.pause();
    } catch {
      /* noop */
    }

    return {
      ...base,
      width: video.videoWidth,
      height: video.videoHeight,
      duration: video.duration,
      fps,
      codec: codecFromMime(file.type, container),
      thumbnail,
    };
  } catch (err) {
    return {
      ...base,
      status: "error",
      reason: err instanceof Error ? err.message : "Failed to read video",
    };
  } finally {
    URL.revokeObjectURL(url);
    video.removeAttribute("src");
    video.load();
  }
}

/**
 * Rough per-frame inference latency for Depth Anything V2 small.
 * These are gentle estimates — good enough for a range shown to the user.
 */
const PER_FRAME_MS = {
  webgpu: 180,
  wasm: 700,
  unknown: 400,
};

export function estimateProcessing(
  meta: VideoMeta,
  sampleFps: number,
  device: "webgpu" | "wasm" | null,
): { frames: number; seconds: number; label: string } {
  const frames = Math.max(1, Math.round(meta.duration * sampleFps));
  const per = device ? PER_FRAME_MS[device] : PER_FRAME_MS.unknown;
  const seconds = Math.round((frames * per) / 1000);
  const label =
    seconds < 60
      ? `~${seconds}s`
      : seconds < 3600
        ? `~${Math.round(seconds / 60)} min`
        : `~${(seconds / 3600).toFixed(1)} h`;
  return { frames, seconds, label };
}