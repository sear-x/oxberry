import type { Size } from '../../core';

/** Whole-number densities the stage preview may be rendered at. */
const STEPS = [1, 2, 3, 4, 6, 8] as const;

/** Limits that keep a zoomed-in preview inside what every browser allocates comfortably. */
export const PREVIEW_MAX_SIDE = 8192;
export const PREVIEW_MAX_PIXELS = 16_000_000;

function fits(canvas: Size, scale: number): boolean {
  const width = canvas.width * scale;
  const height = canvas.height * scale;
  return width <= PREVIEW_MAX_SIDE && height <= PREVIEW_MAX_SIDE && width * height <= PREVIEW_MAX_PIXELS;
}

/**
 * The density (rendered pixels per layout unit) to draw the stage preview at.
 *
 * `wanted` is how many device pixels one layout unit covers on screen right
 * now (zoom times devicePixelRatio). While that is no more than the export
 * scale the export render is sharp enough and is reused. Past it, the preview
 * is rendered at the next step up so a zoomed-in shot shows real detail
 * instead of a stretched bitmap, as far as the memory limits allow.
 */
export function pickPreviewScale(wanted: number, outputScale: number, canvas: Size): number {
  // A hair of tolerance so 100% zoom on a 2x display with a 2x export stays on the export render.
  if (!(wanted > outputScale * 1.02)) return outputScale;
  let chosen = outputScale;
  for (const step of STEPS) {
    if (step <= outputScale) continue;
    if (!fits(canvas, step)) break;
    chosen = step;
    if (step >= wanted) break;
  }
  return chosen;
}
