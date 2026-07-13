// Post-processing for a raw grayscale depth buffer (Uint8, 0..255).
// All ops run on the CPU per-frame; kept fast enough for real-time preview.

export type DepthAdjust = {
  invert: boolean;
  normalize: boolean;
  contrast: number; // -1..1 (0 = identity)
  smoothing: number; // 0..5 box-blur radius (0 = off)
  near: number; // 0..1 clip lower bound
  far: number; // 0..1 clip upper bound
};

export const DEFAULT_ADJUST: DepthAdjust = {
  invert: false,
  normalize: true,
  contrast: 0,
  smoothing: 0,
  near: 0,
  far: 1,
};

function boxBlurInPlace(buf: Uint8Array, w: number, h: number, radius: number) {
  if (radius <= 0) return buf;
  const r = Math.min(5, Math.max(1, Math.round(radius)));
  const tmp = new Uint8Array(buf.length);

  // Horizontal
  for (let y = 0; y < h; y++) {
    let sum = 0;
    const row = y * w;
    for (let x = -r; x <= r; x++) sum += buf[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = Math.round(sum / (2 * r + 1));
      const add = buf[row + Math.min(w - 1, x + r + 1)];
      const rem = buf[row + Math.max(0, x - r)];
      sum += add - rem;
    }
  }
  // Vertical
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      buf[y * w + x] = Math.round(sum / (2 * r + 1));
      const add = tmp[Math.min(h - 1, y + r + 1) * w + x];
      const rem = tmp[Math.max(0, y - r) * w + x];
      sum += add - rem;
    }
  }
  return buf;
}

/**
 * Apply the adjustment stack to a raw depth buffer and return a fresh Uint8 buffer
 * of the processed grayscale values.
 */
export function processDepth(
  raw: Uint8Array,
  width: number,
  height: number,
  adj: DepthAdjust,
): Uint8Array {
  const out = new Uint8Array(raw); // clone

  // Optional smoothing first (removes high-freq noise before contrast).
  if (adj.smoothing > 0) boxBlurInPlace(out, width, height, adj.smoothing);

  // Optional normalization (stretch min..max to 0..255).
  if (adj.normalize) {
    let mn = 255;
    let mx = 0;
    for (let i = 0; i < out.length; i++) {
      const v = out[i];
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    const range = Math.max(1, mx - mn);
    for (let i = 0; i < out.length; i++) {
      out[i] = Math.round(((out[i] - mn) / range) * 255);
    }
  }

  // Near/far clip (0..1) then re-stretch to 0..255.
  const near = Math.max(0, Math.min(1, adj.near));
  const far = Math.max(near + 0.001, Math.min(1, adj.far));
  const nearB = near * 255;
  const farB = far * 255;
  const clipRange = Math.max(1, farB - nearB);

  // Contrast: v' = (v - 128) * (1 + c) + 128, c in [-1..1]
  const c = Math.max(-1, Math.min(1, adj.contrast));
  const gain = 1 + c;

  for (let i = 0; i < out.length; i++) {
    let v = out[i];
    v = Math.max(nearB, Math.min(farB, v));
    v = ((v - nearB) / clipRange) * 255;
    v = (v - 128) * gain + 128;
    if (adj.invert) v = 255 - v;
    out[i] = Math.max(0, Math.min(255, Math.round(v)));
  }

  return out;
}

export function toGrayscaleRGBA(depth: Uint8Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(depth.length * 4);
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

/**
 * Encode a grayscale depth buffer as a PNG Blob.
 * Uses canvas.toBlob for max browser support.
 */
export async function depthToPngBlob(
  depth: Uint8Array,
  width: number,
  height: number,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const rgba = toGrayscaleRGBA(depth);
  const view = new Uint8ClampedArray(rgba.buffer as ArrayBuffer, rgba.byteOffset, rgba.length);
  ctx.putImageData(new ImageData(view, width, height), 0, 0);
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encode failed"))), "image/png");
  });
}