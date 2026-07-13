// ProjectStorage — IndexedDB-backed persistence for VFX projects, frames,
// and job state. Enables resumable processing and caches processed frames so
// re-runs skip work that has already been computed.
//
// Store layout (db: "vfx-ai", version 1):
//   projects   { id, name, createdAt, updatedAt, sourceMeta }
//   frames     { key: `${projectId}:${index}:${kind}`, projectId, index, kind, width, height, data }
//                kind ∈ "source" | "rawDepth" | "depth" | "normal"
//   jobs       { id, projectId, type, status, progress, createdAt, updatedAt, params, cursor, error? }
//   blobs      { key, blob }         // exported artifacts

export type FrameKind = "source" | "rawDepth" | "depth" | "normal";

export type ProjectRecord = {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  sourceMeta: Record<string, unknown>;
};

export type FrameRecord = {
  key: string;
  projectId: string;
  index: number;
  kind: FrameKind;
  width: number;
  height: number;
  data: ArrayBuffer;
};

export type JobStatus = "queued" | "running" | "paused" | "done" | "cancelled" | "error";

export type JobRecord = {
  id: string;
  projectId: string;
  type: string;
  status: JobStatus;
  progress: number; // 0..1
  createdAt: number;
  updatedAt: number;
  params: Record<string, unknown>;
  cursor: Record<string, unknown>; // resume state
  error?: string;
};

const DB_NAME = "vfx-ai";
const DB_VERSION = 1;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB not available"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("projects")) {
        db.createObjectStore("projects", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("frames")) {
        const s = db.createObjectStore("frames", { keyPath: "key" });
        s.createIndex("byProject", "projectId");
        s.createIndex("byProjectKind", ["projectId", "kind"]);
      }
      if (!db.objectStoreNames.contains("jobs")) {
        const s = db.createObjectStore("jobs", { keyPath: "id" });
        s.createIndex("byProject", "projectId");
        s.createIndex("byStatus", "status");
      }
      if (!db.objectStoreNames.contains("blobs")) {
        db.createObjectStore("blobs", { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

function tx<T>(
  store: string | string[],
  mode: IDBTransactionMode,
  fn: (t: IDBTransaction) => Promise<T> | T,
): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        let result: T;
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error ?? new Error("IDB tx error"));
        t.onabort = () => reject(t.error ?? new Error("IDB tx aborted"));
        Promise.resolve(fn(t)).then((r) => {
          result = r;
        }, reject);
      }),
  );
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error("IDB request failed"));
  });
}

function frameKey(projectId: string, index: number, kind: FrameKind) {
  return `${projectId}:${index}:${kind}`;
}

export const ProjectStorage = {
  async isAvailable(): Promise<boolean> {
    try {
      const db = await open();
      db.close();
      return true;
    } catch {
      return false;
    }
  },

  async createProject(input: {
    id?: string;
    name: string;
    sourceMeta?: Record<string, unknown>;
  }): Promise<ProjectRecord> {
    const now = Date.now();
    const rec: ProjectRecord = {
      id: input.id ?? `p_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      name: input.name,
      createdAt: now,
      updatedAt: now,
      sourceMeta: input.sourceMeta ?? {},
    };
    await tx("projects", "readwrite", (t) => req(t.objectStore("projects").put(rec)));
    return rec;
  },

  async listProjects(): Promise<ProjectRecord[]> {
    return tx("projects", "readonly", (t) =>
      req(t.objectStore("projects").getAll() as IDBRequest<ProjectRecord[]>),
    );
  },

  async getProject(id: string): Promise<ProjectRecord | undefined> {
    return tx("projects", "readonly", (t) =>
      req(t.objectStore("projects").get(id) as IDBRequest<ProjectRecord | undefined>),
    );
  },

  async deleteProject(id: string): Promise<void> {
    await tx(["projects", "frames", "jobs"], "readwrite", async (t) => {
      await req(t.objectStore("projects").delete(id));
      const fIdx = t.objectStore("frames").index("byProject");
      const fKeys = await req(fIdx.getAllKeys(id) as IDBRequest<IDBValidKey[]>);
      for (const k of fKeys) t.objectStore("frames").delete(k);
      const jIdx = t.objectStore("jobs").index("byProject");
      const jKeys = await req(jIdx.getAllKeys(id) as IDBRequest<IDBValidKey[]>);
      for (const k of jKeys) t.objectStore("jobs").delete(k);
    });
  },

  async putFrame(
    projectId: string,
    index: number,
    kind: FrameKind,
    width: number,
    height: number,
    data: ArrayBufferLike,
  ): Promise<void> {
    const rec: FrameRecord = {
      key: frameKey(projectId, index, kind),
      projectId,
      index,
      kind,
      width,
      height,
      // Copy so we own the buffer regardless of whether the caller transferred.
      data: data.slice(0) as ArrayBuffer,
    };
    await tx("frames", "readwrite", (t) => req(t.objectStore("frames").put(rec)));
  },

  async getFrame(
    projectId: string,
    index: number,
    kind: FrameKind,
  ): Promise<FrameRecord | undefined> {
    return tx("frames", "readonly", (t) =>
      req(
        t.objectStore("frames").get(frameKey(projectId, index, kind)) as IDBRequest<
          FrameRecord | undefined
        >,
      ),
    );
  },

  async hasFrame(projectId: string, index: number, kind: FrameKind): Promise<boolean> {
    const rec = await this.getFrame(projectId, index, kind);
    return !!rec;
  },

  async listFrameIndexes(projectId: string, kind: FrameKind): Promise<number[]> {
    return tx("frames", "readonly", async (t) => {
      const idx = t.objectStore("frames").index("byProjectKind");
      const recs = (await req(
        idx.getAll(IDBKeyRange.only([projectId, kind])) as IDBRequest<FrameRecord[]>,
      )) as FrameRecord[];
      return recs.map((r) => r.index).sort((a, b) => a - b);
    });
  },

  async clearFrames(projectId: string, kind?: FrameKind): Promise<void> {
    await tx("frames", "readwrite", async (t) => {
      const store = t.objectStore("frames");
      const idx = store.index("byProject");
      const keys = (await req(idx.getAllKeys(projectId) as IDBRequest<IDBValidKey[]>)) as string[];
      if (!kind) {
        for (const k of keys) store.delete(k);
        return;
      }
      const suffix = `:${kind}`;
      for (const k of keys) if (k.endsWith(suffix)) store.delete(k);
    });
  },

  async putJob(job: JobRecord): Promise<void> {
    job.updatedAt = Date.now();
    await tx("jobs", "readwrite", (t) => req(t.objectStore("jobs").put(job)));
  },

  async getJob(id: string): Promise<JobRecord | undefined> {
    return tx("jobs", "readonly", (t) =>
      req(t.objectStore("jobs").get(id) as IDBRequest<JobRecord | undefined>),
    );
  },

  async listJobs(filter?: { projectId?: string; status?: JobStatus }): Promise<JobRecord[]> {
    return tx("jobs", "readonly", async (t) => {
      const store = t.objectStore("jobs");
      let recs: JobRecord[];
      if (filter?.projectId) {
        recs = (await req(
          store.index("byProject").getAll(filter.projectId) as IDBRequest<JobRecord[]>,
        )) as JobRecord[];
      } else {
        recs = (await req(store.getAll() as IDBRequest<JobRecord[]>)) as JobRecord[];
      }
      return filter?.status ? recs.filter((r) => r.status === filter.status) : recs;
    });
  },

  async deleteJob(id: string): Promise<void> {
    await tx("jobs", "readwrite", (t) => req(t.objectStore("jobs").delete(id)));
  },

  async putBlob(key: string, blob: Blob): Promise<void> {
    await tx("blobs", "readwrite", (t) => req(t.objectStore("blobs").put({ key, blob })));
  },

  async getBlob(key: string): Promise<Blob | undefined> {
    return tx("blobs", "readonly", async (t) => {
      const rec = (await req(
        t.objectStore("blobs").get(key) as IDBRequest<{ key: string; blob: Blob } | undefined>,
      )) as { key: string; blob: Blob } | undefined;
      return rec?.blob;
    });
  },
};

export type ProjectStorageAPI = typeof ProjectStorage;
