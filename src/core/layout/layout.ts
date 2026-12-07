import { clamp, type Rect, type Size } from '../geometry';
import { LIMITS, type FrameSettings, type OutputScale } from '../recipe/schema';
import { aspectRatio } from './aspect';

export interface Layout {
  /** Source image size in pixels. */
  source: Size;
  /** Output pixels per layout unit. */
  scale: OutputScale;
  /** Whole composition in 1x layout units. */
  canvas: Size;
  /** Where the screenshot sits inside the canvas, in 1x layout units. */
  image: Rect;
  /** Corner radius after clamping to half the shorter image side, in layout units. */
  radius: number;
  /** Final exported size in real pixels (canvas times scale). */
  output: Size;
}

function wholeSide(value: number): number {
  return Math.max(1, Math.round(Number.isFinite(value) ? value : 1));
}

/**
 * Pure layout maths. One source pixel is one layout unit; `scale` multiplies
 * the whole composition for export.
 *
 * - Auto: the canvas hugs the screenshot plus padding.
 * - Fixed ratio: the canvas is the smallest box of that ratio that still
 *   contains the screenshot plus padding, with the screenshot centred.
 */
export function computeLayout(source: Size, frame: FrameSettings, scale: OutputScale): Layout {
  const width = wholeSide(source.width);
  const height = wholeSide(source.height);
  const padding = Math.round(clamp(frame.padding, LIMITS.padding.min, LIMITS.padding.max));

  const innerW = width + padding * 2;
  const innerH = height + padding * 2;
  const ratio = aspectRatio(frame.aspect);

  let canvasW = innerW;
  let canvasH = innerH;
  if (ratio !== null) {
    if (innerW / innerH >= ratio) {
      canvasH = Math.ceil(innerW / ratio);
    } else {
      canvasW = Math.ceil(innerH * ratio);
    }
  }

  const image: Rect = {
    x: Math.floor((canvasW - width) / 2),
    y: Math.floor((canvasH - height) / 2),
    w: width,
    h: height,
  };

  return {
    source: { width, height },
    scale,
    canvas: { width: canvasW, height: canvasH },
    image,
    radius: clamp(frame.radius, 0, Math.min(width, height) / 2),
    output: { width: canvasW * scale, height: canvasH * scale },
  };
}
