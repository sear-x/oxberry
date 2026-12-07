import { describe, expect, it } from 'vitest';
import {
  ASPECT_IDS,
  ASPECT_PRESETS,
  aspectRatio,
  boxRectToContent,
  computeLayout,
  contentRectToBox,
  coverCrop,
  coverFit,
  DEFAULT_FRAME,
  DEFAULT_LAYOUT,
  LAYOUT_KINDS,
  LIMITS,
  OUTPUT_SCALES,
  type FrameSettings,
  type Layout,
  type LayoutSettings,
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

describe('computeLayout: multi-shot', () => {
  const desktop = { width: 1600, height: 1000 };
  const phone = { width: 390, height: 844 };
  const settings = (overrides: Partial<LayoutSettings> = {}): LayoutSettings => ({ ...DEFAULT_LAYOUT, ...overrides });

  it('reports a plain single shot when no layout is given', () => {
    const layout = computeLayout(desktop, frame(), 1);
    expect(layout.kind).toBe('single');
    expect(layout.secondary).toBeNull();
    expect(layout.secondarySource).toBeNull();
    expect(layout.splitX).toBeNull();
  });

  it('falls back to a single shot when the second image is missing', () => {
    for (const kind of LAYOUT_KINDS) {
      const multi = computeLayout(desktop, frame(), 1, { layout: settings({ kind }), secondary: null });
      expect(multi).toEqual(computeLayout(desktop, frame(), 1));
    }
  });

  it('ignores the second image in the single layout', () => {
    const layout = computeLayout(desktop, frame(), 1, { layout: settings(), secondary: phone });
    expect(layout).toEqual(computeLayout(desktop, frame(), 1));
  });

  it('desktop + phone puts the phone beside the screenshot, centred vertically', () => {
    const layout = computeLayout(desktop, frame({ padding: 64 }), 1, {
      layout: settings({ kind: 'desktop-phone', gap: 48, phoneScale: 80 }),
      secondary: phone,
    });
    // Phone: 800 tall (80% of 1000), 370 wide (800 * 390 / 844 rounded).
    expect(layout.kind).toBe('desktop-phone');
    expect(layout.image).toEqual({ x: 64, y: 64, w: 1600, h: 1000 });
    expect(layout.secondary).toEqual({ x: 64 + 1600 + 48, y: 64 + 100, w: 370, h: 800 });
    expect(layout.canvas).toEqual({ width: 64 + 1600 + 48 + 370 + 64, height: 1128 });
    expect(layout.secondarySource).toEqual(phone);
  });

  it('desktop + phone honours gap and phone size', () => {
    const tight = computeLayout(desktop, frame({ padding: 0 }), 1, {
      layout: settings({ kind: 'desktop-phone', gap: 0, phoneScale: 100 }),
      secondary: { width: 500, height: 1000 },
    });
    expect(tight.secondary).toEqual({ x: 1600, y: 0, w: 500, h: 1000 });
    expect(tight.canvas).toEqual({ width: 2100, height: 1000 });

    const small = computeLayout(desktop, frame({ padding: 0 }), 1, {
      layout: settings({ kind: 'desktop-phone', gap: 100, phoneScale: 40 }),
      secondary: { width: 500, height: 1000 },
    });
    expect(small.secondary).toEqual({ x: 1700, y: 300, w: 200, h: 400 });
  });

  it('desktop + phone clamps out-of-range settings', () => {
    const layout = computeLayout(desktop, frame({ padding: 0 }), 1, {
      layout: settings({ kind: 'desktop-phone', gap: 9999, phoneScale: 500 }),
      secondary: { width: 500, height: 1000 },
    });
    // Phone size stops at its limit (twice the desktop height), not at the 500 asked for.
    expect(LIMITS.phoneScale.max).toBe(200);
    expect(layout.secondary).toEqual({ x: 1600 + LIMITS.layoutGap.max, y: 0, w: 1000, h: 2000 });
    expect(layout.image.y).toBe(500);
  });

  it('desktop + phone lets the phone be taller than the desktop shot', () => {
    const small = { width: 680, height: 400 };
    const layout = computeLayout(small, frame({ padding: 0 }), 2, {
      layout: settings({ kind: 'desktop-phone', gap: 40, phoneScale: 150 }),
      secondary: { width: 1080, height: 2340 },
    });
    expect(layout.secondary).toEqual({ x: 720, y: 0, w: 277, h: 600 });
    // The shorter desktop card is centred beside it.
    expect(layout.image).toEqual({ x: 0, y: 100, w: 680, h: 400 });
    expect(layout.output).toEqual({ width: 1994, height: 1200 });
  });

  it('accepts any render scale, for a preview sharper than the export', () => {
    const layout = computeLayout(desktop, frame({ padding: 10 }), 3);
    expect(layout.scale).toBe(3);
    expect(layout.canvas).toEqual({ width: 1620, height: 1020 });
    expect(layout.output).toEqual({ width: 4860, height: 3060 });
  });

  it('desktop + phone centres the pair inside a fixed aspect ratio', () => {
    const layout = computeLayout(desktop, frame({ aspect: '1:1', padding: 0 }), 1, {
      layout: settings({ kind: 'desktop-phone', gap: 100, phoneScale: 100 }),
      secondary: { width: 500, height: 1000 },
    });
    expect(layout.canvas).toEqual({ width: 2200, height: 2200 });
    expect(layout.image).toEqual({ x: 0, y: 600, w: 1600, h: 1000 });
    expect(layout.secondary).toEqual({ x: 1700, y: 600, w: 500, h: 1000 });
  });

  it('gives the phone card its own clamped radius', () => {
    const layout = computeLayout({ width: 1000, height: 100 }, frame({ radius: 40 }), 1, {
      layout: settings({ kind: 'desktop-phone', phoneScale: 50 }),
      secondary: { width: 100, height: 100 },
    });
    expect(layout.radius).toBe(40);
    expect(layout.secondary).toMatchObject({ w: 50, h: 50 });
    expect(layout.secondaryRadius).toBe(25);
  });

  it('before / after keeps the single-shot canvas and places the divider', () => {
    const single = computeLayout(desktop, frame(), 2);
    const layout = computeLayout(desktop, frame(), 2, {
      layout: settings({ kind: 'before-after', split: 25 }),
      secondary: phone,
    });
    expect(layout.kind).toBe('before-after');
    expect(layout.canvas).toEqual(single.canvas);
    expect(layout.output).toEqual(single.output);
    expect(layout.secondary).toEqual(layout.image);
    expect(layout.splitX).toBe(400);
  });

  it('before / after keeps the divider on a whole pixel inside the allowed range', () => {
    const at = (split: number) =>
      computeLayout({ width: 333, height: 100 }, frame(), 1, {
        layout: settings({ kind: 'before-after', split }),
        secondary: phone,
      }).splitX;
    expect(at(50)).toBe(167);
    expect(at(-20)).toBe(33);
    expect(at(400)).toBe(300);
  });
});

describe('cover fit', () => {
  it('scales a same-shaped image with no crop', () => {
    const box = { width: 1000, height: 600 };
    const content = { width: 2000, height: 1200 };
    expect(coverFit(content, box)).toEqual({ scale: 0.5, offsetX: 0, offsetY: 0 });
    expect(coverCrop(content, box)).toEqual({ x: 0, y: 0, w: 2000, h: 1200 });
  });

  it('crops the overflow evenly from both sides', () => {
    const box = { width: 1000, height: 600 };
    expect(coverCrop({ width: 1000, height: 1000 }, box)).toEqual({ x: 0, y: 200, w: 1000, h: 600 });
    expect(coverCrop({ width: 2000, height: 600 }, box)).toEqual({ x: 500, y: 0, w: 1000, h: 600 });
  });

  it('maps rectangles to the content and back', () => {
    const fit = coverFit({ width: 1000, height: 1000 }, { width: 1000, height: 600 });
    const rect = { x: 100, y: 50, w: 200, h: 80 };
    const inContent = boxRectToContent(rect, fit);
    expect(inContent).toEqual({ x: 100, y: 250, w: 200, h: 80 });
    expect(contentRectToBox(inContent, fit)).toEqual(rect);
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
