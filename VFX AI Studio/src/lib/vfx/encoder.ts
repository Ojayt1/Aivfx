// Encode a sequence of RGBA frames into a WebM Blob using MediaRecorder + canvas.captureStream.

export type EncoderOptions = {
  width: number;
  height: number;
  fps: number;
  signal?: AbortSignal;
  /** Preferred MediaRecorder mime (e.g. video/mp4). Falls back to WebM if unsupported. */
  preferredMime?: string;
};

function pickMime(preferred?: string): string {
  const candidates = [
    ...(preferred ? [preferred] : []),
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  for (const m of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) return m;
  }
  return "video/webm";
}

export async function encodeFrames(
  frames: Uint8ClampedArray[],
  opts: EncoderOptions,
): Promise<Blob> {
  const { width, height, fps, signal, preferredMime } = opts;
  if (frames.length === 0) throw new Error("No frames to encode");

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  // Draw first frame so the stream has content immediately.
  ctx.putImageData(new ImageData(new Uint8ClampedArray(frames[0]), width, height), 0, 0);

  const stream = canvas.captureStream(0);
  const track = stream.getVideoTracks()[0] as MediaStreamTrack & {
    requestFrame?: () => void;
  };
  const mime = pickMime(preferredMime);
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  recorder.start();

  const frameDelay = 1000 / fps;
  for (let i = 0; i < frames.length; i++) {
    if (signal?.aborted) {
      try { recorder.stop(); } catch { /* ignore */ }
      throw new DOMException("Aborted", "AbortError");
    }
    ctx.putImageData(new ImageData(new Uint8ClampedArray(frames[i]), width, height), 0, 0);
    track.requestFrame?.();
    await new Promise((r) => setTimeout(r, frameDelay));
  }

  // Give MediaRecorder a moment to flush the last frame.
  await new Promise((r) => setTimeout(r, frameDelay));
  recorder.stop();
  await stopped;
  track.stop();

  return new Blob(chunks, { type: mime });
}