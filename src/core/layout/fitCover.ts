import type { Rect, Size } from '../geometry';

/**
 * How one image is scaled and centred to completely cover a box (like CSS
 * `object-fit: cover`). Used by the Before / After layout, where the After
 * image must fill the same card as the Before image.
 */
export interface CoverFit {
  /** Box units per content pixel. */
  scale: number;
  /** Position of the content's top-left corner inside the box (zero or negative). */
  offsetX: number;
  offsetY: number;
}

export function coverFit(content: Size, box: Size): CoverFit {
  const scale = Math.max(box.width / content.width, box.height / content.height);
  return {
    scale,
    offsetX: (box.width - content.width * scale) / 2,
    offsetY: (box.height - content.height * scale) / 2,
  };
}

/** The part of the content that stays visible, in content pixels. */
export function coverCrop(content: Size, box: Size): Rect {
  const fit = coverFit(content, box);
  return {
    x: (0 - fit.offsetX) / fit.scale,
    y: (0 - fit.offsetY) / fit.scale,
    w: box.width / fit.scale,
    h: box.height / fit.scale,
  };
}

/** Maps a rectangle from box units to content pixels. */
export function boxRectToContent(rect: Rect, fit: CoverFit): Rect {
  return {
    x: (rect.x - fit.offsetX) / fit.scale,
    y: (rect.y - fit.offsetY) / fit.scale,
    w: rect.w / fit.scale,
    h: rect.h / fit.scale,
  };
}

/** Maps a rectangle from content pixels back to box units. */
export function contentRectToBox(rect: Rect, fit: CoverFit): Rect {
  return {
    x: rect.x * fit.scale + fit.offsetX,
    y: rect.y * fit.scale + fit.offsetY,
    w: rect.w * fit.scale,
    h: rect.h * fit.scale,
  };
}
