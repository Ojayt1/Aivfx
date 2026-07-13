// VideoEncoder — H264 (MP4) via ffmpeg.wasm + WebM fallback via MediaRecorder.

import { encodeFrames, type EncoderOptions } from "../encoder";
import {
  encodeH264,
  QUALITY_LABELS,
  type ExportKind,
  type ExportQuality,
  type FFmpegProgress,
} from "../ffmpegExport";
import type { ProcessedFrame } from "../pipeline";

export type H264EncodeParams = {
  frames: ProcessedFrame[];
  fps: number;
  kind: ExportKind;
  quality: ExportQuality;
  onProgress?: FFmpegProgress;
  signal?: AbortSignal;
};

export class VideoEncoder {
  encodeWebM(frames: Uint8ClampedArray[], opts: EncoderOptions): Promise<Blob> {
    return encodeFrames(frames, opts);
  }

  encodeMP4(params: H264EncodeParams): Promise<Blob> {
    return encodeH264(
      params.frames,
      params.kind,
      params.fps,
      params.quality,
      params.onProgress,
      params.signal,
    );
  }
}

export { QUALITY_LABELS };
export type { ExportKind, ExportQuality, FFmpegProgress };
