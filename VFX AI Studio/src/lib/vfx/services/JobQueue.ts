// JobQueue — cooperative async queue for VFX work. Runs one job at a time
// (heavy work already lives in Web Workers), supports pause/resume, cancel,
// and resumable checkpoints persisted to IndexedDB via ProjectStorage.
//
// A job is any async function that receives a JobContext. The context lets
// the job report progress, checkpoint resume state, and cooperatively yield
// so the UI thread stays responsive.

import { ProjectStorage, type JobRecord, type JobStatus } from "./ProjectStorage";

export type JobContext<TCursor extends Record<string, unknown> = Record<string, unknown>> = {
  id: string;
  signal: AbortSignal;
  cursor: TCursor;
  /** Save resume state + progress (0..1). Persists to IndexedDB. */
  checkpoint: (cursor: TCursor, progress: number) => Promise<void>;
  /** Yield to the event loop so the UI can paint. */
  yieldToUi: () => Promise<void>;
  /** True once cancel() has been requested; jobs should stop ASAP. */
  isCancelled: () => boolean;
};

export type JobHandler<TCursor extends Record<string, unknown> = Record<string, unknown>> = (
  ctx: JobContext<TCursor>,
) => Promise<void>;

export type JobDefinition<TCursor extends Record<string, unknown> = Record<string, unknown>> = {
  id?: string;
  projectId: string;
  type: string;
  params?: Record<string, unknown>;
  initialCursor?: TCursor;
  handler: JobHandler<TCursor>;
};

export type JobEvents = {
  onStatus?: (job: JobRecord) => void;
  onProgress?: (job: JobRecord) => void;
  onError?: (job: JobRecord, err: Error) => void;
};

type ActiveEntry = {
  record: JobRecord;
  handler: JobHandler;
  controller: AbortController;
  resolve: () => void;
  reject: (e: Error) => void;
};

export class JobQueue {
  private queue: ActiveEntry[] = [];
  private current: ActiveEntry | null = null;
  private events: JobEvents;
  private persist: boolean;

  constructor(opts: { events?: JobEvents; persist?: boolean } = {}) {
    this.events = opts.events ?? {};
    this.persist = opts.persist ?? true;
  }

  /** Enqueue a new job. Returns a promise that resolves when the job finishes. */
  enqueue<TCursor extends Record<string, unknown>>(def: JobDefinition<TCursor>): {
    id: string;
    done: Promise<void>;
  } {
    const id = def.id ?? `j_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const now = Date.now();
    const record: JobRecord = {
      id,
      projectId: def.projectId,
      type: def.type,
      status: "queued",
      progress: 0,
      createdAt: now,
      updatedAt: now,
      params: def.params ?? {},
      cursor: (def.initialCursor as Record<string, unknown>) ?? {},
    };
    let resolve!: () => void;
    let reject!: (e: Error) => void;
    const done = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const entry: ActiveEntry = {
      record,
      handler: def.handler as JobHandler,
      controller: new AbortController(),
      resolve,
      reject,
    };
    this.queue.push(entry);
    void this.persistIfEnabled(record);
    this.emitStatus(record);
    void this.tick();
    return { id, done };
  }

  /** Resume a persisted job that was interrupted (e.g. tab reload). */
  async resume<TCursor extends Record<string, unknown>>(
    id: string,
    handler: JobHandler<TCursor>,
  ): Promise<void> {
    const rec = await ProjectStorage.getJob(id);
    if (!rec) throw new Error(`Job ${id} not found`);
    if (rec.status === "done") return;
    rec.status = "queued";
    rec.error = undefined;
    await ProjectStorage.putJob(rec);
    const { done } = this.enqueue({
      id: rec.id,
      projectId: rec.projectId,
      type: rec.type,
      params: rec.params,
      initialCursor: rec.cursor as TCursor,
      handler,
    });
    return done;
  }

  cancel(id: string): void {
    if (this.current?.record.id === id) {
      this.current.controller.abort();
      return;
    }
    const idx = this.queue.findIndex((e) => e.record.id === id);
    if (idx >= 0) {
      const [entry] = this.queue.splice(idx, 1);
      entry.record.status = "cancelled";
      void this.persistIfEnabled(entry.record);
      this.emitStatus(entry.record);
      entry.resolve();
    }
  }

  cancelAll(): void {
    for (const e of [...this.queue]) this.cancel(e.record.id);
    if (this.current) this.current.controller.abort();
  }

  list(): JobRecord[] {
    const out: JobRecord[] = [];
    if (this.current) out.push(this.current.record);
    for (const e of this.queue) out.push(e.record);
    return out;
  }

  private async tick(): Promise<void> {
    if (this.current) return;
    const next = this.queue.shift();
    if (!next) return;
    this.current = next;
    next.record.status = "running";
    await this.persistIfEnabled(next.record);
    this.emitStatus(next.record);

    const ctx: JobContext = {
      id: next.record.id,
      signal: next.controller.signal,
      cursor: next.record.cursor,
      checkpoint: async (cursor, progress) => {
        next.record.cursor = cursor;
        next.record.progress = Math.min(1, Math.max(0, progress));
        await this.persistIfEnabled(next.record);
        this.events.onProgress?.(next.record);
      },
      yieldToUi: () => new Promise((r) => setTimeout(r, 0)),
      isCancelled: () => next.controller.signal.aborted,
    };

    try {
      await next.handler(ctx);
      next.record.status = next.controller.signal.aborted ? "cancelled" : "done";
      next.record.progress = next.record.status === "done" ? 1 : next.record.progress;
      await this.persistIfEnabled(next.record);
      this.emitStatus(next.record);
      next.resolve();
    } catch (err) {
      const isAbort = (err as Error)?.name === "AbortError" || next.controller.signal.aborted;
      next.record.status = isAbort ? "cancelled" : "error";
      if (!isAbort) next.record.error = err instanceof Error ? err.message : String(err);
      await this.persistIfEnabled(next.record);
      this.emitStatus(next.record);
      if (isAbort) {
        next.resolve();
      } else {
        this.events.onError?.(next.record, err as Error);
        next.reject(err as Error);
      }
    } finally {
      this.current = null;
      void this.tick();
    }
  }

  private emitStatus(rec: JobRecord) {
    this.events.onStatus?.(rec);
  }

  private async persistIfEnabled(rec: JobRecord) {
    if (!this.persist) return;
    try {
      await ProjectStorage.putJob(rec);
    } catch {
      // Persistence is best-effort; queue still functions in-memory.
    }
  }
}

export type { JobRecord, JobStatus };
