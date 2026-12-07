import { layoutPointToSource, type CardSpace, type Layout, type Point, type Rect } from '../../../core';
import { stageToLayout, type ViewState } from '../../state/viewport';

/** Where a pointer event is on the composition, in 1x layout units. */
export function pointerToLayout(event: PointerEvent, stageEl: HTMLElement, view: ViewState): Point {
  const bounds = stageEl.getBoundingClientRect();
  return stageToLayout(view, {
    x: event.clientX - bounds.left,
    y: event.clientY - bounds.top,
  });
}

/** Where a pointer event is, in pixels of the main screenshot (may lie outside it). */
export function pointerToSource(event: PointerEvent, stageEl: HTMLElement, view: ViewState, layout: Layout): Point {
  return layoutPointToSource(pointerToLayout(event, stageEl, view), layout);
}

/** CSS pixels on screen per pixel of the main screenshot, for turning drag distances into source pixels. */
export function cssPixelsPerSourcePixel(view: ViewState, layout: Layout): Point {
  return {
    x: (layout.image.w / layout.source.width) * view.zoom,
    y: (layout.image.h / layout.source.height) * view.zoom,
  };
}

/** CSS pixels on screen per pixel of the image a card space belongs to. */
export function cssPixelsPerSpacePixel(view: ViewState, space: CardSpace): Point {
  return { x: space.kx * view.zoom, y: space.ky * view.zoom };
}

export function isInsideBounds(point: Point, bounds: Rect): boolean {
  return (
    point.x >= bounds.x &&
    point.y >= bounds.y &&
    point.x <= bounds.x + bounds.w &&
    point.y <= bounds.y + bounds.h
  );
}
