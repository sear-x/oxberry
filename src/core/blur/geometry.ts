import { clamp, type Point, type Rect, type Size } from '../geometry';
import type { Layout } from '../layout/layout';
import { LIMITS, type BlurRegion } from '../recipe/schema';

export const RESIZE_HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
export type ResizeHandle = (typeof RESIZE_HANDLES)[number];

/** Builds a positive-size rectangle from any two opposite corners. */
export function rectFromPoints(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}

/**
 * Snaps a rectangle to whole source pixels and forces it to lie inside the
 * source image with at least `minSize` on each side.
 */
export function clampRectToSource(rect: Rect, source: Size, minSize: number = LIMITS.blurMinSize): Rect {
  const minW = Math.min(minSize, source.width);
  const minH = Math.min(minSize, source.height);
  const w = clamp(Math.round(rect.w), minW, source.width);
  const h = clamp(Math.round(rect.h), minH, source.height);
  const x = clamp(Math.round(rect.x), 0, source.width - w);
  const y = clamp(Math.round(rect.y), 0, source.height - h);
  return { x, y, w, h };
}

/** Moves a rectangle by a delta without changing its size, keeping it inside the source. */
export function moveRect(rect: Rect, dx: number, dy: number, source: Size): Rect {
  const w = Math.min(rect.w, source.width);
  const h = Math.min(rect.h, source.height);
  return {
    x: clamp(Math.round(rect.x + dx), 0, source.width - w),
    y: clamp(Math.round(rect.y + dy), 0, source.height - h),
    w,
    h,
  };
}

/**
 * Resizes a rectangle by dragging one of its eight handles. The opposite edge
 * stays fixed; the dragged edge stops at the source bounds and at `minSize`.
 */
export function resizeRect(
  rect: Rect,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  source: Size,
  minSize: number = LIMITS.blurMinSize,
): Rect {
  let left = rect.x;
  let top = rect.y;
  let right = rect.x + rect.w;
  let bottom = rect.y + rect.h;

  if (handle.includes('w')) left = clamp(Math.round(left + dx), 0, right - minSize);
  if (handle.includes('e')) right = clamp(Math.round(right + dx), left + minSize, source.width);
  if (handle.includes('n')) top = clamp(Math.round(top + dy), 0, bottom - minSize);
  if (handle.includes('s')) bottom = clamp(Math.round(bottom + dy), top + minSize, source.height);

  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** The part of a rectangle that lies inside the source, or null when nothing overlaps. */
export function intersectWithSource(rect: Rect, source: Size): Rect | null {
  const left = Math.max(0, Math.round(rect.x));
  const top = Math.max(0, Math.round(rect.y));
  const right = Math.min(source.width, Math.round(rect.x + rect.w));
  const bottom = Math.min(source.height, Math.round(rect.y + rect.h));
  if (right <= left || bottom <= top) return null;
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** Grows a rectangle by `margin` on every side, stopping at the source bounds. */
export function expandWithinSource(rect: Rect, margin: number, source: Size): Rect {
  const left = Math.max(0, rect.x - margin);
  const top = Math.max(0, rect.y - margin);
  const right = Math.min(source.width, rect.x + rect.w + margin);
  const bottom = Math.min(source.height, rect.y + rect.h + margin);
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** Layout units per source pixel (1 in recipe v1, kept explicit for multi-shot layouts later). */
function sourceScale(layout: Layout): Point {
  return {
    x: layout.image.w / layout.source.width,
    y: layout.image.h / layout.source.height,
  };
}

export function sourceRectToLayout(rect: Rect, layout: Layout): Rect {
  const k = sourceScale(layout);
  return {
    x: layout.image.x + rect.x * k.x,
    y: layout.image.y + rect.y * k.y,
    w: rect.w * k.x,
    h: rect.h * k.y,
  };
}

export function layoutPointToSource(point: Point, layout: Layout): Point {
  const k = sourceScale(layout);
  return {
    x: (point.x - layout.image.x) / k.x,
    y: (point.y - layout.image.y) / k.y,
  };
}

export function sourcePointToLayout(point: Point, layout: Layout): Point {
  const k = sourceScale(layout);
  return {
    x: layout.image.x + point.x * k.x,
    y: layout.image.y + point.y * k.y,
  };
}

/** A blur box in final exported pixels. */
export function sourceRectToOutput(rect: Rect, layout: Layout): Rect {
  const inLayout = sourceRectToLayout(rect, layout);
  return {
    x: inLayout.x * layout.scale,
    y: inLayout.y * layout.scale,
    w: inLayout.w * layout.scale,
    h: inLayout.h * layout.scale,
  };
}

export function rectContains(rect: Rect, point: Point): boolean {
  return point.x >= rect.x && point.y >= rect.y && point.x < rect.x + rect.w && point.y < rect.y + rect.h;
}

/** Topmost region under a source-space point (later regions are drawn on top). */
export function hitTestRegions(regions: readonly BlurRegion[], point: Point): BlurRegion | null {
  for (let i = regions.length - 1; i >= 0; i--) {
    const region = regions[i];
    if (region && rectContains(region, point)) return region;
  }
  return null;
}

/** Blur radius in source pixels for a strength value, held inside the allowed range. */
export function blurRadiusForStrength(strength: number): number {
  const safe = Number.isFinite(strength) ? strength : LIMITS.blurStrength.min;
  return Math.round(clamp(safe, LIMITS.blurStrength.min, LIMITS.blurStrength.max));
}

/** Next free "blur-N" id for a list of regions. */
export function nextBlurId(regions: readonly BlurRegion[]): string {
  let highest = 0;
  for (const region of regions) {
    const match = /^blur-(\d+)$/.exec(region.id);
    if (match?.[1]) highest = Math.max(highest, Number(match[1]));
  }
  return `blur-${highest + 1}`;
}
