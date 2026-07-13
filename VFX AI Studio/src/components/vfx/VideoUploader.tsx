import { useCallback, useRef, useState } from "react";
import { AlertTriangle, Check, Clock, Film, Loader2, Trash2, Upload, X } from "lucide-react";
import {
  estimateProcessing,
  formatBytes,
  formatDuration,
  isSupportedVideo,
  probeVideo,
  SUPPORTED_EXT,
  type VideoMeta,
} from "@/lib/vfx/probe";

export interface VideoUploaderProps {
  items: VideoMeta[];
  activeId: string | null;
  disabled?: boolean;
  maxSizeMB: number;
  onMaxSizeMB: (n: number) => void;
  sampleFps: number;
  device: "webgpu" | "wasm" | null;
  onAdd: (items: VideoMeta[]) => void;
  onRemove: (id: string) => void;
  onSelect: (id: string) => void;
  onClear: () => void;
}

const ACCEPT = SUPPORTED_EXT.map((e) => `.${e}`).join(",") + ",video/mp4,video/quicktime,video/webm,video/x-msvideo,video/avi";

export function VideoUploader(props: VideoUploaderProps) {
  const {
    items,
    activeId,
    disabled,
    maxSizeMB,
    onMaxSizeMB,
    sampleFps,
    device,
    onAdd,
    onRemove,
    onSelect,
    onClear,
  } = props;

  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [probingCount, setProbingCount] = useState(0);
  const [rejects, setRejects] = useState<{ name: string; reason: string }[]>([]);

  const ingest = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;
      setProbingCount((n) => n + list.length);
      const maxBytes = maxSizeMB * 1024 * 1024;
      const results = await Promise.all(
        list.map((f) => probeVideo(f, { maxSizeBytes: maxBytes })),
      );
      const ok = results.filter((r) => r.status === "ok");
      const bad = results.filter((r) => r.status !== "ok");
      if (ok.length) onAdd(ok);
      if (bad.length) {
        setRejects((prev) => [
          ...bad.map((b) => ({ name: b.file.name, reason: b.reason ?? b.status })),
          ...prev,
        ].slice(0, 6));
      }
      setProbingCount((n) => Math.max(0, n - list.length));
    },
    [maxSizeMB, onAdd],
  );

  const onInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files) void ingest(e.target.files);
      e.target.value = "";
    },
    [ingest],
  );

  const onDrop = useCallback(
    (e: React.DragEvent<HTMLLabelElement>) => {
      e.preventDefault();
      setDragOver(false);
      if (e.dataTransfer.files?.length) void ingest(e.dataTransfer.files);
    },
    [ingest],
  );

  return (
    <div className="glass rounded-2xl p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-display text-sm font-medium">Source videos</h2>
        {items.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            disabled={disabled}
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
          >
            <Trash2 className="h-3 w-3" /> Clear all
          </button>
        )}
      </div>

      <label
        htmlFor="vfx-file"
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={`group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-6 py-8 text-center transition-all ${
          dragOver
            ? "border-electric bg-white/[0.06] scale-[1.01]"
            : "border-white/10 bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.04]"
        } ${disabled ? "pointer-events-none opacity-50" : ""}`}
      >
        <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-brand text-white shadow-[0_10px_30px_-10px_rgba(79,124,255,0.6)] transition-transform group-hover:scale-105">
          {probingCount > 0 ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}
        </div>
        <div className="text-sm text-foreground">
          {probingCount > 0
            ? `Reading ${probingCount} file${probingCount === 1 ? "" : "s"}…`
            : "Drop videos or click to browse"}
        </div>
        <div className="text-[11px] text-muted-foreground">
          MP4 · MOV · AVI · WebM · max {maxSizeMB} MB each · multiple allowed
        </div>
        <input
          id="vfx-file"
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          multiple
          className="sr-only"
          disabled={disabled}
          onChange={onInput}
          aria-label="Upload source videos"
        />
      </label>

      {/* Max size config */}
      <div className="mt-4">
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="text-muted-foreground">Max file size</span>
          <span className="text-foreground">{maxSizeMB} MB</span>
        </div>
        <input
          type="range"
          min={50}
          max={4000}
          step={50}
          value={maxSizeMB}
          onChange={(e) => onMaxSizeMB(Number(e.target.value))}
          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-electric"
          aria-label="Max upload size in megabytes"
        />
      </div>

      {rejects.length > 0 && (
        <div className="mt-4 space-y-1.5">
          {rejects.map((r, i) => (
            <div
              key={`${r.name}-${i}`}
              className="flex items-start justify-between gap-2 rounded-xl border border-rose-500/20 bg-rose-500/[0.06] px-3 py-2 text-[11px]"
            >
              <div className="flex min-w-0 items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                <div className="min-w-0">
                  <div className="truncate text-foreground">{r.name}</div>
                  <div className="text-rose-300/80">{r.reason}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRejects((prev) => prev.filter((_, idx) => idx !== i))}
                className="text-rose-300/60 transition-colors hover:text-rose-300"
                aria-label={`Dismiss ${r.name}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {items.length > 0 && (
        <ul className="mt-4 space-y-2">
          {items.map((item) => (
            <UploadItem
              key={item.id}
              item={item}
              active={item.id === activeId}
              disabled={!!disabled}
              onSelect={() => onSelect(item.id)}
              onRemove={() => onRemove(item.id)}
              sampleFps={sampleFps}
              device={device}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function UploadItem({
  item,
  active,
  disabled,
  onSelect,
  onRemove,
  sampleFps,
  device,
}: {
  item: VideoMeta;
  active: boolean;
  disabled: boolean;
  onSelect: () => void;
  onRemove: () => void;
  sampleFps: number;
  device: "webgpu" | "wasm" | null;
}) {
  const est = estimateProcessing(item, sampleFps, device);
  return (
    <li>
      <div
        className={`group relative overflow-hidden rounded-xl border transition-all ${
          active
            ? "border-electric bg-white/[0.05]"
            : "border-white/10 bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.04]"
        }`}
      >
        <button
          type="button"
          onClick={onSelect}
          disabled={disabled}
          className="flex w-full items-stretch gap-3 p-2 text-left disabled:cursor-not-allowed"
          aria-pressed={active}
        >
          <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-black/60">
            {item.thumbnail ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.thumbnail}
                alt={`${item.file.name} thumbnail`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="grid h-full w-full place-items-center text-muted-foreground">
                <Film className="h-4 w-4" />
              </div>
            )}
            <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 py-px text-[9px] text-white/90">
              {formatDuration(item.duration)}
            </span>
            {active && (
              <span className="absolute left-1 top-1 grid h-4 w-4 place-items-center rounded-full bg-gradient-brand text-white">
                <Check className="h-2.5 w-2.5" strokeWidth={3} />
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs text-foreground">{item.file.name}</div>
            <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground">
              <span>
                {item.width}×{item.height}
              </span>
              <span>•</span>
              <span>{item.fps.toFixed(0)} fps</span>
              <span>•</span>
              <span>{item.container}</span>
              <span>•</span>
              <span>{formatBytes(item.size)}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground">
              <span className="text-foreground/70">{item.codec}</span>
              <span>•</span>
              <span className="inline-flex items-center gap-1 text-electric">
                <Clock className="h-2.5 w-2.5" /> {est.label} · {est.frames}f
              </span>
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          disabled={disabled}
          aria-label={`Remove ${item.file.name}`}
          className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-lg bg-black/50 text-white/70 opacity-0 transition-opacity hover:text-white group-hover:opacity-100 disabled:cursor-not-allowed"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </li>
  );
}

export { isSupportedVideo };
export type { VideoMeta };