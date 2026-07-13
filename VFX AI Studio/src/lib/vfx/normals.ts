// Convert a grayscale depth map (Uint8, 0..255) into a tangent-space normal map RGBA.
// Uses Sobel gradients with optional smoothing and edge-preserving filtering.

export type NormalAdjust = {
  strength: number; // 0.5..5  base height scale of the Sobel gradients
  intensity: number; // 0.25..3 post multiplier on gradient magnitude
  smoothing: number; // 0..5  box-blur radius applied to depth before Sobel
  sharpen: number; // 0..2  unsharp-mask amount applied to depth before Sobel
  edgePreserve: number; // 0..1  clamp threshold that flattens gradients beyond it
  invertX: boolean;
  invertY: boolean;
  normalizeZ: boolean; // true = classic full-hemisphere normal, false = flat-Z-boost
};

export const DEFAULT_NORMAL_ADJUST: NormalAdjust = {
  strength: 2,
  intensity: 1,
  smoothing: 1,
  sharpen: 0,
  edgePreserve: 0.6,
  invertX: false,
  invertY: false,
  normalizeZ: true,
};

function boxBlur(buf: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  if (radius <= 0) return buf;
  const r = Math.min(5, Math.max(1, Math.round(radius)));
  const out = new Uint8Array(buf.length);
  const tmp = new Uint8Array(buf.length);
  for (let y = 0; y < h; y++) {
    let sum = 0;
    const row = y * w;
    for (let x = -r; x <= r; x++) sum += buf[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = Math.round(sum / (2 * r + 1));
      sum += buf[row + Math.min(w - 1, x + r + 1)] - buf[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = Math.round(sum / (2 * r + 1));
      sum +=
        tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

export function depthToNormalRGBA(
  depth: Uint8Array,
  width: number,
  height: number,
  adjOrStrength: NormalAdjust | number = DEFAULT_NORMAL_ADJUST,
): Uint8ClampedArray {
  const adj: NormalAdjust =
    typeof adjOrStrength === "number"
      ? { ...DEFAULT_NORMAL_ADJUST, strength: adjOrStrength }
      : adjOrStrength;

  // 1) Blur (removes noise before Sobel). 2) Unsharp-mask against the blurred
  //    version to recover / boost detail without re-introducing raw noise.
  const blurred = adj.smoothing > 0 ? boxBlur(depth, width, height, adj.smoothing) : depth;
  let src = blurred;
  if (adj.sharpen > 0) {
    const amt = Math.max(0, Math.min(2, adj.sharpen));
    // Sharpen base = the blurred pass; reference for high-freq = original depth.
    const sharpened = new Uint8Array(depth.length);
    for (let i = 0; i < depth.length; i++) {
      const v = blurred[i] + amt * (depth[i] - blurred[i]);
      sharpened[i] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
    src = sharpened;
  }
  const out = new Uint8ClampedArray(width * height * 4);
  const idx = (x: number, y: number) => y * width + x;

  // edgePreserve clamps gradient magnitude beyond a normalised threshold (0.05..~4.0).
  // Higher value = preserve more edges; lower value = flatten more sharp discontinuities.
  const edgeClamp = 0.05 + (1 - Math.max(0, Math.min(1, adj.edgePreserve))) * 3.95;

  const sx = (adj.invertX ? -1 : 1) * adj.strength * adj.intensity;
  const sy = (adj.invertY ? -1 : 1) * adj.strength * adj.intensity;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const xm = x === 0 ? 0 : x - 1;
      const xp = x === width - 1 ? width - 1 : x + 1;
      const ym = y === 0 ? 0 : y - 1;
      const yp = y === height - 1 ? height - 1 : y + 1;

      const tl = src[idx(xm, ym)];
      const tc = src[idx(x, ym)];
      const tr = src[idx(xp, ym)];
      const ml = src[idx(xm, y)];
      const mr = src[idx(xp, y)];
      const bl = src[idx(xm, yp)];
      const bc = src[idx(x, yp)];
      const br = src[idx(xp, yp)];

      let gx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) / 255;
      let gy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) / 255;

      // Edge preservation: clamp huge gradient magnitudes so sharp depth
      // discontinuities don't produce harsh single-pixel normal flips.
      if (gx > edgeClamp) gx = edgeClamp;
      else if (gx < -edgeClamp) gx = -edgeClamp;
      if (gy > edgeClamp) gy = edgeClamp;
      else if (gy < -edgeClamp) gy = -edgeClamp;

      const nx = -gx * sx;
      const ny = -gy * sy;
      const nz = 1;

      let rx: number;
      let ry: number;
      let rz: number;
      if (adj.normalizeZ) {
        const len = Math.hypot(nx, ny, nz) || 1;
        rx = nx / len;
        ry = ny / len;
        rz = nz / len;
      } else {
        // Skip full normalization — preserves flatter Z with dramatic X/Y detail.
        rx = Math.max(-1, Math.min(1, nx));
        ry = Math.max(-1, Math.min(1, ny));
        rz = 1;
      }

      const o = (y * width + x) * 4;
      out[o] = Math.round((rx * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round((ry * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round((rz * 0.5 + 0.5) * 255);
      out[o + 3] = 255;
    }
  }
  return out;
}

export function depthToGrayscaleRGBA(
  depth: Uint8Array,
  width: number,
  height: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < depth.length; i++) {
    const v = depth[i];
    const o = i * 4;
    out[o] = v;
    out[o + 1] = v;
    out[o + 2] = v;
    out[o + 3] = 255;
  }
  return out;
}