/**
 * The small slice of the 2D canvas API the renderer needs, written without any
 * DOM types. A browser CanvasRenderingContext2D satisfies it structurally, and
 * so does a Node canvas implementation for the headless CLI.
 */

export interface GradientLike {
  addColorStop(offset: number, color: string): void;
}

export interface TextMetricsLike {
  readonly width: number;
}

export interface ImageDataLike {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

/** Anything the host canvas can draw (image, bitmap, another canvas). Opaque to the core. */
export type Drawable = object;

export interface Canvas2DLike {
  fillStyle: string | object;
  strokeStyle: string | object;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  imageSmoothingEnabled: boolean;
  imageSmoothingQuality: string;
  globalAlpha: number;
  globalCompositeOperation: string;
  /** CSS font shorthand, e.g. `600 20px "Plus Jakarta Sans Variable", sans-serif`. */
  font: string;
  textAlign: string;
  textBaseline: string;

  save(): void;
  restore(): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  translate(x: number, y: number): void;

  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
  closePath(): void;
  clip(): void;
  fill(): void;
  stroke(): void;

  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;

  fillText(text: string, x: number, y: number): void;
  measureText(text: string): TextMetricsLike;

  drawImage(image: Drawable, dx: number, dy: number): void;
  drawImage(image: Drawable, dx: number, dy: number, dw: number, dh: number): void;
  drawImage(
    image: Drawable,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;

  createLinearGradient(x0: number, y0: number, x1: number, y1: number): GradientLike;
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): GradientLike;

  getImageData(sx: number, sy: number, sw: number, sh: number): ImageDataLike;
  putImageData(imageData: ImageDataLike, dx: number, dy: number): void;
}

/** An offscreen drawing surface supplied by the host. */
export interface ScratchSurface {
  /** The surface itself, drawable onto another context. */
  canvas: Drawable;
  ctx: Canvas2DLike;
}

export interface BlurPatch {
  surface: ScratchSurface;
  /** Where the blur box starts inside the patch (the patch includes a margin). */
  offsetX: number;
  offsetY: number;
}

export interface RenderEnv {
  /**
   * Creates an offscreen surface of the given pixel size.
   * `readback` is true when the renderer will read pixels from it.
   */
  createScratch(width: number, height: number, readback: boolean): ScratchSurface;
  /** Optional cache of blurred patches. The host must clear it when either source image changes. */
  blurCache?: Map<string, BlurPatch>;
}

export interface RenderSource {
  image: Drawable;
  /** Real pixel size of `image`. */
  width: number;
  height: number;
}
