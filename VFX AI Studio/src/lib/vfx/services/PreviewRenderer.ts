// PreviewRenderer — cheap 2D canvas renderer for source / depth / normal
// buffers. Used by the studio preview and for thumbnails.

export type PreviewLayer = "source" | "depth" | "normal";

export type PreviewFrame = {
  width: number;
  height: number;
  source?: Uint8ClampedArray;
  depth?: Uint8ClampedArray;
  normal?: Uint8ClampedArray;
};

export class PreviewRenderer {
  private ctx: CanvasRenderingContext2D | null = null;
  private canvas: HTMLCanvasElement | null = null;

  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
  }

  detach() {
    this.canvas = null;
    this.ctx = null;
  }

  render(frame: PreviewFrame, layers: PreviewLayer[]) {
    if (!this.ctx || !this.canvas) return;
    const visible = layers.filter((l) => !!frame[l]);
    if (visible.length === 0) return;
    const w = frame.width;
    const h = frame.height;
    this.canvas.width = w * visible.length;
    this.canvas.height = h;
    visible.forEach((layer, i) => {
      const buf = frame[layer]!;
      const img = new ImageData(new Uint8ClampedArray(buf), w, h);
      this.ctx!.putImageData(img, i * w, 0);
    });
  }

  async toBlob(type = "image/png", quality = 0.92): Promise<Blob | null> {
    if (!this.canvas) return null;
    return new Promise((resolve) =>
      this.canvas!.toBlob((b) => resolve(b), type, quality),
    );
  }
}
