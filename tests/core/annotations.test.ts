import { describe, expect, it } from 'vitest';
import {
  arrowBend,
  arrowLength,
  arrowMidpoint,
  arrowShape,
  calloutNumber,
  clampAnnotationToBounds,
  clampRectToBounds,
  NOTE_PALETTE,
  clampAnnotationToSource,
  clampPointToBounds,
  clampPointToSource,
  contrastInk,
  createDefaultRecipe,
  fitRecipeToSources,
  INK_DARK,
  INK_LIGHT,
  luminance,
  moveAnnotation,
  moveAnnotationWithin,
  nextAnnotationId,
  readableTextColor,
  numberOutlines,
  resolveNoteStyle,
  type Annotation,
  type ArrowAnnotation,
  type CalloutAnnotation,
  type SpotlightAnnotation,
  type TextAnnotation,
} from '../../src/core';

const source = { width: 1000, height: 600 };

const pin = (id: string, x = 10, y = 10): CalloutAnnotation => ({ id, kind: 'callout', x, y });
const arrow = (id: string, x1 = 0, y1 = 0, x2 = 100, y2 = 0): ArrowAnnotation => ({
  id,
  kind: 'arrow',
  x1,
  y1,
  x2,
  y2,
});

describe('annotation ids and numbering', () => {
  it('hands out the next free note id', () => {
    expect(nextAnnotationId([])).toBe('note-1');
    expect(nextAnnotationId([pin('note-1'), arrow('note-7'), pin('custom')])).toBe('note-8');
  });

  it('numbers pins by their order, skipping arrows', () => {
    const list: Annotation[] = [pin('a'), arrow('b'), pin('c'), pin('d')];
    expect(calloutNumber(list, 'a')).toBe(1);
    expect(calloutNumber(list, 'c')).toBe(2);
    expect(calloutNumber(list, 'd')).toBe(3);
    expect(calloutNumber(list, 'b')).toBeNull();
    expect(calloutNumber(list, 'missing')).toBeNull();
  });

  it('closes the gap when a pin is deleted', () => {
    const list: Annotation[] = [pin('a'), pin('b'), pin('c')];
    const without = list.filter((note) => note.id !== 'b');
    expect(calloutNumber(without, 'c')).toBe(2);
  });
});

describe('keeping annotations inside the image', () => {
  it('snaps points to whole pixels inside the source', () => {
    expect(clampPointToSource({ x: 10.6, y: -5 }, source)).toEqual({ x: 11, y: 0 });
    expect(clampPointToSource({ x: 5000, y: 5000 }, source)).toEqual({ x: 1000, y: 600 });
  });

  it('clamps both kinds', () => {
    expect(clampAnnotationToSource(pin('a', -20, 700), source)).toEqual(pin('a', 0, 600));
    expect(clampAnnotationToSource(arrow('b', -5, 10, 2000, 20), source)).toEqual(arrow('b', 0, 10, 1000, 20));
  });

  it('moves a pin and stops at the edge', () => {
    expect(moveAnnotation(pin('a', 100, 100), 25, -40, source)).toEqual(pin('a', 125, 60));
    expect(moveAnnotation(pin('a', 100, 100), -500, 9000, source)).toEqual(pin('a', 0, 600));
  });

  it('moves an arrow without changing its shape', () => {
    const start = arrow('b', 100, 100, 300, 200);
    const moved = moveAnnotation(start, 50, 20, source) as ArrowAnnotation;
    expect(moved).toEqual(arrow('b', 150, 120, 350, 220));

    // Pushed far past the corner: it stops at the edge, same length and direction.
    const pushed = moveAnnotation(start, 5000, 5000, source) as ArrowAnnotation;
    expect(pushed).toEqual(arrow('b', 800, 500, 1000, 600));
    expect(arrowLength(pushed)).toBeCloseTo(arrowLength(start));
  });

  it('keeps pins and arrows anywhere inside wider bounds, such as the whole canvas', () => {
    const canvas = { x: -64, y: -64, w: 1500, h: 728 };
    expect(clampPointToBounds({ x: -200, y: 700 }, canvas)).toEqual({ x: -64, y: 664 });
    expect(clampAnnotationToBounds(arrow('b', 900, 300, 1300, 300), canvas)).toEqual(arrow('b', 900, 300, 1300, 300));
    expect(moveAnnotationWithin(pin('a', 100, 100), 5000, -5000, canvas)).toEqual(pin('a', 1436, -64));
    // An arrow reaching onto the phone card keeps its shape when pushed to the edge.
    const pushed = moveAnnotationWithin(arrow('b', 900, 300, 1300, 300), 5000, 0, canvas) as ArrowAnnotation;
    expect(pushed).toEqual(arrow('b', 1036, 300, 1436, 300));
  });

  it('uses the own colour and size of an annotation, else the fallback', () => {
    const fallback = { color: '#4c8dff', size: 14 };
    expect(resolveNoteStyle(pin('a'), fallback)).toEqual(fallback);
    expect(resolveNoteStyle({ ...pin('a'), color: '#e5484d' }, fallback)).toEqual({ color: '#e5484d', size: 14 });
    expect(resolveNoteStyle({ ...arrow('b'), size: 30 }, fallback)).toEqual({ color: '#4c8dff', size: 30 });
  });

  it('fitRecipeToSources stamps real sizes and pulls everything inside', () => {
    const recipe = {
      ...createDefaultRecipe({ name: 'old.png', width: 4000, height: 3000 }),
      secondary: { name: 'stale.png', width: 1, height: 1 },
      blurs: [{ id: 'blur-1', x: 3000, y: 2000, w: 500, h: 500, strength: 20 }],
      annotations: [pin('a', 3500, 2500), arrow('b', 0, 0, 3900, 100)],
    };
    const fitted = fitRecipeToSources(recipe, { name: 'new.png', ...source }, null);
    expect(fitted.source).toEqual({ name: 'new.png', width: 1000, height: 600 });
    expect(fitted.secondary).toBeNull();
    expect(fitted.blurs[0]).toMatchObject({ x: 500, y: 100, w: 500, h: 500 });
    // Pins and arrows may sit anywhere on the canvas: the image plus 64px of padding all round.
    expect(fitted.annotations).toEqual([pin('a', 1064, 664), arrow('b', 0, 0, 1064, 100)]);

    const withPhone = fitRecipeToSources(recipe, { name: 'new.png', ...source }, {
      name: 'phone.png',
      width: 390,
      height: 844,
    });
    expect(withPhone.secondary).toEqual({ name: 'phone.png', width: 390, height: 844 });
  });
});

describe('arrowShape', () => {
  it('runs straight from tail to tip with a line width that follows the size', () => {
    const shape = arrowShape({ x: 0, y: 0 }, { x: 200, y: 0 }, null, 20)!;
    expect(shape.tail).toEqual({ x: 0, y: 0 });
    expect(shape.tip).toEqual({ x: 200, y: 0 });
    expect(shape.control).toBeNull();
    // A slim stroke, not a wedge: under a quarter of the size.
    expect(shape.width).toBeCloseTo(4.4);
    expect(shape.width).toBeLessThan(20 / 4);
  });

  it('never lets the line get hair-thin', () => {
    expect(arrowShape({ x: 0, y: 0 }, { x: 200, y: 0 }, null, 8)!.width).toBeGreaterThanOrEqual(2);
  });

  it('opens a symmetric chevron behind the tip', () => {
    const shape = arrowShape({ x: 0, y: 0 }, { x: 200, y: 0 }, null, 20)!;
    const [left, right] = shape.barbs;
    expect(left.x).toBeCloseTo(right.x);
    expect(left.y).toBeCloseTo(-right.y);
    expect(left.x).toBeCloseTo(200 - 23);
    expect(Math.abs(left.y)).toBeGreaterThan(shape.width);
  });

  it('shrinks the chevron on a short arrow so the shaft survives', () => {
    const shape = arrowShape({ x: 0, y: 0 }, { x: 10, y: 0 }, null, 20)!;
    expect(shape.barbs[0].x).toBeCloseTo(5);
  });

  it('curves through the bend point and aims the chevron along the curve', () => {
    const tail = { x: 0, y: 0 };
    const head = { x: 200, y: 0 };
    const bend = { x: 100, y: 60 };
    const shape = arrowShape(tail, head, bend, 20)!;
    const control = shape.control!;
    // The quadratic curve passes through the bend at its midpoint.
    expect(0.25 * tail.x + 0.5 * control.x + 0.25 * head.x).toBeCloseTo(bend.x);
    expect(0.25 * tail.y + 0.5 * control.y + 0.25 * head.y).toBeCloseTo(bend.y);
    // The shaft arrives climbing back up, so the chevron is no longer symmetric about the x axis.
    const [left, right] = shape.barbs;
    expect(left.y + right.y).toBeGreaterThan(1);
    // Both barbs are still the same distance from the tip.
    expect(Math.hypot(left.x - 200, left.y)).toBeCloseTo(Math.hypot(right.x - 200, right.y));
  });

  it('works at any angle and gives nothing for a zero-length arrow', () => {
    const shape = arrowShape({ x: 50, y: 50 }, { x: 50, y: 250 }, null, 10)!;
    expect(shape.tip).toEqual({ x: 50, y: 250 });
    expect(shape.barbs[0].x).not.toBeCloseTo(shape.barbs[1].x);
    expect(arrowShape({ x: 5, y: 5 }, { x: 5, y: 5 }, null, 10)).toBeNull();
  });

  it('reports the middle of the shaft: the bend, or halfway along a straight arrow', () => {
    expect(arrowMidpoint(arrow('a', 0, 0, 100, 40))).toEqual({ x: 50, y: 20 });
    expect(arrowMidpoint({ ...arrow('a', 0, 0, 100, 40), cx: 30, cy: 70 })).toEqual({ x: 30, y: 70 });
    expect(arrowBend(arrow('a'))).toBeNull();
  });
});

describe('bent arrows, text labels and spotlights', () => {
  const label = (id: string, x: number, y: number): TextAnnotation => ({ id, kind: 'text', x, y, text: 'Hi' });
  const spot = (id: string, x: number, y: number, w: number, h: number): SpotlightAnnotation => ({
    id,
    kind: 'spotlight',
    x,
    y,
    w,
    h,
  });

  it('moves a bent arrow as one piece, bend included', () => {
    const bent: ArrowAnnotation = { ...arrow('b', 100, 100, 300, 100), cx: 200, cy: 40 };
    expect(moveAnnotation(bent, 50, 20, source)).toEqual({ ...arrow('b', 150, 120, 350, 120), cx: 250, cy: 60 });
    // The bend sticks out the top, so it is what stops the move at the top edge.
    const pushed = moveAnnotation(bent, 0, -500, source) as ArrowAnnotation;
    expect(pushed.cy).toBe(0);
    expect(pushed.y1).toBe(60);
  });

  it('clamps the bend point with the ends', () => {
    const wild: ArrowAnnotation = { ...arrow('b', 10, 10, 50, 50), cx: -400, cy: 9000 };
    expect(clampAnnotationToSource(wild, source)).toEqual({ ...arrow('b', 10, 10, 50, 50), cx: 0, cy: 600 });
  });

  it('moves and clamps a text label by its corner', () => {
    expect(moveAnnotation(label('t', 100, 100), 25, -40, source)).toEqual(label('t', 125, 60));
    expect(clampAnnotationToSource(label('t', -5, 9000), source)).toEqual(label('t', 0, 600));
  });

  it('keeps a spotlight its size when moved to the edge, and inside the bounds when clamped', () => {
    expect(moveAnnotation(spot('s', 100, 100, 200, 80), 5000, 5000, source)).toEqual(spot('s', 800, 520, 200, 80));
    expect(clampAnnotationToSource(spot('s', -50, -50, 4000, 2), source)).toEqual(spot('s', 0, 0, 1000, 8));
    expect(clampRectToBounds({ x: 10.4, y: 10.6, w: 20.2, h: 30.7 }, { x: 0, y: 0, w: 100, h: 100 }, 8)).toEqual({
      x: 10,
      y: 11,
      w: 20,
      h: 31,
    });
  });

  it('numbers pins without counting labels or spotlights', () => {
    const list: Annotation[] = [pin('a'), label('t', 0, 0), spot('s', 0, 0, 10, 10), pin('b')];
    expect(calloutNumber(list, 'b')).toBe(2);
    expect(calloutNumber(list, 't')).toBeNull();
  });

  it('gives a spotlight the shared style, since it has none of its own', () => {
    expect(resolveNoteStyle(spot('s', 0, 0, 10, 10), { color: '#ff4d4f', size: 20 })).toEqual({
      color: '#ff4d4f',
      size: 20,
    });
  });

  it('offers the six palette colours as lowercase hex', () => {
    expect(NOTE_PALETTE.map((entry) => entry.color)).toEqual([
      '#ff4d4f',
      '#3b82f6',
      '#10b981',
      '#8b5cf6',
      '#18181b',
      '#ffffff',
    ]);
  });
});

describe('numberOutlines', () => {
  /** Round digits overshoot the flat ones a little, as they do in the font. */
  const OVERSHOOT = 0.02;

  it('draws every digit one unit tall and centred on the origin', () => {
    for (let value = 0; value <= 9; value++) {
      const { polygons, width } = numberOutlines(value);
      expect(polygons.length).toBeGreaterThan(0);
      expect(width).toBeGreaterThan(0.35);
      expect(width).toBeLessThan(0.85);
      const points = polygons.flat();
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      // Exactly as wide as reported, centred left to right.
      expect(Math.min(...xs)).toBeCloseTo(-width / 2);
      expect(Math.max(...xs)).toBeCloseTo(width / 2);
      // Every digit reaches the top and the bottom of the box.
      expect(Math.min(...ys)).toBeLessThanOrEqual(-0.5 + 1e-9);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(-0.5 - OVERSHOOT);
      expect(Math.max(...ys)).toBeGreaterThanOrEqual(0.5 - 1e-9);
      expect(Math.max(...ys)).toBeLessThanOrEqual(0.5 + OVERSHOOT);
    }
  });

  it('gives solid shapes: every polygon has area, and digits with a hole have a counter', () => {
    for (let value = 0; value <= 9; value++) {
      for (const polygon of numberOutlines(value).polygons) {
        expect(polygon.length).toBeGreaterThanOrEqual(3);
      }
    }
    expect(numberOutlines(1).polygons).toHaveLength(1);
    expect(numberOutlines(7).polygons).toHaveLength(1);
    expect(numberOutlines(0).polygons).toHaveLength(2);
    expect(numberOutlines(8).polygons).toHaveLength(3);
  });

  it('lays two digits side by side around the centre', () => {
    const one = numberOutlines(1);
    const twelve = numberOutlines(12);
    expect(twelve.width).toBeGreaterThan(one.width * 2);
    const xs = twelve.polygons.flat().map((p) => p.x);
    expect(Math.min(...xs)).toBeCloseTo(-twelve.width / 2);
    expect(Math.max(...xs)).toBeCloseTo(twelve.width / 2);
  });

  it('gives the same outlines every time', () => {
    expect(numberOutlines(42)).toEqual(numberOutlines(42));
  });
});

describe('readableTextColor', () => {
  it('swaps text that would vanish into its backing for the contrasting ink', () => {
    expect(readableTextColor('#000000', 'dark')).toBe(INK_LIGHT);
    expect(readableTextColor('#18181b', 'dark')).toBe(INK_LIGHT);
    expect(readableTextColor('#ffffff', 'light')).toBe(INK_DARK);
    expect(readableTextColor('#ffe066', 'light')).toBe(INK_DARK);
  });

  it('keeps a colour that reads, and never touches bare text', () => {
    expect(readableTextColor('#ffffff', 'dark')).toBe('#ffffff');
    expect(readableTextColor('#3b82f6', 'dark')).toBe('#3b82f6');
    expect(readableTextColor('#3b82f6', 'light')).toBe('#3b82f6');
    expect(readableTextColor('#18181b', 'light')).toBe('#18181b');
    expect(readableTextColor('#000000', null)).toBe('#000000');
    expect(readableTextColor('#ffffff', undefined)).toBe('#ffffff');
  });
});

describe('contrastInk', () => {
  it('measures luminance', () => {
    expect(luminance('#000000')).toBe(0);
    expect(luminance('#ffffff')).toBeCloseTo(1);
  });

  it('picks light ink for dark colours and dark ink for light ones', () => {
    expect(contrastInk('#4c8dff')).toBe(INK_LIGHT);
    expect(contrastInk('#e5484d')).toBe(INK_LIGHT);
    expect(contrastInk('#0e1014')).toBe(INK_LIGHT);
    expect(contrastInk('#ffffff')).toBe(INK_DARK);
    expect(contrastInk('#ffe066')).toBe(INK_DARK);
  });
});
