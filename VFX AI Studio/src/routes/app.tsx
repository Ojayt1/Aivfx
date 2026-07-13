import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Cpu,
  Download,
  FileArchive,
  FileVideo,
  Film,
  ImageDown,
  Layers,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Square,
  Zap,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { VfxPipeline, type Stage, type ProcessedFrame, type PipelineOptions, type FrameMetrics } from "@/lib/vfx/pipeline";
import type { DepthProgress, ModelSize } from "@/lib/vfx/depthClient";
import { VideoUploader } from "@/components/vfx/VideoUploader";
import type { VideoMeta } from "@/lib/vfx/probe";
import { DEFAULT_ADJUST, depthToPngBlob, type DepthAdjust } from "@/lib/vfx/depthPost";
import { DEFAULT_NORMAL_ADJUST, type NormalAdjust } from "@/lib/vfx/normals";
import {
  downloadBlob,
  exportBundleZip,
  exportPngSequenceZip,
  exportVideo,
} from "@/lib/vfx/exportSequence";
import {
  encodeH264,
  QUALITY_LABELS,
  type ExportQuality,
} from "@/lib/vfx/ffmpegExport";

export const Route = createFileRoute("/app")({
  component: AppPage,
  head: () => ({
    meta: [
      { title: "VFX AI — Depth & Normal Pipeline" },
      {
        name: "description",
        content:
          "Generate depth and normal maps from any video, in the browser, with Depth Anything V2.",
      },
    ],
  }),
});

const STAGE_LABELS: Record<Stage, string> = {
  idle: "Idle",
  "reading-video": "Reading video",
  "loading-model": "Loading Depth Anything V2",
  "extracting-frames": "Extracting frames",
  depth: "Estimating depth",
  normals: "Computing normals",
  preview: "Ready to preview",
  encoding: "Encoding output",
  done: "Complete",
  cancelled: "Cancelled",
  error: "Error",
};

const STAGE_ORDER: Stage[] = [
  "reading-video",
  "loading-model",
  "extracting-frames",
  "depth",
  "normals",
  "preview",
  "encoding",
  "done",
];

type ViewMode = "source" | "depth" | "normal" | "split";
type ExportFormat = "png-zip" | "video" | "bundle-zip" | "h264";
type H264Target = "depth" | "normal" | "both";

function AppPage() {
  const [queue, setQueue] = useState<VideoMeta[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [maxSizeMB, setMaxSizeMB] = useState(500);
  const [stage, setStage] = useState<Stage>("idle");
  const [device, setDevice] = useState<"webgpu" | "wasm" | null>(null);
  const [modelProgress, setModelProgress] = useState<DepthProgress | null>(null);
  const [frameMetrics, setFrameMetrics] = useState<FrameMetrics>({
    phase: "idle",
    current: 0,
    done: 0,
    total: 0,
    remaining: 0,
    fps: 0,
    etaSeconds: 0,
  });
  const [frames, setFrames] = useState<ProcessedFrame[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [view, setView] = useState<ViewMode>("depth");
  const [playing, setPlaying] = useState(false);
  const [exportKind, setExportKind] = useState<"depth" | "normal">("depth");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("h264");
  const [exportBusy, setExportBusy] = useState(false);
  const [exportInfo, setExportInfo] = useState<string | null>(null);
  const [quality, setQuality] = useState<ExportQuality>("high");
  const [h264Target, setH264Target] = useState<H264Target>("both");
  const [h264Progress, setH264Progress] = useState<{
    ratio: number;
    label: string;
  } | null>(null);
  const ffmpegAbortRef = useRef<AbortController | null>(null);

  // Settings
  const [fps, setFps] = useState(6);
  const [maxSide, setMaxSide] = useState(384);
  const [model, setModel] = useState<ModelSize>("small");
  const [adjust, setAdjust] = useState<DepthAdjust>(DEFAULT_ADJUST);
  const [normalAdjust, setNormalAdjust] = useState<NormalAdjust>(DEFAULT_NORMAL_ADJUST);

  const pipelineRef = useRef<VfxPipeline | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const active = useMemo(
    () => queue.find((q) => q.id === activeId) ?? null,
    [queue, activeId],
  );

  // Build pipeline instance once with stable event handlers.
  if (!pipelineRef.current) {
    pipelineRef.current = new VfxPipeline({
      onStage: (s) => setStage(s),
      onDevice: (d) => setDevice(d),
      onModelProgress: (p) => setModelProgress(p),
      onFrameProgress: (m) => setFrameMetrics(m),
      onFrame: (f) => setFrames((prev) => [...prev, f]),
      onVideoInfo: () => {},
      onExport: () => {},
      onError: (m) => setErrorMsg(m),
    });
  }

  useEffect(() => () => pipelineRef.current?.reset(), []);

  const onAdd = useCallback((items: VideoMeta[]) => {
    setQueue((prev) => {
      const next = [...prev, ...items];
      return next;
    });
    setActiveId((prev) => prev ?? items[0]?.id ?? null);
  }, []);

  const onRemove = useCallback((id: string) => {
    setQueue((prev) => prev.filter((q) => q.id !== id));
    setActiveId((prev) => (prev === id ? null : prev));
  }, []);

  const onSelect = useCallback((id: string) => {
    setActiveId(id);
    setFrames([]);
    setErrorMsg(null);
    setPreviewIndex(0);
  }, []);

  const onClear = useCallback(() => {
    setQueue([]);
    setActiveId(null);
    setFrames([]);
    setPreviewIndex(0);
  }, []);

  const start = useCallback(() => {
    if (!active || !pipelineRef.current) return;
    setFrames([]);
    setErrorMsg(null);
    setPreviewIndex(0);
    setExportInfo(null);
    const opts: PipelineOptions = {
      fps,
      maxSide,
      output: exportKind,
      model,
      adjust,
      normalAdjust,
    };
    void pipelineRef.current.run(active.file, opts);
  }, [active, fps, maxSide, exportKind, model, adjust, normalAdjust]);

  const cancel = useCallback(() => pipelineRef.current?.cancel(), []);
  const restart = useCallback(() => {
    pipelineRef.current?.reset();
    setFrames([]);
    setErrorMsg(null);
    setPreviewIndex(0);
    setStage("idle");
  }, []);

  const runExport = useCallback(async () => {
    if (frames.length === 0) return;
    setExportBusy(true);
    setExportInfo(null);
    try {
      if (exportFormat === "png-zip") {
        const blob = await exportPngSequenceZip(frames);
        downloadBlob(blob, `vfx-depth-${frames.length}f.zip`);
        setExportInfo(`Downloaded ${frames.length} PNG frames`);
      } else if (exportFormat === "video") {
        const { blob, ext } = await exportVideo(frames, fps, exportKind);
        downloadBlob(blob, `vfx-${exportKind}.${ext}`);
        setExportInfo(`Downloaded ${ext.toUpperCase()} video`);
      } else if (exportFormat === "bundle-zip") {
        const blob = await exportBundleZip(frames, fps);
        downloadBlob(blob, `vfx-depth-bundle-${frames.length}f.zip`);
        setExportInfo("Downloaded PNG + video bundle");
      } else {
        // H264 via ffmpeg.wasm — matches the source video's FPS.
        const srcFps = active?.fps && active.fps > 0 ? Math.round(active.fps * 100) / 100 : fps;
        const ac = new AbortController();
        ffmpegAbortRef.current = ac;
        setH264Progress({ ratio: 0, label: "Preparing" });
        const targets: ("depth" | "normal")[] =
          h264Target === "both" ? ["depth", "normal"] : [h264Target];
        let i = 0;
        for (const kind of targets) {
          const label = `${kind} pass`;
          const blob = await encodeH264(
            frames,
            kind,
            srcFps,
            quality,
            (p) => setH264Progress({
              ratio: (i + p.ratio) / targets.length,
              label: `${label} — ${p.label}`,
            }),
            ac.signal,
          );
          if (ac.signal.aborted) throw new DOMException("Aborted", "AbortError");
          downloadBlob(blob, `vfx-${kind}-${quality}.mp4`);
          i++;
        }
        setH264Progress({ ratio: 1, label: "Done" });
        setExportInfo(
          `Exported ${targets.length === 2 ? "depth + normal" : targets[0]} @ ${srcFps} fps · ${quality}`,
        );
      }
    } catch (err) {
      const aborted = (err as Error)?.name === "AbortError";
      setExportInfo(
        aborted
          ? "Export cancelled"
          : `Export failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      ffmpegAbortRef.current = null;
      setExportBusy(false);
      // Leave the progress bar visible for a moment on success/failure.
      setTimeout(() => setH264Progress(null), 1500);
    }
  }, [frames, exportFormat, exportKind, fps, active, quality, h264Target]);

  const cancelExport = useCallback(() => {
    ffmpegAbortRef.current?.abort();
  }, []);

  const downloadCurrentFrame = useCallback(async () => {
    if (frames.length === 0) return;
    const f = frames[Math.min(previewIndex, frames.length - 1)];
    if (!f) return;
    const png = await depthToPngBlob(f.rawDepth, f.width, f.height);
    downloadBlob(png, `vfx-depth_${(previewIndex + 1).toString().padStart(5, "0")}.png`);
  }, [frames, previewIndex]);

  // Draw current preview frame to canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || frames.length === 0) return;
    const f = frames[Math.min(previewIndex, frames.length - 1)];
    if (!f) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (view === "split") {
      // Side-by-side: source | depth | normal
      canvas.width = f.width * 3;
      canvas.height = f.height;
      const put = (buf: Uint8ClampedArray, xOffset: number) => {
        const off = document.createElement("canvas");
        off.width = f.width;
        off.height = f.height;
        const octx = off.getContext("2d")!;
        octx.putImageData(new ImageData(new Uint8ClampedArray(buf), f.width, f.height), 0, 0);
        ctx.drawImage(off, xOffset, 0);
      };
      put(f.source, 0);
      put(f.depth, f.width);
      put(f.normal, f.width * 2);
      // Divider lines
      ctx.fillStyle = "rgba(255,255,255,0.15)";
      ctx.fillRect(f.width - 1, 0, 2, f.height);
      ctx.fillRect(f.width * 2 - 1, 0, 2, f.height);
    } else {
      canvas.width = f.width;
      canvas.height = f.height;
      const buf = view === "source" ? f.source : view === "depth" ? f.depth : f.normal;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(buf), f.width, f.height), 0, 0);
    }
  }, [frames, previewIndex, view, previewNonce]);

  // Playback loop.
  useEffect(() => {
    if (!playing || frames.length === 0) return;
    const id = window.setInterval(() => {
      setPreviewIndex((i) => (i + 1) % frames.length);
    }, 1000 / Math.max(1, fps));
    return () => window.clearInterval(id);
  }, [playing, frames.length, fps]);

  const running = pipelineRef.current?.isRunning() ?? false;

  // Depth post-processing changes affect every stored frame (contrast, clip, …).
  useEffect(() => {
    if (frames.length === 0 || running) return;
    pipelineRef.current?.reapplyNormals(adjust, normalAdjust);
    setPreviewNonce((n) => n + 1);
    // Only depth `adjust` is in the dep list — normal tweaks are handled below
    // as a cheap single-frame recompute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adjust, frames.length, running]);

  // Normal-map sliders: live preview only. Recompute the CURRENT frame so
  // dragging a slider stays interactive even on long sequences. The rest of
  // the stored frames are re-derived on export or when depth adjust changes.
  useEffect(() => {
    if (frames.length === 0 || running) return;
    const i = Math.min(previewIndex, frames.length - 1);
    pipelineRef.current?.reapplyNormalsForFrame(i, adjust, normalAdjust);
    setPreviewNonce((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalAdjust, previewIndex, frames.length, running]);

  const busy =
    stage === "loading-model" ||
    stage === "reading-video" ||
    stage === "extracting-frames" ||
    stage === "depth" ||
    stage === "normals" ||
    stage === "encoding";

  const percent = useMemo(() => {
    if (stage === "loading-model" && modelProgress) {
      const mp = modelProgress as { progress?: number };
      if (typeof mp.progress === "number") return mp.progress;
    }
    if (frameMetrics.total > 0) {
      return (frameMetrics.done / frameMetrics.total) * 100;
    }
    return 0;
  }, [stage, modelProgress, frameMetrics]);

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-background text-foreground">
      <BackgroundAmbient />
      <TopBar />
      <main className="relative z-10 mx-auto max-w-7xl px-4 pb-24 pt-28">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[11px] uppercase tracking-widest text-muted-foreground">
              Studio
            </div>
            <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">
              Depth & normal pipeline
            </h1>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">
              Upload a video. Depth Anything V2 runs on your device — frames never leave the browser.
            </p>
          </div>
          <DeviceBadge device={device} />
        </header>

        <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
          <aside className="space-y-4">
            <VideoUploader
              items={queue}
              activeId={activeId}
              disabled={running}
              maxSizeMB={maxSizeMB}
              onMaxSizeMB={setMaxSizeMB}
              sampleFps={fps}
              device={device}
              onAdd={onAdd}
              onRemove={onRemove}
              onSelect={onSelect}
              onClear={onClear}
            />
            <SettingsCard
              fps={fps}
              maxSide={maxSide}
              disabled={running}
              onFps={setFps}
              onMaxSide={setMaxSide}
              model={model}
              onModel={setModel}
            />
            <AdjustCard
              adjust={adjust}
              onChange={setAdjust}
              disabled={running}
            />
            <NormalAdjustCard
              adjust={normalAdjust}
              onChange={setNormalAdjust}
              disabled={running}
            />
            <ActionsCard
              canStart={!!active && !running}
              canCancel={running}
              canRestart={!running && (frames.length > 0 || stage === "cancelled" || stage === "error")}
              onStart={start}
              onCancel={cancel}
              onRestart={restart}
            />
            <ExportCard
              framesReady={frames.length}
              exportKind={exportKind}
              setExportKind={setExportKind}
              format={exportFormat}
              setFormat={setExportFormat}
              busy={exportBusy}
              info={exportInfo}
              onExport={runExport}
              onDownloadFrame={downloadCurrentFrame}
              disabled={frames.length === 0 || running}
              quality={quality}
              setQuality={setQuality}
              h264Target={h264Target}
              setH264Target={setH264Target}
              h264Progress={h264Progress}
              onCancelExport={cancelExport}
              sourceFps={active?.fps}
            />
          </aside>

          <section className="space-y-4">
            <PipelineStatus
              stage={stage}
              percent={percent}
              metrics={frameMetrics}
              modelProgress={modelProgress}
              error={errorMsg}
            />
            <PreviewCard
              canvasRef={canvasRef}
              frames={frames}
              previewIndex={previewIndex}
              setPreviewIndex={setPreviewIndex}
              view={view}
              setView={setView}
              playing={playing}
              setPlaying={setPlaying}
              busy={busy}
            />
          </section>
        </div>
      </main>
    </div>
  );
}

/* ------------------------------- UI atoms ------------------------------- */

function BackgroundAmbient() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div
        className="absolute -top-1/3 left-1/2 h-[900px] w-[1200px] -translate-x-1/2 rounded-full opacity-60 blur-3xl"
        style={{ background: "var(--gradient-radial)" }}
      />
      <div className="noise absolute inset-0 opacity-[0.25] mix-blend-overlay" />
    </div>
  );
}

function TopBar() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-4">
      <nav className="glass-strong grid w-full max-w-7xl grid-cols-[auto_1fr_auto] items-center gap-4 rounded-2xl px-4 py-3">
        <Link to="/" className="flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center overflow-hidden rounded-lg bg-gradient-brand">
            <Layers className="h-4 w-4 text-white" strokeWidth={2.5} />
          </div>
          <span className="font-display text-lg font-semibold tracking-tight">VFX AI</span>
        </Link>
        <div className="hidden justify-center text-xs text-muted-foreground md:flex">
          Depth Anything V2 · on-device inference
        </div>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Landing
        </Link>
      </nav>
    </header>
  );
}

function DeviceBadge({ device }: { device: "webgpu" | "wasm" | null }) {
  if (!device) {
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-muted-foreground">
        <Cpu className="h-3.5 w-3.5" /> No model loaded
      </span>
    );
  }
  const isGpu = device === "webgpu";
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs ${
        isGpu
          ? "border border-white/10 bg-gradient-brand text-white"
          : "border border-white/10 bg-white/[0.04] text-muted-foreground"
      }`}
    >
      <Zap className="h-3.5 w-3.5" />
      {isGpu ? "WebGPU accelerated" : "WASM fallback"}
    </span>
  );
}

function SettingsCard({
  fps,
  maxSide,
  disabled,
  onFps,
  onMaxSide,
  model,
  onModel,
}: {
  fps: number;
  maxSide: number;
  disabled: boolean;
  onFps: (n: number) => void;
  onMaxSide: (n: number) => void;
  model: ModelSize;
  onModel: (m: ModelSize) => void;
}) {
  return (
    <div className="glass rounded-2xl p-5">
      <h2 className="mb-4 font-display text-sm font-medium">Settings</h2>
      <div className="space-y-4">
        <div>
          <div className="mb-1.5 text-xs text-muted-foreground">Depth Anything V2 model</div>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-0.5">
            {(["small", "base", "large"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onModel(m)}
                disabled={disabled}
                aria-pressed={model === m}
                className={`rounded-lg px-2 py-1.5 text-xs capitalize transition-colors ${
                  model === m
                    ? "bg-white/10 text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        <RangeRow
          label="Sample rate"
          hint={`${fps} fps`}
          min={1}
          max={24}
          step={1}
          value={fps}
          disabled={disabled}
          onChange={onFps}
        />
        <RangeRow
          label="Max side"
          hint={`${maxSide}px`}
          min={256}
          max={768}
          step={64}
          value={maxSide}
          disabled={disabled}
          onChange={onMaxSide}
        />
      </div>
    </div>
  );
}

function NormalAdjustCard({
  adjust,
  onChange,
  disabled,
}: {
  adjust: NormalAdjust;
  onChange: (a: NormalAdjust) => void;
  disabled: boolean;
}) {
  const set = <K extends keyof NormalAdjust>(k: K, v: NormalAdjust[K]) =>
    onChange({ ...adjust, [k]: v });
  return (
    <div className="glass rounded-2xl p-5">
      <h2 className="mb-4 font-display text-sm font-medium">Normal map</h2>
      <div className="space-y-4">
        <RangeRow
          label="Strength"
          hint={adjust.strength.toFixed(1)}
          min={0.5}
          max={5}
          step={0.1}
          value={adjust.strength}
          disabled={disabled}
          onChange={(v) => set("strength", v)}
        />
        <RangeRow
          label="Intensity"
          hint={adjust.intensity.toFixed(2)}
          min={0.25}
          max={3}
          step={0.05}
          value={adjust.intensity}
          disabled={disabled}
          onChange={(v) => set("intensity", v)}
        />
        <RangeRow
          label="Blur radius"
          hint={`${adjust.smoothing}px`}
          min={0}
          max={5}
          step={1}
          value={adjust.smoothing}
          disabled={disabled}
          onChange={(v) => set("smoothing", v)}
        />
        <RangeRow
          label="Sharpen"
          hint={adjust.sharpen.toFixed(2)}
          min={0}
          max={2}
          step={0.05}
          value={adjust.sharpen}
          disabled={disabled}
          onChange={(v) => set("sharpen", v)}
        />
        <RangeRow
          label="Edge smoothing"
          hint={adjust.edgePreserve.toFixed(2)}
          min={0}
          max={1}
          step={0.05}
          value={adjust.edgePreserve}
          disabled={disabled}
          onChange={(v) => set("edgePreserve", v)}
        />
        <div className="grid grid-cols-3 gap-2">
          <ToggleChip
            label="Invert X"
            active={adjust.invertX}
            onClick={() => set("invertX", !adjust.invertX)}
          />
          <ToggleChip
            label="Invert Y"
            active={adjust.invertY}
            onClick={() => set("invertY", !adjust.invertY)}
          />
          <ToggleChip
            label="Norm. Z"
            active={adjust.normalizeZ}
            onClick={() => set("normalizeZ", !adjust.normalizeZ)}
          />
        </div>
      </div>
    </div>
  );
}

function AdjustCard({
  adjust,
  onChange,
  disabled,
}: {
  adjust: DepthAdjust;
  onChange: (a: DepthAdjust) => void;
  disabled: boolean;
}) {
  const set = <K extends keyof DepthAdjust>(k: K, v: DepthAdjust[K]) =>
    onChange({ ...adjust, [k]: v });
  return (
    <div className="glass rounded-2xl p-5">
      <h2 className="mb-4 font-display text-sm font-medium">Depth adjustments</h2>
      <div className="space-y-4">
        <RangeRow
          label="Contrast"
          hint={adjust.contrast.toFixed(2)}
          min={-1}
          max={1}
          step={0.05}
          value={adjust.contrast}
          disabled={disabled}
          onChange={(v) => set("contrast", v)}
        />
        <RangeRow
          label="Smoothing"
          hint={`${adjust.smoothing}px`}
          min={0}
          max={5}
          step={1}
          value={adjust.smoothing}
          disabled={disabled}
          onChange={(v) => set("smoothing", v)}
        />
        <RangeRow
          label="Near clip"
          hint={adjust.near.toFixed(2)}
          min={0}
          max={0.95}
          step={0.01}
          value={adjust.near}
          disabled={disabled}
          onChange={(v) => set("near", v)}
        />
        <RangeRow
          label="Far clip"
          hint={adjust.far.toFixed(2)}
          min={0.05}
          max={1}
          step={0.01}
          value={adjust.far}
          disabled={disabled}
          onChange={(v) => set("far", v)}
        />
        <div className="grid grid-cols-2 gap-2">
          <ToggleChip
            label="Normalize"
            active={adjust.normalize}
            onClick={() => set("normalize", !adjust.normalize)}
          />
          <ToggleChip
            label="Invert"
            active={adjust.invert}
            onClick={() => set("invert", !adjust.invert)}
          />
        </div>
      </div>
    </div>
  );
}

function ToggleChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`h-9 rounded-xl border text-xs font-medium transition-colors ${
        active
          ? "border-white/20 bg-white/[0.08] text-foreground"
          : "border-white/10 bg-white/[0.02] text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </button>
  );
}

function RangeRow({
  label,
  hint,
  min,
  max,
  step,
  value,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  value: number;
  disabled: boolean;
  onChange: (n: number) => void;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="text-foreground">{hint}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-electric"
      />
    </div>
  );
}

function ActionsCard({
  canStart,
  canCancel,
  canRestart,
  onStart,
  onCancel,
  onRestart,
}: {
  canStart: boolean;
  canCancel: boolean;
  canRestart: boolean;
  onStart: () => void;
  onCancel: () => void;
  onRestart: () => void;
}) {
  return (
    <div className="glass rounded-2xl p-5">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onStart}
          disabled={!canStart}
          className="group relative col-span-2 inline-flex h-11 items-center justify-center gap-2 overflow-hidden rounded-xl font-medium text-white transition-all duration-300 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0"
          style={{
            background: "var(--gradient-brand)",
            boxShadow: "0 10px 30px -10px rgba(79,124,255,0.6)",
          }}
        >
          <Play className="h-4 w-4" /> Start processing
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={!canCancel}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] text-sm text-foreground transition-colors hover:border-white/20 hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Square className="h-3.5 w-3.5" /> Cancel
        </button>
        <button
          type="button"
          onClick={onRestart}
          disabled={!canRestart}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] text-sm text-foreground transition-colors hover:border-white/20 hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Restart
        </button>
      </div>
    </div>
  );
}

function ExportCard({
  framesReady,
  exportKind,
  setExportKind,
  format,
  setFormat,
  busy,
  info,
  onExport,
  onDownloadFrame,
  disabled,
  quality,
  setQuality,
  h264Target,
  setH264Target,
  h264Progress,
  onCancelExport,
  sourceFps,
}: {
  framesReady: number;
  exportKind: "depth" | "normal";
  setExportKind: (k: "depth" | "normal") => void;
  format: ExportFormat;
  setFormat: (f: ExportFormat) => void;
  busy: boolean;
  info: string | null;
  onExport: () => void;
  onDownloadFrame: () => void;
  disabled: boolean;
  quality: ExportQuality;
  setQuality: (q: ExportQuality) => void;
  h264Target: H264Target;
  setH264Target: (t: H264Target) => void;
  h264Progress: { ratio: number; label: string } | null;
  onCancelExport: () => void;
  sourceFps: number | undefined;
}) {
  const isH264 = format === "h264";
  return (
    <div className="glass rounded-2xl p-5">
      <h2 className="mb-3 font-display text-sm font-medium">Export</h2>
      {!isH264 && <div className="mb-3 grid grid-cols-2 gap-2">
        {(["depth", "normal"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setExportKind(k)}
            aria-pressed={exportKind === k}
            className={`h-9 rounded-xl border text-xs font-medium capitalize transition-colors ${
              exportKind === k
                ? "border-white/20 bg-white/[0.08] text-foreground"
                : "border-white/10 bg-white/[0.02] text-muted-foreground hover:text-foreground"
            }`}
          >
            {k} pass
          </button>
        ))}
      </div>}
      <div className="mb-3 grid grid-cols-4 gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-0.5">
        {(
          [
            { id: "h264" as const, label: "H264", Icon: Film },
            { id: "video" as const, label: "Video", Icon: Film },
            { id: "png-zip" as const, label: "PNG zip", Icon: ImageDown },
            { id: "bundle-zip" as const, label: "Bundle", Icon: FileArchive },
          ]
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setFormat(id)}
            aria-pressed={format === id}
            className={`inline-flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] transition-colors ${
              format === id
                ? "bg-white/10 text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className="h-3 w-3" /> {label}
          </button>
        ))}
      </div>
      {isH264 && (
        <div className="mb-3 space-y-2 rounded-xl border border-white/10 bg-white/[0.02] p-3">
          <div>
            <div className="mb-1.5 text-[10px] uppercase tracking-widest text-muted-foreground">
              Target pass
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-0.5">
              {(["depth", "normal", "both"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setH264Target(t)}
                  aria-pressed={h264Target === t}
                  className={`rounded-md px-2 py-1 text-[11px] capitalize transition-colors ${
                    h264Target === t
                      ? "bg-white/10 text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-[10px] uppercase tracking-widest text-muted-foreground">
              Quality
            </div>
            <div className="grid grid-cols-4 gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-0.5">
              {(["low", "medium", "high", "lossless"] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuality(q)}
                  aria-pressed={quality === q}
                  title={QUALITY_LABELS[q]}
                  className={`rounded-md px-1.5 py-1 text-[11px] capitalize transition-colors ${
                    quality === q
                      ? "bg-white/10 text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
          <div className="text-[10px] text-muted-foreground">
            H264 · MP4 · matches source FPS
            {sourceFps ? ` (${Math.round(sourceFps * 100) / 100})` : ""}
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={onExport}
        disabled={disabled}
        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gradient-brand text-sm font-medium text-white transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
        {busy
          ? h264Progress?.label ?? "Preparing…"
          : `Export ${framesReady} frames`}
      </button>
      {busy && isH264 && (
        <div className="mt-2 space-y-1.5">
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full bg-gradient-brand transition-[width] duration-200"
              style={{ width: `${Math.round((h264Progress?.ratio ?? 0) * 100)}%` }}
            />
          </div>
          <button
            type="button"
            onClick={onCancelExport}
            className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] text-[11px] text-muted-foreground transition-colors hover:text-foreground"
          >
            <Square className="h-3 w-3" /> Cancel export
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={onDownloadFrame}
        disabled={disabled}
        className="mt-2 inline-flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] text-xs text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
      >
        <ImageDown className="h-3.5 w-3.5" /> Download current frame (PNG)
      </button>
      {info && (
        <div className="mt-2 text-[11px] text-muted-foreground">{info}</div>
      )}
    </div>
  );
}

function PipelineStatus({
  stage,
  percent,
  metrics,
  modelProgress,
  error,
}: {
  stage: Stage;
  percent: number;
  metrics: FrameMetrics;
  modelProgress: DepthProgress | null;
  error: string | null;
}) {
  const active = STAGE_ORDER.indexOf(stage);
  return (
    <div className="glass rounded-2xl p-5">
      <div className="mb-4 flex items-center justify-between">
        <div className="text-xs uppercase tracking-widest text-muted-foreground">Pipeline</div>
        <div className="text-xs text-foreground">{STAGE_LABELS[stage]}</div>
      </div>
      <div className="mb-4 grid grid-cols-4 gap-2 sm:grid-cols-8">
        {STAGE_ORDER.map((s, i) => {
          const state = i < active ? "done" : i === active ? "active" : "pending";
          return (
            <div key={s} className="flex flex-col items-start gap-1.5">
              <div
                className={`h-1 w-full rounded-full ${
                  state === "done"
                    ? "bg-gradient-brand"
                    : state === "active"
                      ? "bg-gradient-brand animate-pulse"
                      : "bg-white/10"
                }`}
              />
              <div className="truncate text-[10px] text-muted-foreground">{STAGE_LABELS[s]}</div>
            </div>
          );
        })}
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full bg-gradient-brand transition-[width] duration-300"
          style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
        />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
        <Metric label="Current" value={metrics.total ? `${metrics.current}` : "—"} />
        <Metric label="Done" value={`${metrics.done}`} />
        <Metric label="Remaining" value={`${metrics.remaining}`} />
        <Metric label="Throughput" value={metrics.fps ? `${metrics.fps.toFixed(1)} fps` : "—"} />
        <Metric label="ETA" value={metrics.etaSeconds ? formatEta(metrics.etaSeconds) : "—"} />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div>
          {stage === "loading-model" && modelProgress
            ? `Model: ${(modelProgress as { file?: string }).file ?? "downloading"}`
            : metrics.total > 0
              ? `Frame ${metrics.current} / ${metrics.total}`
              : "Waiting for input"}
        </div>
        {stage === "cancelled" && <span className="text-amber-400">Cancelled</span>}
        {stage === "done" && <span className="text-emerald-400">Done</span>}
        {stage === "error" && <span className="text-rose-400">{error ?? "Error"}</span>}
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
      <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className="mt-0.5 font-display text-sm text-foreground tabular-nums">{value}</div>
    </div>
  );
}

function formatEta(s: number): string {
  if (s < 1) return "<1s";
  if (s < 60) return `${Math.round(s)}s`;
  const m = Math.floor(s / 60);
  const rs = Math.round(s % 60);
  return `${m}m ${rs}s`;
}

function PreviewCard({
  canvasRef,
  frames,
  previewIndex,
  setPreviewIndex,
  view,
  setView,
  playing,
  setPlaying,
  busy,
}: {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  frames: ProcessedFrame[];
  previewIndex: number;
  setPreviewIndex: (n: number) => void;
  view: ViewMode;
  setView: (v: ViewMode) => void;
  playing: boolean;
  setPlaying: (b: boolean) => void;
  busy: boolean;
}) {
  const hasFrames = frames.length > 0;
  return (
    <div className="glass-strong overflow-hidden rounded-3xl p-2">
      <div className="relative aspect-video overflow-hidden rounded-2xl bg-black/60">
        {!hasFrames && (
          <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
            {busy ? (
              <div className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Warming up the pipeline…
              </div>
            ) : (
              <div className="text-center">
                <div className="mb-1 text-foreground">Preview appears here</div>
                <div className="text-xs">Upload a video and press Start</div>
              </div>
            )}
          </div>
        )}
        <canvas
          ref={canvasRef}
          className={`h-full w-full object-contain ${hasFrames ? "opacity-100" : "opacity-0"}`}
          aria-label="Processed frame preview"
        />
        {hasFrames && (
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-3">
            <span className="rounded-full bg-black/50 px-2.5 py-1 text-[10px] font-medium uppercase tracking-widest text-white backdrop-blur">
              {view}
            </span>
            <span className="rounded-full bg-black/50 px-2.5 py-1 text-[10px] text-white/90 backdrop-blur">
              {previewIndex + 1} / {frames.length}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 px-2 py-3">
        <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.03] p-0.5">
          {(["source", "depth", "normal", "split"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`rounded-lg px-3 py-1.5 text-xs capitalize transition-colors ${
                view === v ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {v}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setPlaying(!playing)}
          disabled={!hasFrames}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 text-xs text-foreground transition-colors hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {playing ? "Pause" : "Play"}
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(0, frames.length - 1)}
          value={previewIndex}
          disabled={!hasFrames}
          onChange={(e) => setPreviewIndex(Number(e.target.value))}
          aria-label="Scrub frames"
          className="ml-auto h-1.5 w-full max-w-md cursor-pointer appearance-none rounded-full bg-white/10 accent-electric sm:w-64"
        />
      </div>
    </div>
  );
}