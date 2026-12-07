import { describe, expect, it } from 'vitest';
import {
  blurRadiusForStrength,
  clampRectToSource,
  computeLayout,
  DEFAULT_FRAME,
  expandWithinSource,
  hitTestRegions,
  intersectWithSource,
  layoutPointToSource,
  LIMITS,
  moveRect,
  nextBlurId,
  rectFromPoints,
  RESIZE_HANDLES,
  resizeRect,
  sourcePointToLayout,
  sourceRectToLayout,
  sourceRectToOutput,
  type BlurRegion,
  type Rect,
} from '../../src/core';

const SOURCE = { width: 1000, height: 600 };

function region(id: string, rect: Rect): BlurRegion {
  return { id, ...rect, strength: 20 };
}

describe('rectFromPoints', () => {
  it('normalises a drag in any direction', () => {
    const expected = { x: 10, y: 20, w: 30, h: 40 };
    expect(rectFromPoints({ x: 10, y: 20 }, { x: 40, y: 60 })).toEqual(expected);
    expect(rectFromPoints({ x: 40, y: 60 }, { x: 10, y: 20 })).toEqual(expected);
    expect(rectFromPoints({ x: 40, y: 20 }, { x: 10, y: 60 })).toEqual(expected);
    expect(rectFromPoints({ x: 10, y: 60 }, { x: 40, y: 20 })).toEqual(expected);
  });
});

describe('clampRectToSource', () => {
  it('leaves an inside rectangle alone and rounds to whole pixels', () => {
    expect(clampRectToSource({ x: 10.4, y: 20.6, w: 99.5, h: 30.2 }, SOURCE)).toEqual({
      x: 10,
      y: 21,
      w: 100,
      h: 30,
    });
  });

  it('pulls an overflowing rectangle back inside', () => {
    expect(clampRectToSource({ x: 950, y: 580, w: 200, h: 100 }, SOURCE)).toEqual({
      x: 800,
      y: 500,
      w: 200,
      h: 100,
    });
    expect(clampRectToSource({ x: -50, y: -10, w: 100, h: 100 }, SOURCE)).toEqual({ x: 0, y: 0, w: 100, h: 100 });
  });

  it('shrinks a rectangle larger than the source', () => {
    expect(clampRectToSource({ x: -100, y: -100, w: 5000, h: 5000 }, SOURCE)).toEqual({
      x: 0,
      y: 0,
      w: 1000,
      h: 600,
    });
  });

  it('enforces the minimum size', () => {
    const clamped = clampRectToSource({ x: 100, y: 100, w: 0, h: 1 }, SOURCE);
    expect(clamped.w).toBe(LIMITS.blurMinSize);
    expect(clamped.h).toBe(LIMITS.blurMinSize);
  });

  it('never exceeds a source smaller than the minimum size', () => {
    expect(clampRectToSource({ x: 5, y: 5, w: 50, h: 50 }, { width: 2, height: 3 })).toEqual({
      x: 0,
      y: 0,
      w: 2,
      h: 3,
    });
  });
});

describe('moveRect', () => {
  const start = { x: 100, y: 100, w: 200, h: 50 };

  it('moves by the delta', () => {
    expect(moveRect(start, 25, -40, SOURCE)).toEqual({ x: 125, y: 60, w: 200, h: 50 });
  });

  it('stops at every edge without changing size', () => {
    expect(moveRect(start, -9999, -9999, SOURCE)).toEqual({ x: 0, y: 0, w: 200, h: 50 });
    expect(moveRect(start, 9999, 9999, SOURCE)).toEqual({ x: 800, y: 550, w: 200, h: 50 });
  });
});

describe('resizeRect', () => {
  const start = { x: 100, y: 100, w: 200, h: 100 };

  it('moves only the dragged edges', () => {
    expect(resizeRect(start, 'e', 50, 999, SOURCE)).toEqual({ x: 100, y: 100, w: 250, h: 100 });
    expect(resizeRect(start, 'w', 50, 999, SOURCE)).toEqual({ x: 150, y: 100, w: 150, h: 100 });
    expect(resizeRect(start, 'n', 999, -20, SOURCE)).toEqual({ x: 100, y: 80, w: 200, h: 120 });
    expect(resizeRect(start, 's', 999, 20, SOURCE)).toEqual({ x: 100, y: 100, w: 200, h: 120 });
    expect(resizeRect(start, 'nw', -10, -10, SOURCE)).toEqual({ x: 90, y: 90, w: 210, h: 110 });
    expect(resizeRect(start, 'ne', 10, -10, SOURCE)).toEqual({ x: 100, y: 90, w: 210, h: 110 });
    expect(resizeRect(start, 'se', 10, 10, SOURCE)).toEqual({ x: 100, y: 100, w: 210, h: 110 });
    expect(resizeRect(start, 'sw', -10, 10, SOURCE)).toEqual({ x: 90, y: 100, w: 210, h: 110 });
  });

  it('keeps the opposite edge fixed and never goes below the minimum size', () => {
    const min = LIMITS.blurMinSize;
    expect(resizeRect(start, 'e', -9999, 0, SOURCE)).toEqual({ x: 100, y: 100, w: min, h: 100 });
    expect(resizeRect(start, 'w', 9999, 0, SOURCE)).toEqual({ x: 300 - min, y: 100, w: min, h: 100 });
    expect(resizeRect(start, 's', 0, -9999, SOURCE)).toEqual({ x: 100, y: 100, w: 200, h: min });
    expect(resizeRect(start, 'n', 0, 9999, SOURCE)).toEqual({ x: 100, y: 200 - min, w: 200, h: min });
  });

  it('stops at the source bounds for every handle', () => {
    for (const handle of RESIZE_HANDLES) {
      for (const [dx, dy] of [
        [9999, 9999],
        [-9999, -9999],
        [9999, -9999],
        [-9999, 9999],
      ] as const) {
        const result = resizeRect(start, handle, dx, dy, SOURCE);
        expect(result.x).toBeGreaterThanOrEqual(0);
        expect(result.y).toBeGreaterThanOrEqual(0);
        expect(result.x + result.w).toBeLessThanOrEqual(SOURCE.width);
        expect(result.y + result.h).toBeLessThanOrEqual(SOURCE.height);
        expect(result.w).toBeGreaterThanOrEqual(LIMITS.blurMinSize);
        expect(result.h).toBeGreaterThanOrEqual(LIMITS.blurMinSize);
      }
    }
  });
});

describe('intersectWithSource and expandWithinSource', () => {
  it('clips a partly outside rectangle', () => {
    expect(intersectWithSource({ x: -20, y: 580, w: 100, h: 100 }, SOURCE)).toEqual({ x: 0, y: 580, w: 80, h: 20 });
  });

  it('returns null when nothing overlaps', () => {
    expect(intersectWithSource({ x: 1000, y: 0, w: 50, h: 50 }, SOURCE)).toBeNull();
    expect(intersectWithSource({ x: -60, y: 0, w: 50, h: 50 }, SOURCE)).toBeNull();
  });

  it('expands by a margin but stays inside the source', () => {
    expect(expandWithinSource({ x: 100, y: 100, w: 50, h: 50 }, 30, SOURCE)).toEqual({ x: 70, y: 70, w: 110, h: 110 });
    expect(expandWithinSource({ x: 10, y: 590, w: 50, h: 10 }, 30, SOURCE)).toEqual({ x: 0, y: 560, w: 90, h: 40 });
  });
});

describe('coordinate mapping', () => {
  const layout = computeLayout(SOURCE, { ...DEFAULT_FRAME, aspect: '1:1', padding: 50 }, 2);

  it('places a source rectangle inside the layout', () => {
    // Canvas is 1100 x 1100, image at (50, 250).
    expect(sourceRectToLayout({ x: 10, y: 20, w: 100, h: 30 }, layout)).toEqual({ x: 60, y: 270, w: 100, h: 30 });
  });

  it('scales to output pixels', () => {
    expect(sourceRectToOutput({ x: 10, y: 20, w: 100, h: 30 }, layout)).toEqual({ x: 120, y: 540, w: 200, h: 60 });
  });

  it('round-trips points between source and layout space', () => {
    for (const point of [
      { x: 0, y: 0 },
      { x: 999, y: 599 },
      { x: 123.5, y: 45.25 },
      { x: -40, y: 700 },
    ]) {
      const back = layoutPointToSource(sourcePointToLayout(point, layout), layout);
      expect(back.x).toBeCloseTo(point.x);
      expect(back.y).toBeCloseTo(point.y);
    }
  });

  it('maps the layout image corner to the source origin', () => {
    expect(layoutPointToSource({ x: layout.image.x, y: layout.image.y }, layout)).toEqual({ x: 0, y: 0 });
  });
});

describe('hitTestRegions', () => {
  const regions = [
    region('blur-1', { x: 0, y: 0, w: 100, h: 100 }),
    region('blur-2', { x: 50, y: 50, w: 100, h: 100 }),
  ];

  it('returns the topmost region under the point', () => {
    expect(hitTestRegions(regions, { x: 75, y: 75 })?.id).toBe('blur-2');
    expect(hitTestRegions(regions, { x: 10, y: 10 })?.id).toBe('blur-1');
  });

  it('treats the right and bottom edges as outside', () => {
    expect(hitTestRegions(regions, { x: 150, y: 150 })).toBeNull();
    expect(hitTestRegions(regions, { x: 149.9, y: 149.9 })?.id).toBe('blur-2');
  });

  it('returns null on empty space', () => {
    expect(hitTestRegions(regions, { x: 500, y: 500 })).toBeNull();
    expect(hitTestRegions([], { x: 0, y: 0 })).toBeNull();
  });
});

describe('blur helpers', () => {
  it('holds the radius inside the allowed range', () => {
    expect(blurRadiusForStrength(0)).toBe(LIMITS.blurStrength.min);
    expect(blurRadiusForStrength(20.4)).toBe(20);
    expect(blurRadiusForStrength(9999)).toBe(LIMITS.blurStrength.max);
    expect(blurRadiusForStrength(Number.NaN)).toBe(LIMITS.blurStrength.min);
  });

  it('picks the next free id', () => {
    expect(nextBlurId([])).toBe('blur-1');
    const regions = [
      region('blur-1', { x: 0, y: 0, w: 10, h: 10 }),
      region('blur-7', { x: 0, y: 0, w: 10, h: 10 }),
      region('custom', { x: 0, y: 0, w: 10, h: 10 }),
    ];
    expect(nextBlurId(regions)).toBe('blur-8');
  });
});
