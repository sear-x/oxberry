import { clamp, type Rect, type Size } from '../geometry';
import {
  LIMITS,
  type FrameSettings,
  type LayoutKind,
  type LayoutSettings,
} from '../recipe/schema';
import { aspectRatio } from './aspect';

/** The optional second screenshot and how it is arranged with the main one. */
export interface MultiShot {
  layout: LayoutSettings;
  /** Pixel size of the second image, or null when none is loaded. */
  secondary: Size | null;
}

export interface Layout {
  /** Source image size in pixels. */
  source: Size;
  /**
   * Rendered pixels per layout unit. For an export this is the recipe's output
   * scale; the studio preview may render at a higher one when zoomed in.
   */
  scale: number;
  /** Whole composition in 1x layout units. */
  canvas: Size;
  /** Where the main screenshot sits inside the canvas, in 1x layout units. */
  image: Rect;
  /** Corner radius after clamping to half the shorter image side, in layout units. */
  radius: number;
  /** Rendered size in real pixels (canvas times scale). */
  output: Size;
  /**
   * The arrangement actually drawn. A multi-shot layout with no second image
   * falls back to `single`, so a half-filled layout never exports a fake slot.
   */
  kind: LayoutKind;
  /** Pixel size of the second image when it is part of the composition. */
  secondarySource: Size | null;
  /** Where the second screenshot sits: its own card (desktop-phone) or the main card (before-after). */
  secondary: Rect | null;
  /** Corner radius of the second card, in layout units. */
  secondaryRadius: number;
  /** Before / After: divider position measured from the left edge of the card, in layout units. */
  splitX: number | null;
}

function wholeSide(value: number): number {
  return Math.max(1, Math.round(Number.isFinite(value) ? value : 1));
}

/** The layout that will really be drawn for these settings and images. */
export function effectiveLayoutKind(multi: MultiShot | undefined): LayoutKind {
  return multi && multi.secondary ? multi.layout.kind : 'single';
}

/** Size of the phone card for the Desktop + Phone layout, in layout units. */
export function phoneCardSize(mainHeight: number, phone: Size, phoneScale: number): Size {
  const percent = clamp(phoneScale, LIMITS.phoneScale.min, LIMITS.phoneScale.max);
  const height = Math.max(1, Math.round((mainHeight * percent) / 100));
  const width = Math.max(1, Math.round((height * phone.width) / phone.height));
  return { width, height };
}

/**
 * Pure layout maths. One pixel of the main screenshot is one layout unit;
 * `scale` multiplies the whole composition for export.
 *
 * - Auto: the canvas hugs the artwork plus padding.
 * - Fixed ratio: the canvas is the smallest box of that ratio that still
 *   contains the artwork plus padding, with the artwork centred.
 *
 * The artwork is the main screenshot alone, or with `multi`:
 * - desktop-phone: the main screenshot, a gap, then the phone card, centred vertically.
 * - before-after: one card the size of the main screenshot, split by a divider.
 */
export function computeLayout(
  source: Size,
  frame: FrameSettings,
  scale: number,
  multi?: MultiShot,
): Layout {
  const width = wholeSide(source.width);
  const height = wholeSide(source.height);
  const padding = Math.round(clamp(frame.padding, LIMITS.padding.min, LIMITS.padding.max));
  const kind = effectiveLayoutKind(multi);
  const secondarySource =
    kind !== 'single' && multi?.secondary
      ? { width: wholeSide(multi.secondary.width), height: wholeSide(multi.secondary.height) }
      : null;

  // The artwork group: everything that padding and the aspect ratio wrap around.
  let groupW = width;
  let groupH = height;
  let gap = 0;
  let phone: Size | null = null;
  if (kind === 'desktop-phone' && secondarySource && multi) {
    phone = phoneCardSize(height, secondarySource, multi.layout.phoneScale);
    gap = Math.round(clamp(multi.layout.gap, LIMITS.layoutGap.min, LIMITS.layoutGap.max));
    groupW = width + gap + phone.width;
    groupH = Math.max(height, phone.height);
  }

  const innerW = groupW + padding * 2;
  const innerH = groupH + padding * 2;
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

  const groupX = Math.floor((canvasW - groupW) / 2);
  const groupY = Math.floor((canvasH - groupH) / 2);
  const image: Rect = {
    x: groupX,
    y: groupY + Math.floor((groupH - height) / 2),
    w: width,
    h: height,
  };

  let secondary: Rect | null = null;
  let splitX: number | null = null;
  if (phone) {
    secondary = {
      x: groupX + width + gap,
      y: groupY + Math.floor((groupH - phone.height) / 2),
      w: phone.width,
      h: phone.height,
    };
  } else if (kind === 'before-after' && multi) {
    secondary = { ...image };
    const percent = clamp(multi.layout.split, LIMITS.split.min, LIMITS.split.max);
    splitX = clamp(Math.round((width * percent) / 100), 0, width);
  }

  return {
    source: { width, height },
    scale,
    canvas: { width: canvasW, height: canvasH },
    image,
    radius: clamp(frame.radius, 0, Math.min(width, height) / 2),
    output: { width: Math.round(canvasW * scale), height: Math.round(canvasH * scale) },
    kind,
    secondarySource,
    secondary,
    secondaryRadius: secondary ? clamp(frame.radius, 0, Math.min(secondary.w, secondary.h) / 2) : 0,
    splitX,
  };
}
