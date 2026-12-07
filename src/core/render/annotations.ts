import { numberOutlines } from '../annotations/digits';
import { arrowPolygon, calloutNumber, contrastInk, resolveNoteStyle } from '../annotations/geometry';
import type { Point } from '../geometry';
import type { Layout } from '../layout/layout';
import type { OxberryRecipe } from '../recipe/schema';
import type { Canvas2DLike } from './types';

const SHADOW_COLOR = 'rgba(0, 0, 0, 0.3)';
const FULL_CIRCLE = Math.PI * 2;

/**
 * Proportions of a pin and an arrow, as fractions of the annotation size.
 * The outline and ring are hairlines: just enough contrast to lift the shape
 * off a busy screenshot, while the soft shadow does the rest.
 */
export const NOTE_PROPORTIONS = {
  /** Width of the contrasting rim around a pin's disc. */
  ring: 0.075,
  /** Width of the contrasting outline around an arrow. */
  outline: 0.06,
  /** Width of the same-colour stroke that rounds an arrow's tip and barbs. */
  arrowSoften: 0.05,
  /** Digit height, and the widest a number may be before its digits shrink to fit the disc. */
  digitHeight: 1,
  digitMaxWidth: 1.3,
  shadowBlur: 0.7,
  shadowOffset: 0.16,
} as const;

function tracePolygon(ctx: Canvas2DLike, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.closePath();
}

function setShadow(ctx: Canvas2DLike, size: number): void {
  ctx.shadowColor = SHADOW_COLOR;
  ctx.shadowBlur = size * NOTE_PROPORTIONS.shadowBlur;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = size * NOTE_PROPORTIONS.shadowOffset;
}

function clearShadow(ctx: Canvas2DLike): void {
  ctx.shadowColor = 'rgba(0, 0, 0, 0)';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

/**
 * A solid arrow, in three layers: the whole shape in the ink colour (it casts
 * the soft shadow), a hairline ink outline, then the fill on top with a thin
 * rounded edge so the tip and barbs are crisp without being needle-sharp.
 */
function drawArrow(ctx: Canvas2DLike, tail: Point, head: Point, size: number, color: string, ink: string): void {
  const outline = arrowPolygon(tail, head, size);
  if (outline.length === 0) return;
  ctx.lineJoin = 'round';

  tracePolygon(ctx, outline);
  setShadow(ctx, size);
  ctx.fillStyle = ink;
  ctx.fill();
  clearShadow(ctx);
  // The stroke is centred on the edge, so half of it hides under the fill.
  ctx.lineWidth = size * NOTE_PROPORTIONS.outline * 2;
  ctx.strokeStyle = ink;
  ctx.stroke();

  tracePolygon(ctx, outline);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = size * NOTE_PROPORTIONS.arrowSoften;
  ctx.strokeStyle = color;
  ctx.stroke();
}

/** A numbered pin: thin rim in the ink colour, disc in the annotation colour, bold filled number. */
function drawPin(ctx: Canvas2DLike, centre: Point, size: number, value: number, color: string, ink: string): void {
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, size, 0, FULL_CIRCLE);
  setShadow(ctx, size);
  ctx.fillStyle = ink;
  ctx.fill();
  clearShadow(ctx);

  ctx.beginPath();
  ctx.arc(centre.x, centre.y, size * (1 - NOTE_PROPORTIONS.ring), 0, FULL_CIRCLE);
  ctx.fillStyle = color;
  ctx.fill();

  const number = numberOutlines(value);
  // Long numbers shrink so they always sit inside the disc.
  const height = size * Math.min(NOTE_PROPORTIONS.digitHeight, NOTE_PROPORTIONS.digitMaxWidth / number.width);
  // One path for the whole number: counters are cut out by the non-zero fill rule.
  ctx.beginPath();
  for (const polygon of number.polygons) {
    polygon.forEach((point, index) => {
      const x = centre.x + point.x * height;
      const y = centre.y + point.y * height;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }
  ctx.fillStyle = ink;
  ctx.fill();
}

/**
 * Draws every pin and arrow on top of the finished composition, in list order
 * (later ones on top). Positions are in main-screenshot pixels and may lie
 * anywhere on the canvas; sizes scale with the output, so a 2x export is as
 * crisp as 1x. Each annotation uses its own colour and size when it has them.
 */
export function drawAnnotations(ctx: Canvas2DLike, recipe: OxberryRecipe, layout: Layout): void {
  if (recipe.annotations.length === 0) return;

  // Output pixels per source pixel of the main screenshot.
  const kx = (layout.image.w / layout.source.width) * layout.scale;
  const ky = (layout.image.h / layout.source.height) * layout.scale;
  const toOutput = (x: number, y: number): Point => ({
    x: layout.image.x * layout.scale + x * kx,
    y: layout.image.y * layout.scale + y * ky,
  });

  ctx.save();
  for (const note of recipe.annotations) {
    const style = resolveNoteStyle(note, recipe.annotationStyle);
    const size = style.size * Math.min(kx, ky);
    const ink = contrastInk(style.color);
    if (note.kind === 'arrow') {
      drawArrow(ctx, toOutput(note.x1, note.y1), toOutput(note.x2, note.y2), size, style.color, ink);
    } else {
      const value = calloutNumber(recipe.annotations, note.id) ?? 0;
      drawPin(ctx, toOutput(note.x, note.y), size, value, style.color, ink);
    }
  }
  ctx.restore();
}
