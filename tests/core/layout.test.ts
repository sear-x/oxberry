import { describe, expect, it } from 'vitest';
import {
  ASPECT_IDS,
  ASPECT_PRESETS,
  aspectRatio,
  computeLayout,
  DEFAULT_FRAME,
  OUTPUT_SCALES,
  type FrameSettings,
  type Layout,
} from '../../src/core';

function frame(overrides: Partial<FrameSettings> = {}): FrameSettings {
  return { ...DEFAULT_FRAME, ...overrides };
}

function expectImageInsideCanvas(layout: Layout): void {
  expect(layout.image.x).toBeGreaterThanOrEqual(0);
  expect(layout.image.y).toBeGreaterThanOrEqual(0);
  expect(layout.image.x + layout.image.w).toBeLessThanOrEqual(layout.canvas.width);
  expect(layout.image.y + layout.image.h).toBeLessThanOrEqual(layout.canvas.height);
}

describe('aspect presets', () => {
  it('has one preset per aspect id', () => {
    expect(ASPECT_PRESETS.map((p) => p.id)).toEqual([...ASPECT_IDS]);
  });

  it('exposes the expected ratios', () => {
    expect(aspectRatio('auto')).toBeNull();
    expect(aspectRatio('16:9')).toBeCloseTo(16 / 9);
    expect(aspectRatio('github-readme')).toBe(2);
    expect(aspectRatio('1:1')).toBe(1);
  });
});

describe('computeLayout', () => {
  it('auto hugs the screenshot plus padding', () => {
    const layout = computeLayout({ width: 1600, height: 1000 }, frame({ padding: 64 }), 1);
    expect(layout.canvas).toEqual({ width: 1728, height: 1128 });
    expect(layout.image).toEqual({ x: 64, y: 64, w: 1600, h: 1000 });
    expect(layout.output).toEqual({ width: 1728, height: 1128 });
  });

  it('zero padding makes the canvas equal the screenshot', () => {
    const layout = computeLayout({ width: 800, height: 600 }, frame({ padding: 0 }), 1);
    expect(layout.canvas).toEqual({ width: 800, height: 600 });
    expect(layout.image).toEqual({ x: 0, y: 0, w: 800, h: 600 });
  });

  it('16:9 grows the height for a wide screenshot', () => {
    const layout = computeLayout({ width: 1920, height: 400 }, frame({ aspect: '16:9', padding: 0 }), 1);
    expect(layout.canvas).toEqual({ width: 1920, height: 1080 });
    expect(layout.image).toEqual({ x: 0, y: 340, w: 1920, h: 400 });
  });

  it('16:9 grows the width for a tall screenshot', () => {
    const layout = computeLayout({ width: 400, height: 900 }, frame({ aspect: '16:9', padding: 0 }), 1);
    expect(layout.canvas).toEqual({ width: 1600, height: 900 });
    expect(layout.image).toEqual({ x: 600, y: 0, w: 400, h: 900 });
  });

  it('GitHub README is 2:1', () => {
    const layout = computeLayout({ width: 1000, height: 600 }, frame({ aspect: 'github-readme', padding: 20 }), 1);
    expect(layout.canvas).toEqual({ width: 1280, height: 640 });
    expect(layout.image).toEqual({ x: 140, y: 20, w: 1000, h: 600 });
  });

  it('square is square', () => {
    const layout = computeLayout({ width: 1000, height: 600 }, frame({ aspect: '1:1', padding: 50 }), 1);
    expect(layout.canvas).toEqual({ width: 1100, height: 1100 });
    expect(layout.image).toEqual({ x: 50, y: 250, w: 1000, h: 600 });
  });

  it('scale multiplies only the output size', () => {
    const one = computeLayout({ width: 1600, height: 1000 }, frame(), 1);
    const two = computeLayout({ width: 1600, height: 1000 }, frame(), 2);
    expect(two.canvas).toEqual(one.canvas);
    expect(two.image).toEqual(one.image);
    expect(two.output).toEqual({ width: one.output.width * 2, height: one.output.height * 2 });
  });

  it('clamps the radius to half the shorter side', () => {
    expect(computeLayout({ width: 400, height: 40 }, frame({ radius: 96 }), 1).radius).toBe(20);
    expect(computeLayout({ width: 400, height: 400 }, frame({ radius: 12 }), 1).radius).toBe(12);
  });

  it('clamps padding to the allowed range', () => {
    const negative = computeLayout({ width: 100, height: 100 }, frame({ padding: -50 }), 1);
    expect(negative.canvas).toEqual({ width: 100, height: 100 });
    const huge = computeLayout({ width: 100, height: 100 }, frame({ padding: 100000 }), 1);
    expect(huge.canvas).toEqual({ width: 900, height: 900 });
  });

  it('survives degenerate source sizes', () => {
    const layout = computeLayout({ width: 0, height: Number.NaN }, frame({ padding: 10 }), 1);
    expect(layout.source).toEqual({ width: 1, height: 1 });
    expect(layout.canvas).toEqual({ width: 21, height: 21 });
  });

  it('keeps the screenshot inside a whole-pixel canvas of the right ratio for every preset', () => {
    const sources = [
      { width: 1, height: 1 },
      { width: 37, height: 911 },
      { width: 1600, height: 1000 },
      { width: 3840, height: 2160 },
      { width: 2559, height: 1439 },
      { width: 8000, height: 123 },
    ];
    for (const source of sources) {
      for (const aspect of ASPECT_IDS) {
        for (const padding of [0, 1, 63, 400]) {
          for (const scale of OUTPUT_SCALES) {
            const layout = computeLayout(source, frame({ aspect, padding }), scale);
            expectImageInsideCanvas(layout);
            for (const value of [layout.canvas.width, layout.canvas.height, layout.image.x, layout.image.y]) {
              expect(Number.isInteger(value)).toBe(true);
            }
            expect(layout.image.w).toBe(source.width);
            expect(layout.image.h).toBe(source.height);
            // Padding is honoured on every side.
            expect(layout.canvas.width).toBeGreaterThanOrEqual(source.width + padding * 2);
            expect(layout.canvas.height).toBeGreaterThanOrEqual(source.height + padding * 2);
            // The screenshot is centred to within one pixel.
            expect(Math.abs(layout.canvas.width - layout.image.w - layout.image.x * 2)).toBeLessThanOrEqual(1);
            expect(Math.abs(layout.canvas.height - layout.image.h - layout.image.y * 2)).toBeLessThanOrEqual(1);

            const ratio = aspectRatio(aspect);
            if (ratio !== null) {
              // Whole-pixel rounding may be off by at most one pixel on one side.
              const idealHeight = layout.canvas.width / ratio;
              const idealWidth = layout.canvas.height * ratio;
              const offBy = Math.min(
                Math.abs(layout.canvas.height - idealHeight),
                Math.abs(layout.canvas.width - idealWidth),
              );
              expect(offBy).toBeLessThan(1);
            }
          }
        }
      }
    }
  });
});
