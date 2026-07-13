// VFX AI — modular service layer.
//
// Each module is independently reusable. Heavy work stays off the main
// thread (Depth Anything V2 runs in a Web Worker via DepthAnythingProcessor;
// ffmpeg runs in its own worker via VideoEncoder). Intermediate outputs and
// job state persist to IndexedDB through ProjectStorage, which powers frame
// caching (FrameCache) and resumable jobs (JobQueue).

export { VideoUploader } from "./VideoUploader";
export type { UploadResult, UploadOptions, VideoMeta } from "./VideoUploader";

export { FrameExtractor } from "./FrameExtractor";
export type { FrameExtractionParams, ExtractedFrame, VideoInfo } from "./FrameExtractor";

export { DepthAnythingProcessor } from "./DepthAnythingProcessor";
export type {
  DepthProcessorEvents,
  DepthOutput,
  DepthAdjust,
  ModelSize,
  DevicePref,
} from "./DepthAnythingProcessor";

export { NormalMapProcessor, DEFAULT_NORMAL_ADJUST } from "./NormalMapProcessor";
export type { NormalAdjust } from "./NormalMapProcessor";

export { VideoEncoder, QUALITY_LABELS } from "./VideoEncoder";
export type {
  H264EncodeParams,
  ExportKind,
  ExportQuality,
  FFmpegProgress,
} from "./VideoEncoder";

export { PreviewRenderer } from "./PreviewRenderer";
export type { PreviewFrame, PreviewLayer } from "./PreviewRenderer";

export { ExportManager } from "./ExportManager";
export type {
  ExportFormat,
  ExportFrame,
  BaseExportParams,
  Mp4ExportParams,
} from "./ExportManager";

export { ProjectStorage } from "./ProjectStorage";
export type {
  FrameKind,
  FrameRecord,
  ProjectRecord,
  JobRecord,
  JobStatus,
} from "./ProjectStorage";

export { FrameCache } from "./FrameCache";

export { JobQueue } from "./JobQueue";
export type { JobContext, JobDefinition, JobHandler, JobEvents } from "./JobQueue";
