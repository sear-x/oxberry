import { clamp, type Point, type Rect, type Size } from '../geometry';
import { LIMITS, type Annotation, type AnnotationStyle, type ArrowAnnotation } from '../recipe/schema';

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

/** A rectangle snapped to whole pixels and kept inside `bounds`, at least `minSize` on each side. */
export function clampRectToBounds(rect: Rect, bounds: Rect, minSize: number): Rect {
  const w = clamp(Math.round(rect.w), Math.min(minSize, Math.floor(bounds.w)), Math.floor(bounds.w));
  const h = clamp(Math.round(rect.h), Math.min(minSize, Math.floor(bounds.h)), Math.floor(bounds.h));
  const x = clamp(Math.round(rect.x), Math.ceil(bounds.x), Math.floor(bounds.x + bounds.w) - w);
  const y = clamp(Math.round(rect.y), Math.ceil(bounds.y), Math.floor(bounds.y + bounds.h) - h);
  return { x, y, w, h };
}

/** The bend point of an arrow, or null when it is straight. */
export function arrowBend(arrow: Pick<ArrowAnnotation, 'cx' | 'cy'>): Point | null {
  return arrow.cx !== undefined && arrow.cy !== undefined ? { x: arrow.cx, y: arrow.cy } : null;
}

export function clampAnnotationToBounds(note: Annotation, bounds: Rect): Annotation {
  switch (note.kind) {
    case 'callout':
    case 'text':
      return { ...note, ...clampPointToBounds(note, bounds) };
    case 'spotlight':
      return { ...note, ...clampRectToBounds(note, bounds, LIMITS.spotlightMinSize) };
    case 'arrow': {
      const tail = clampPointToBounds({ x: note.x1, y: note.y1 }, bounds);
      const head = clampPointToBounds({ x: note.x2, y: note.y2 }, bounds);
      const bend = arrowBend(note);
      const mid = bend ? clampPointToBounds(bend, bounds) : null;
      return { ...note, x1: tail.x, y1: tail.y, x2: head.x, y2: head.y, ...(mid ? { cx: mid.x, cy: mid.y } : {}) };
    }
  }
}

/**
 * Moves an annotation by a delta, keeping it inside `bounds`. An arrow keeps
 * its length, direction and bend, and a spotlight its size: the delta is
 * shortened instead of deforming them.
 */
export function moveAnnotationWithin(note: Annotation, dx: number, dy: number, bounds: Rect): Annotation {
  switch (note.kind) {
    case 'callout':
    case 'text':
      return { ...note, ...clampPointToBounds({ x: note.x + dx, y: note.y + dy }, bounds) };
    case 'spotlight':
      return {
        ...note,
        ...clampRectToBounds({ x: note.x + dx, y: note.y + dy, w: note.w, h: note.h }, bounds, LIMITS.spotlightMinSize),
      };
    case 'arrow': {
      const bend = arrowBend(note);
      const xs = [note.x1, note.x2, ...(bend ? [bend.x] : [])];
      const ys = [note.y1, note.y2, ...(bend ? [bend.y] : [])];
      const moveX = Math.round(
        clamp(dx, Math.ceil(bounds.x) - Math.min(...xs), Math.floor(bounds.x + bounds.w) - Math.max(...xs)),
      );
      const moveY = Math.round(
        clamp(dy, Math.ceil(bounds.y) - Math.min(...ys), Math.floor(bounds.y + bounds.h) - Math.max(...ys)),
      );
      return {
        ...note,
        x1: note.x1 + moveX,
        y1: note.y1 + moveY,
        x2: note.x2 + moveX,
        y2: note.y2 + moveY,
        ...(bend ? { cx: bend.x + moveX, cy: bend.y + moveY } : {}),
      };
    }
  }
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

/**
 * The colour and size an annotation is drawn with: its own, else the
 * recipe-wide fallback. A spotlight has neither, so it gets the fallback.
 */
export function resolveNoteStyle(note: Annotation, fallback: AnnotationStyle): AnnotationStyle {
  if (note.kind === 'spotlight') return { color: fallback.color, size: fallback.size };
  return { color: note.color ?? fallback.color, size: note.size ?? fallback.size };
}

/** The curated annotation colours offered by the studio. Any hex colour is still valid in a recipe. */
export const NOTE_PALETTE = [
  { id: 'coral', label: 'Coral', color: '#ff4d4f' },
  { id: 'blue', label: 'Electric Blue', color: '#3b82f6' },
  { id: 'emerald', label: 'Emerald', color: '#10b981' },
  { id: 'violet', label: 'Violet', color: '#8b5cf6' },
  { id: 'charcoal', label: 'Charcoal', color: '#18181b' },
  { id: 'white', label: 'White', color: '#ffffff' },
] as const;

/**
 * Proportions of an arrow, as multiples of the annotation size. The arrow is a
 * single round-capped line with an open chevron at the head, so it reads as a
 * drawn stroke rather than a solid wedge.
 */
const ARROW = {
  /** Line width, and its floor in pixels so the smallest sizes are not hair-thin. */
  stroke: 0.22,
  strokeMin: 2,
  /** Chevron length from tip to barbs, and the most of a short arrow it may take up. */
  headLength: 1.15,
  headMaxShare: 0.5,
  /** Half-width of the chevron at the barbs, as a share of its length. */
  headHalf: 0.62,
} as const;

/** Straight-line distance from tail to head. */
export function arrowLength(arrow: Pick<ArrowAnnotation, 'x1' | 'y1' | 'x2' | 'y2'>): number {
  return Math.hypot(arrow.x2 - arrow.x1, arrow.y2 - arrow.y1);
}

export interface ArrowShape {
  tail: Point;
  tip: Point;
  /** Control point of the quadratic curve from tail to tip, or null for a straight line. */
  control: Point | null;
  /** Line width of the shaft and the chevron. */
  width: number;
  /** The two ends of the open chevron; each is joined to the tip by a line. */
  barbs: readonly [Point, Point];
}

/**
 * The strokes that make an arrow. `bend` is a point the shaft passes through
 * at its middle (null for a straight arrow). `size` is the annotation size;
 * the line width and chevron scale from it, and the chevron shrinks on very
 * short arrows. The chevron follows the direction the shaft arrives from, so
 * it stays aligned on a curve. Returns null for a zero-length arrow.
 */
export function arrowShape(tail: Point, head: Point, bend: Point | null, size: number): ArrowShape | null {
  const length = Math.hypot(head.x - tail.x, head.y - tail.y);
  if (!(length > 0)) return null;

  // A quadratic curve through `bend` at its midpoint has this control point.
  let control: Point | null = bend
    ? { x: 2 * bend.x - (tail.x + head.x) / 2, y: 2 * bend.y - (tail.y + head.y) / 2 }
    : null;
  // Direction the shaft arrives at the tip from.
  let dx = head.x - (control ? control.x : tail.x);
  let dy = head.y - (control ? control.y : tail.y);
  let reach = Math.hypot(dx, dy);
  if (!(reach > 0)) {
    control = null;
    dx = head.x - tail.x;
    dy = head.y - tail.y;
    reach = length;
  }
  const ux = dx / reach;
  const uy = dy / reach;
  const nx = -uy;
  const ny = ux;

  const headLength = Math.min(size * ARROW.headLength, length * ARROW.headMaxShare);
  const half = headLength * ARROW.headHalf;
  const backX = head.x - ux * headLength;
  const backY = head.y - uy * headLength;

  return {
    tail: { x: tail.x, y: tail.y },
    tip: { x: head.x, y: head.y },
    control,
    width: Math.max(size * ARROW.stroke, ARROW.strokeMin),
    barbs: [
      { x: backX + nx * half, y: backY + ny * half },
      { x: backX - nx * half, y: backY - ny * half },
    ],
  };
}

/** The point halfway along an arrow's shaft: its bend point, or the middle of a straight one. */
export function arrowMidpoint(arrow: ArrowAnnotation): Point {
  return arrowBend(arrow) ?? { x: (arrow.x1 + arrow.x2) / 2, y: (arrow.y1 + arrow.y2) / 2 };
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

/** The ink (pin number) that stays readable on top of a fill colour. */
export function contrastInk(hex: string): string {
  return luminance(hex) > 0.45 ? INK_DARK : INK_LIGHT;
}

/** Below this a text colour disappears into a dark backing; above the other, into a light one. */
const UNREADABLE = { onDark: 0.12, onLight: 0.55 } as const;

/**
 * The colour a text label should be written in on its backing: its own colour
 * when that reads, else the ink that contrasts with the backing. Dark text on
 * a dark pill (or white on a light one) would be invisible. Bare text keeps
 * its colour: what is behind it is the screenshot, which only the eye can judge.
 */
export function readableTextColor(color: string, pill: 'dark' | 'light' | null | undefined): string {
  if (pill === 'dark') return luminance(color) < UNREADABLE.onDark ? INK_LIGHT : color;
  if (pill === 'light') return luminance(color) > UNREADABLE.onLight ? INK_DARK : color;
  return color;
}
