import { numberOutlines } from '../annotations/digits';
import { arrowBend, arrowShape, calloutNumber, contrastInk, resolveNoteStyle } from '../annotations/geometry';
import type { Point } from '../geometry';
import type { Layout } from '../layout/layout';
import type { OxberryRecipe } from '../recipe/schema';
import { clearShadow } from './paths';
import { drawLabel, LABEL } from './text';
import type { Canvas2DLike } from './types';

const SHADOW_COLOR = 'rgba(0, 0, 0, 0.28)';
const FULL_CIRCLE = Math.PI * 2;

/**
 * Proportions of a pin and an arrow, as fractions of the annotation size.
 * Both are flat shapes in one colour. There is no outline and no rim: a soft
 * drop shadow alone lifts them off the screenshot.
 */
export const NOTE_PROPORTIONS = {
  /** Digit height, and the widest a number may be before its digits shrink to fit the disc. */
  digitHeight: 0.98,
  digitMaxWidth: 1.25,
  shadowBlur: 0.6,
  shadowOffset: 0.14,
} as const;

function setShadow(ctx: Canvas2DLike, size: number): void {
  ctx.shadowColor = SHADOW_COLOR;
  ctx.shadowBlur = size * NOTE_PROPORTIONS.shadowBlur;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = size * NOTE_PROPORTIONS.shadowOffset;
}

/**
 * An arrow: one round-capped line (straight, or curved through its bend
 * point) ending in an open chevron. Shaft and chevron are a single path
 * stroked once, so they share one soft shadow and never double up.
 */
function drawArrow(
  ctx: Canvas2DLike,
  tail: Point,
  head: Point,
  bend: Point | null,
  size: number,
  color: string,
): void {
  const shape = arrowShape(tail, head, bend, size);
  if (!shape) return;
  const [left, right] = shape.barbs;

  ctx.beginPath();
  ctx.moveTo(shape.tail.x, shape.tail.y);
  if (shape.control) ctx.quadraticCurveTo(shape.control.x, shape.control.y, shape.tip.x, shape.tip.y);
  else ctx.lineTo(shape.tip.x, shape.tip.y);
  ctx.moveTo(left.x, left.y);
  ctx.lineTo(shape.tip.x, shape.tip.y);
  ctx.lineTo(right.x, right.y);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = shape.width;
  ctx.strokeStyle = color;
  setShadow(ctx, size);
  ctx.stroke();
  clearShadow(ctx);
}

/** A numbered pin: one flat disc in the annotation colour with a bold number, and nothing around it. */
function drawPin(ctx: Canvas2DLike, centre: Point, size: number, value: number, color: string): void {
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, size, 0, FULL_CIRCLE);
  setShadow(ctx, size);
  ctx.fillStyle = color;
  ctx.fill();
  clearShadow(ctx);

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
  ctx.fillStyle = contrastInk(color);
  ctx.fill();
}

/**
 * Draws every arrow, pin and text label on top of the finished composition,
 * in list order (later ones on top). Positions are in main-screenshot pixels
 * and may lie anywhere on the canvas; sizes scale with the output, so a 2x
 * export is as crisp as 1x. Each annotation uses its own colour and size when
 * it has them. Spotlights are not drawn here: they dim the cards underneath
 * (see drawSpotlights).
 */
export function drawAnnotations(ctx: Canvas2DLike, recipe: OxberryRecipe, layout: Layout): void {
  if (!recipe.annotations.some((note) => note.kind !== 'spotlight')) return;

  // Output pixels per source pixel of the main screenshot.
  const kx = (layout.image.w / layout.source.width) * layout.scale;
  const ky = (layout.image.h / layout.source.height) * layout.scale;
  const toOutput = (x: number, y: number): Point => ({
    x: layout.image.x * layout.scale + x * kx,
    y: layout.image.y * layout.scale + y * ky,
  });

  ctx.save();
  for (const note of recipe.annotations) {
    if (note.kind === 'spotlight') continue;
    const style = resolveNoteStyle(note, recipe.annotationStyle);
    const size = style.size * Math.min(kx, ky);
    switch (note.kind) {
      case 'arrow': {
        const bend = arrowBend(note);
        drawArrow(
          ctx,
          toOutput(note.x1, note.y1),
          toOutput(note.x2, note.y2),
          bend ? toOutput(bend.x, bend.y) : null,
          size,
          style.color,
        );
        break;
      }
      case 'callout':
        drawPin(ctx, toOutput(note.x, note.y), size, calloutNumber(recipe.annotations, note.id) ?? 0, style.color);
        break;
      case 'text': {
        const at = toOutput(note.x, note.y);
        drawLabel(ctx, note.text, at.x, at.y, size * LABEL.fontPerSize, style.color, note.pill);
        break;
      }
    }
  }
  ctx.restore();
}
