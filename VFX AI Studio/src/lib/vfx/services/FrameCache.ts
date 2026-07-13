// FrameCache — thin caching layer over ProjectStorage so processors can skip
// recomputation on re-runs.

import { ProjectStorage, type FrameKind } from "./ProjectStorage";

export class FrameCache {
  constructor(private projectId: string) {}

  key(index: number, kind: FrameKind) {
    return `${this.projectId}:${index}:${kind}`;
  }

  has(index: number, kind: FrameKind) {
    return ProjectStorage.hasFrame(this.projectId, index, kind);
  }

  async get(index: number, kind: FrameKind) {
    const rec = await ProjectStorage.getFrame(this.projectId, index, kind);
    return rec ?? null;
  }

  put(
    index: number,
    kind: FrameKind,
    width: number,
    height: number,
    data: ArrayBufferLike,
  ) {
    return ProjectStorage.putFrame(this.projectId, index, kind, width, height, data);
  }

  listIndexes(kind: FrameKind) {
    return ProjectStorage.listFrameIndexes(this.projectId, kind);
  }

  clear(kind?: FrameKind) {
    return ProjectStorage.clearFrames(this.projectId, kind);
  }
}

export type { FrameKind };
