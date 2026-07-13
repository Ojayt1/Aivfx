// FrameExtractor — reusable async iterator over extracted RGBA frames.
// Wraps frames.ts so higher-level services (JobQueue jobs, pipeline) share a
// single seeking/decoding path.

import { extractFrames, loadVideo, type ExtractedFrame, type VideoInfo } from "../frames";

export type FrameExtractionParams = {
  fps: number;
  maxSide?: number;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
};

export class FrameExtractor {
  private videoEl: HTMLVideoElement | null = null;
  private info: VideoInfo | null = null;

  async open(file: File): Promise<VideoInfo> {
    this.dispose();
    const { video, info } = await loadVideo(file);
    this.videoEl = video;
    this.info = info;
    return info;
  }

  getInfo(): VideoInfo | null {
    return this.info;
  }

  totalFrames(fps: number): number {
    if (!this.info) return 0;
    return Math.max(1, Math.floor(this.info.duration * fps));
  }

  frames(params: FrameExtractionParams): AsyncGenerator<ExtractedFrame, void, void> {
    if (!this.videoEl || !this.info) throw new Error("FrameExtractor not opened");
    return extractFrames(this.videoEl, this.info, params);
  }

  dispose() {
    if (this.videoEl) {
      try {
        URL.revokeObjectURL(this.videoEl.src);
      } catch {
        /* ignore */
      }
      this.videoEl = null;
    }
    this.info = null;
  }
}

export type { ExtractedFrame, VideoInfo };
