// Extract frames from a video File by seeking a hidden <video> element and
// drawing into a canvas. Yields RGBA ImageData for each sampled timestamp.

export type ExtractedFrame = {
  index: number;
  timestamp: number;
  imageData: ImageData;
};

export type FrameExtractionOptions = {
  fps?: number; // target sampling framerate
  maxSide?: number; // downscale so longest side ≤ this (default 518, matches DAv2 input)
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
};

export type VideoInfo = {
  duration: number;
  width: number;
  height: number;
  url: string;
};

export function loadVideo(file: File): Promise<{ video: HTMLVideoElement; info: VideoInfo }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = "anonymous";
    video.src = url;

    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
    };
    video.onloadedmetadata = () => {
      cleanup();
      resolve({
        video,
        info: {
          duration: video.duration,
          width: video.videoWidth,
          height: video.videoHeight,
          url,
        },
      });
    };
    video.onerror = () => {
      cleanup();
      reject(new Error("Could not load video file"));
    };
  });
}

export async function* extractFrames(
  video: HTMLVideoElement,
  info: VideoInfo,
  opts: FrameExtractionOptions = {},
): AsyncGenerator<ExtractedFrame, void, void> {
  const fps = opts.fps ?? 8;
  const maxSide = opts.maxSide ?? 518;
  const signal = opts.signal;

  const scale = Math.min(1, maxSide / Math.max(info.width, info.height));
  const w = Math.max(2, Math.round(info.width * scale));
  const h = Math.max(2, Math.round(info.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

  const total = Math.max(1, Math.floor(info.duration * fps));
  const step = 1 / fps;

  const seekTo = (t: number) =>
    new Promise<void>((resolve, reject) => {
      const onSeeked = () => {
        video.removeEventListener("seeked", onSeeked);
        video.removeEventListener("error", onErr);
        resolve();
      };
      const onErr = () => {
        video.removeEventListener("seeked", onSeeked);
        video.removeEventListener("error", onErr);
        reject(new Error("Video seek failed"));
      };
      video.addEventListener("seeked", onSeeked);
      video.addEventListener("error", onErr);
      try {
        video.currentTime = Math.min(t, Math.max(0, info.duration - 0.001));
      } catch (e) {
        reject(e);
      }
    });

  for (let i = 0; i < total; i++) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const t = i * step;
    await seekTo(t);
    ctx.drawImage(video, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    opts.onProgress?.(i + 1, total);
    yield { index: i, timestamp: t, imageData };
  }
}