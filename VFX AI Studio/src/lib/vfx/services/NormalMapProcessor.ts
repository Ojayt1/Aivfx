// NormalMapProcessor — depth → tangent-space normal map service.

import {
  depthToNormalRGBA,
  DEFAULT_NORMAL_ADJUST,
  type NormalAdjust,
} from "../normals";

export class NormalMapProcessor {
  process(
    depth: Uint8Array,
    width: number,
    height: number,
    adjust: NormalAdjust = DEFAULT_NORMAL_ADJUST,
  ): Uint8ClampedArray {
    return depthToNormalRGBA(depth, width, height, adjust);
  }
}

export { DEFAULT_NORMAL_ADJUST };
export type { NormalAdjust };
