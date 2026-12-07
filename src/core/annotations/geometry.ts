import { clamp, type Point, type Rect, type Size } from '../geometry';
import type { Annotation, AnnotationStyle, ArrowAnnotation } from '../recipe/schema';

/** Next free "note-N" id for a list of annotations. */
export function nextAnnotationId(annotations: readonly Annotation[]): string {
  let highest = 0;
  for (const note of annotations) {
    const match = /^note-(\d+)$/.exec(note.id);
    if (match?.[1]) highest = Math.max(highest, Number(match[1]));
  }
  return `note-${highest + 1}`;
}

/**
 * The number shown on a callout pin: its position among the callouts, starting
 * at 1. Numbers are never stored, so deleting a pin closes the gap. Returns
 * null when the id is not a callout.
 */
export function calloutNumber(annotations: readonly Annotation[], id: string): number | null {
  let count = 0;
  for (const note of annotations) {
    if (note.kind !== 'callout') continue;
    count += 1;
    if (note.id === id) return count;
  }
  return null;
}

/** The rectangle covering exactly one image, in its own pixels. */
function sourceBounds(source: Size): Rect {
  return { x: 0, y: 0, w: source.width, h: source.height };
}

/**
 * Snaps a point to whole pixels inside `bounds`. The bounds are in the same
 * main-screenshot pixel space as the point; for the whole composition use
 * `annotationBounds(layout)`.
 */
export function clampPointToBounds(point: Point, bounds: Rect): Point {
  return {
    x: clamp(Math.round(point.x), Math.ceil(bounds.x), Math.floor(bounds.x + bounds.w)),
    y: clamp(Math.round(point.y), Math.ceil(bounds.y), Math.floor(bounds.y + bounds.h)),
  };
}

export function clampAnnotationToBounds(note: Annotation, bounds: Rect): Annotation {
  if (note.kind === 'callout') {
    return { ...note, ...clampPointToBounds(note, bounds) };
  }
  const tail = clampPointToBounds({ x: note.x1, y: note.y1 }, bounds);
  const head = clampPointToBounds({ x: note.x2, y: note.y2 }, bounds);
  return { ...note, x1: tail.x, y1: tail.y, x2: head.x, y2: head.y };
}

/**
 * Moves an annotation by a delta, keeping it inside `bounds`. An arrow keeps
 * its length and direction: the delta is shortened instead of bending it.
 */
export function moveAnnotationWithin(note: Annotation, dx: number, dy: number, bounds: Rect): Annotation {
  if (note.kind === 'callout') {
    return { ...note, ...clampPointToBounds({ x: note.x + dx, y: note.y + dy }, bounds) };
  }
  const minX = Math.min(note.x1, note.x2);
  const maxX = Math.max(note.x1, note.x2);
  const minY = Math.min(note.y1, note.y2);
  const maxY = Math.max(note.y1, note.y2);
  const moveX = Math.round(clamp(dx, Math.ceil(bounds.x) - minX, Math.floor(bounds.x + bounds.w) - maxX));
  const moveY = Math.round(clamp(dy, Math.ceil(bounds.y) - minY, Math.floor(bounds.y + bounds.h) - maxY));
  return { ...note, x1: note.x1 + moveX, y1: note.y1 + moveY, x2: note.x2 + moveX, y2: note.y2 + moveY };
}

/* The same three, limited to the main screenshot itself. */

export function clampPointToSource(point: Point, source: Size): Point {
  return clampPointToBounds(point, sourceBounds(source));
}

export function clampAnnotationToSource(note: Annotation, source: Size): Annotation {
  return clampAnnotationToBounds(note, sourceBounds(source));
}

export function moveAnnotation(note: Annotation, dx: number, dy: number, source: Size): Annotation {
  return moveAnnotationWithin(note, dx, dy, sourceBounds(source));
}

/** The colour and size an annotation is drawn with: its own, else the recipe-wide fallback. */
export function resolveNoteStyle(note: Annotation, fallback: AnnotationStyle): AnnotationStyle {
  return { color: note.color ?? fallback.color, size: note.size ?? fallback.size };
}

/**
 * Proportions of an arrow. Lengths are multiples of the annotation size unless
 * noted. The head is a swept-back chevron: its barbs sit further from the tip
 * than the point where the shaft joins it, which leaves a notch on each side.
 */
const ARROW = {
  /** Head length from tip to barbs, and the most of a short arrow it may take up. */
  headLength: 1.8,
  headMaxShare: 0.62,
  /** Half-width at the barbs, as a share of the head length. */
  headHalf: 0.52,
  /** How far the shaft joins ahead of the barbs, as a share of the head length. */
  notch: 0.2,
  /** Half-width of the shaft where it meets the head, and the most of the head's half-width it may take. */
  shaftHalf: 0.28,
  shaftMaxShare: 0.5,
  /** Floor for the shaft half-width in pixels, so the smallest sizes are not hair-thin. */
  shaftMinHalf: 2.5,
  /** Half-width of the tail as a share of the shaft's half-width at the head. */
  tailTaper: 0.5,
} as const;

export function arrowLength(arrow: Pick<ArrowAnnotation, 'x1' | 'y1' | 'x2' | 'y2'>): number {
  return Math.hypot(arrow.x2 - arrow.x1, arrow.y2 - arrow.y1);
}

/**
 * Outline of a solid arrow as seven points: along one side of the shaft, out
 * to the barb, the tip, and back down the other side. `size` is the annotation
 * size; the shaft and head scale from it, and the head shrinks on very short
 * arrows so it never swallows the shaft. The shaft tapers gently from the tail
 * to its full width where it joins the notched head.
 * Returns an empty list for a zero-length arrow.
 */
export function arrowPolygon(tail: Point, head: Point, size: number): Point[] {
  const length = Math.hypot(head.x - tail.x, head.y - tail.y);
  if (!(length > 0)) return [];
  // Unit vector along the arrow and its left-hand normal.
  const ux = (head.x - tail.x) / length;
  const uy = (head.y - tail.y) / length;
  const nx = -uy;
  const ny = ux;

  const headLength = Math.min(size * ARROW.headLength, length * ARROW.headMaxShare);
  const headHalf = headLength * ARROW.headHalf;
  const shaftHalf = Math.min(Math.max(size * ARROW.shaftHalf, ARROW.shaftMinHalf), headHalf * ARROW.shaftMaxShare);
  const tailHalf = shaftHalf * ARROW.tailTaper;
  // The barbs sit a full head length behind the tip; the shaft joins a little ahead of them.
  const barbX = head.x - ux * headLength;
  const barbY = head.y - uy * headLength;
  const neckBack = headLength * (1 - ARROW.notch);
  const neckX = head.x - ux * neckBack;
  const neckY = head.y - uy * neckBack;

  return [
    { x: tail.x + nx * tailHalf, y: tail.y + ny * tailHalf },
    { x: neckX + nx * shaftHalf, y: neckY + ny * shaftHalf },
    { x: barbX + nx * headHalf, y: barbY + ny * headHalf },
    { x: head.x, y: head.y },
    { x: barbX - nx * headHalf, y: barbY - ny * headHalf },
    { x: neckX - nx * shaftHalf, y: neckY - ny * shaftHalf },
    { x: tail.x - nx * tailHalf, y: tail.y - ny * tailHalf },
  ];
}

/** Relative luminance (0 dark to 1 light) of a 6-digit hex colour. */
export function luminance(hex: string): number {
  const channel = (index: number) => {
    const value = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    if (!Number.isFinite(value)) return 0;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export const INK_DARK = '#0e1014';
export const INK_LIGHT = '#ffffff';

/** The ink (pin number, outline) that stays readable on top of a fill colour. */
export function contrastInk(hex: string): string {
  return luminance(hex) > 0.45 ? INK_DARK : INK_LIGHT;
}
