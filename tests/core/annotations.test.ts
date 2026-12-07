import { describe, expect, it } from 'vitest';
import {
  arrowLength,
  arrowPolygon,
  calloutNumber,
  clampAnnotationToBounds,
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
  numberOutlines,
  resolveNoteStyle,
  type Annotation,
  type ArrowAnnotation,
  type CalloutAnnotation,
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

describe('arrowPolygon', () => {
  it('returns seven points ending the head exactly on the target', () => {
    const points = arrowPolygon({ x: 0, y: 0 }, { x: 200, y: 0 }, 10);
    expect(points).toHaveLength(7);
    expect(points[3]).toEqual({ x: 200, y: 0 });
  });

  it('is symmetric about the arrow line', () => {
    const points = arrowPolygon({ x: 0, y: 0 }, { x: 200, y: 0 }, 10);
    for (const [a, b] of [
      [0, 6],
      [1, 5],
      [2, 4],
    ] as const) {
      expect(points[a]!.x).toBeCloseTo(points[b]!.x);
      expect(points[a]!.y).toBeCloseTo(-points[b]!.y);
    }
    // The head is wider than the shaft.
    expect(Math.abs(points[2]!.y)).toBeGreaterThan(Math.abs(points[1]!.y));
  });

  it('has a notched head: the shaft joins ahead of the swept-back barbs', () => {
    const points = arrowPolygon({ x: 0, y: 0 }, { x: 200, y: 0 }, 10);
    const neckX = points[1]!.x;
    const barbX = points[2]!.x;
    expect(barbX).toBeCloseTo(200 - 18);
    expect(neckX).toBeGreaterThan(barbX);
    expect(neckX).toBeLessThan(200);
  });

  it('keeps a sturdy shaft that tapers gently toward the tail', () => {
    const points = arrowPolygon({ x: 0, y: 0 }, { x: 200, y: 0 }, 10);
    const tailHalf = Math.abs(points[0]!.y);
    const shaftHalf = Math.abs(points[1]!.y);
    expect(shaftHalf).toBeCloseTo(2.8);
    expect(tailHalf).toBeCloseTo(1.4);
    // The smallest size still gets a shaft that is not hair-thin.
    const small = arrowPolygon({ x: 0, y: 0 }, { x: 200, y: 0 }, 8);
    expect(Math.abs(small[1]!.y)).toBeGreaterThanOrEqual(2.5);
  });

  it('shrinks the head on a short arrow so the shaft survives', () => {
    const points = arrowPolygon({ x: 0, y: 0 }, { x: 10, y: 0 }, 20);
    const neckX = points[1]!.x;
    expect(neckX).toBeGreaterThan(0);
    expect(neckX).toBeLessThan(10);
  });

  it('works at any angle and gives nothing for a zero-length arrow', () => {
    const points = arrowPolygon({ x: 50, y: 50 }, { x: 50, y: 250 }, 10);
    expect(points[3]).toEqual({ x: 50, y: 250 });
    expect(points[0]!.x).not.toBeCloseTo(points[6]!.x);
    expect(arrowPolygon({ x: 5, y: 5 }, { x: 5, y: 5 }, 10)).toEqual([]);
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
