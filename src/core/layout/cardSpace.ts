import type { Point, Rect, Size } from '../geometry';
import type { BlurTarget } from '../recipe/schema';
import { coverFit } from './fitCover';
import type { Layout } from './layout';

/**
 * Where one screenshot's pixels sit in the composition: the layout position of
 * its top-left pixel and how many layout units one of its pixels covers. Blur
 * boxes are stored in the pixels of the image they hide, so this is what maps
 * them to the canvas and back, for the main card, the phone card and the After
 * half alike.
 */
export interface CardSpace {
  /** Layout position of the image's top-left pixel. */
  x: number;
  y: number;
  /** Layout units per image pixel. */
  kx: number;
  ky: number;
  /** Pixel size of the image. */
  source: Size;
}

export function primarySpace(layout: Layout): CardSpace {
  return {
    x: layout.image.x,
    y: layout.image.y,
    kx: layout.image.w / layout.source.width,
    ky: layout.image.h / layout.source.height,
    source: layout.source,
  };
}

/**
 * The space of the image a blur box with this target belongs to, or null when
 * that image is not part of the composition (a `secondary` box in a single
 * shot). In Before / After the second image covers the main card, so part of
 * it can lie outside the card.
 */
export function blurSpace(layout: Layout, target: BlurTarget = 'primary'): CardSpace | null {
  const main = primarySpace(layout);
  if (target === 'primary') return main;
  if (!layout.secondary || !layout.secondarySource) return null;

  if (layout.kind === 'before-after') {
    const fit = coverFit(layout.secondarySource, layout.source);
    return {
      x: main.x + fit.offsetX * main.kx,
      y: main.y + fit.offsetY * main.ky,
      kx: fit.scale * main.kx,
      ky: fit.scale * main.ky,
      source: layout.secondarySource,
    };
  }
  return {
    x: layout.secondary.x,
    y: layout.secondary.y,
    kx: layout.secondary.w / layout.secondarySource.width,
    ky: layout.secondary.h / layout.secondarySource.height,
    source: layout.secondarySource,
  };
}

/**
 * Which image a new blur box started at this layout point should hide: the
 * phone card in Desktop + Phone, or the After half (right of the divider) in
 * Before / After. Everywhere else it is the main screenshot.
 */
export function blurTargetAt(layout: Layout, point: Point): BlurTarget {
  if (!layout.secondary || !layout.secondarySource) return 'primary';
  if (layout.kind === 'before-after') {
    return layout.splitX !== null && point.x > layout.image.x + layout.splitX ? 'secondary' : 'primary';
  }
  if (layout.kind !== 'desktop-phone') return 'primary';
  const card = layout.secondary;
  const inside =
    point.x >= card.x && point.y >= card.y && point.x <= card.x + card.w && point.y <= card.y + card.h;
  return inside ? 'secondary' : 'primary';
}

/**
 * The part of the canvas, in layout units, where a blur box with this target
 * can be seen. In Before / After each image only shows on its own side of the
 * divider; in every other layout nothing is cut off, so the result is null.
 */
export function blurVisibleSpan(layout: Layout, target: BlurTarget = 'primary'): { from: number; to: number } | null {
  if (layout.kind !== 'before-after' || layout.splitX === null || !layout.secondarySource) return null;
  const divider = layout.image.x + layout.splitX;
  return target === 'secondary'
    ? { from: divider, to: layout.image.x + layout.image.w }
    : { from: layout.image.x, to: divider };
}

export function spaceRectToLayout(rect: Rect, space: CardSpace): Rect {
  return {
    x: space.x + rect.x * space.kx,
    y: space.y + rect.y * space.ky,
    w: rect.w * space.kx,
    h: rect.h * space.ky,
  };
}

export function spacePointToLayout(point: Point, space: CardSpace): Point {
  return { x: space.x + point.x * space.kx, y: space.y + point.y * space.ky };
}

export function layoutPointToSpace(point: Point, space: CardSpace): Point {
  return { x: (point.x - space.x) / space.kx, y: (point.y - space.y) / space.ky };
}

/**
 * The whole canvas expressed in main-screenshot pixels. Pins and arrows are
 * stored in that space and may sit anywhere inside this rectangle, including
 * over the padding or on the phone card.
 */
export function annotationBounds(layout: Layout): Rect {
  const main = primarySpace(layout);
  return {
    x: -main.x / main.kx,
    y: -main.y / main.ky,
    w: layout.canvas.width / main.kx,
    h: layout.canvas.height / main.ky,
  };
}
