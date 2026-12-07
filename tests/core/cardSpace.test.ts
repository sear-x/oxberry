import { describe, expect, it } from 'vitest';
import {
  annotationBounds,
  blurSpace,
  blurTargetAt,
  blurVisibleSpan,
  computeLayout,
  createDefaultRecipe,
  DEFAULT_FRAME,
  DEFAULT_LAYOUT,
  fitRecipeToSources,
  layoutPointToSpace,
  spacePointToLayout,
  spaceRectToLayout,
  swapRecipeSources,
  type BlurRegion,
  type LayoutSettings,
  type OxberryRecipe,
} from '../../src/core';

const desktop = { width: 680, height: 400 };
const phone = { width: 1080, height: 2340 };
const frame = { ...DEFAULT_FRAME, padding: 40 };
const settings = (overrides: Partial<LayoutSettings>): LayoutSettings => ({ ...DEFAULT_LAYOUT, ...overrides });

const phoneLayout = () =>
  computeLayout(desktop, frame, 2, {
    layout: settings({ kind: 'desktop-phone', gap: 40, phoneScale: 100 }),
    secondary: phone,
  });

describe('blurSpace', () => {
  it('maps main-screenshot pixels one to one', () => {
    const layout = phoneLayout();
    const space = blurSpace(layout);
    expect(space).toMatchObject({ x: 40, y: 40, kx: 1, ky: 1, source: desktop });
    expect(blurSpace(layout, 'primary')).toEqual(space);
  });

  it('maps phone pixels onto the phone card', () => {
    const layout = phoneLayout();
    // 100% of the 400px desktop height; width follows the phone's shape.
    expect(layout.secondary).toEqual({ x: 760, y: 40, w: 185, h: 400 });
    const space = blurSpace(layout, 'secondary');
    expect(space?.source).toEqual(phone);
    expect(space?.kx).toBeCloseTo(185 / 1080);
    expect(space?.ky).toBeCloseTo(400 / 2340);

    const rect = spaceRectToLayout({ x: 0, y: 1170, w: 1080, h: 1170 }, space!);
    expect(rect.x).toBeCloseTo(760);
    expect(rect.y).toBeCloseTo(240);
    expect(rect.w).toBeCloseTo(185);
    expect(rect.h).toBeCloseTo(200);
  });

  it('round-trips a point through any space', () => {
    const space = blurSpace(phoneLayout(), 'secondary')!;
    const back = layoutPointToSpace(spacePointToLayout({ x: 500, y: 900 }, space), space);
    expect(back.x).toBeCloseTo(500);
    expect(back.y).toBeCloseTo(900);
  });

  it('has no second-image space in a single shot', () => {
    expect(blurSpace(computeLayout(desktop, frame, 1), 'secondary')).toBeNull();
    const waiting = computeLayout(desktop, frame, 1, {
      layout: settings({ kind: 'desktop-phone' }),
      secondary: null,
    });
    expect(blurSpace(waiting, 'secondary')).toBeNull();
  });

  it('before / after places the second image where it covers the card', () => {
    // A square After image over a 680 x 400 card: scaled to the width, cropped top and bottom.
    const layout = computeLayout(desktop, frame, 1, {
      layout: settings({ kind: 'before-after' }),
      secondary: { width: 1360, height: 1360 },
    });
    const space = blurSpace(layout, 'secondary')!;
    expect(space.kx).toBeCloseTo(0.5);
    expect(space.x).toBeCloseTo(40);
    expect(space.y).toBeCloseTo(40 + (400 - 680) / 2);
  });
});

describe('blurTargetAt', () => {
  it('picks the phone only for a point on the phone card', () => {
    const layout = phoneLayout();
    expect(blurTargetAt(layout, { x: 100, y: 100 })).toBe('primary');
    expect(blurTargetAt(layout, { x: 800, y: 200 })).toBe('secondary');
    // The gap between the cards, and the padding, belong to the main screenshot.
    expect(blurTargetAt(layout, { x: 740, y: 200 })).toBe('primary');
    expect(blurTargetAt(layout, { x: 960, y: 200 })).toBe('primary');
  });

  it('before / after: left of the divider is the Before image, right of it the After image', () => {
    // The card starts at x = 40 and the divider sits at 50% of its 680px width.
    const split = computeLayout(desktop, frame, 1, { layout: settings({ kind: 'before-after' }), secondary: desktop });
    expect(blurTargetAt(split, { x: 100, y: 200 })).toBe('primary');
    expect(blurTargetAt(split, { x: 380, y: 200 })).toBe('primary');
    expect(blurTargetAt(split, { x: 381, y: 200 })).toBe('secondary');
    expect(blurTargetAt(split, { x: 600, y: 200 })).toBe('secondary');
  });

  it('is always the main screenshot when there is no second image', () => {
    const waiting = computeLayout(desktop, frame, 1, { layout: settings({ kind: 'before-after' }), secondary: null });
    expect(blurTargetAt(waiting, { x: 600, y: 200 })).toBe('primary');
    expect(blurTargetAt(computeLayout(desktop, frame, 1), { x: 600, y: 200 })).toBe('primary');
  });
});

describe('blurVisibleSpan', () => {
  it('before / after: each image shows only on its own side of the divider', () => {
    const split = computeLayout(desktop, frame, 1, {
      layout: settings({ kind: 'before-after', split: 25 }),
      secondary: desktop,
    });
    expect(blurVisibleSpan(split)).toEqual({ from: 40, to: 210 });
    expect(blurVisibleSpan(split, 'primary')).toEqual({ from: 40, to: 210 });
    expect(blurVisibleSpan(split, 'secondary')).toEqual({ from: 210, to: 720 });
  });

  it('cuts nothing off in the other layouts', () => {
    expect(blurVisibleSpan(phoneLayout(), 'secondary')).toBeNull();
    expect(blurVisibleSpan(computeLayout(desktop, frame, 1))).toBeNull();
  });
});

describe('annotationBounds', () => {
  it('is the whole canvas in main-screenshot pixels', () => {
    const layout = phoneLayout();
    expect(layout.canvas).toEqual({ width: 985, height: 480 });
    expect(annotationBounds(layout)).toEqual({ x: -40, y: -40, w: 985, h: 480 });
  });
});

function recipeFor(layout: Partial<LayoutSettings>, blurs: BlurRegion[]): OxberryRecipe {
  return {
    ...createDefaultRecipe({ name: 'desktop.png', ...desktop }),
    secondary: { name: 'phone.png', ...phone },
    layout: settings(layout),
    frame,
    blurs,
  };
}

describe('fitRecipeToSources with two images', () => {
  const main = { name: 'desktop.png', ...desktop };
  const second = { name: 'phone.png', ...phone };

  it('pulls each blur box inside the image it belongs to', () => {
    const recipe = recipeFor({ kind: 'desktop-phone' }, [
      { id: 'a', x: 600, y: 300, w: 400, h: 400, strength: 10 },
      { id: 'b', x: 900, y: 2200, w: 400, h: 400, strength: 30, target: 'secondary' },
    ]);
    const fitted = fitRecipeToSources(recipe, main, second);
    expect(fitted.blurs[0]).toEqual({ id: 'a', x: 280, y: 0, w: 400, h: 400, strength: 10 });
    expect(fitted.blurs[1]).toEqual({ id: 'b', x: 680, y: 1940, w: 400, h: 400, strength: 30, target: 'secondary' });
  });

  it('leaves a second-image box untouched while there is no second image', () => {
    const box: BlurRegion = { id: 'b', x: 900, y: 2200, w: 400, h: 400, strength: 30, target: 'secondary' };
    const fitted = fitRecipeToSources(recipeFor({ kind: 'desktop-phone' }, [box]), main, null);
    expect(fitted.blurs).toEqual([box]);
  });

  it('lets an arrow reach from the desktop card onto the phone card', () => {
    const recipe: OxberryRecipe = {
      ...recipeFor({ kind: 'desktop-phone', gap: 40, phoneScale: 100 }, []),
      annotations: [{ id: 'n', kind: 'arrow', x1: 600, y1: 200, x2: 800, y2: 200 }],
    };
    const fitted = fitRecipeToSources(recipe, main, second);
    expect(fitted.annotations).toEqual(recipe.annotations);
    // Without the phone the canvas ends 40px past the screenshot, and so does the arrow.
    const alone = fitRecipeToSources(recipe, main, null);
    expect(alone.annotations[0]).toMatchObject({ x1: 600, x2: 720 });
  });
});

describe('swapRecipeSources', () => {
  it('does nothing without a second image', () => {
    const recipe = createDefaultRecipe();
    expect(swapRecipeSources(recipe)).toBe(recipe);
  });

  it('desktop + phone: swaps the images and each box follows its own image', () => {
    const recipe = recipeFor({ kind: 'desktop-phone' }, [
      { id: 'a', x: 10, y: 20, w: 100, h: 30, strength: 10 },
      { id: 'b', x: 50, y: 900, w: 300, h: 80, strength: 40, target: 'secondary' },
    ]);
    const swapped = swapRecipeSources(recipe);
    expect(swapped.source).toEqual({ name: 'phone.png', ...phone });
    expect(swapped.secondary).toEqual({ name: 'desktop.png', ...desktop });
    expect(swapped.blurs).toEqual([
      { id: 'a', x: 10, y: 20, w: 100, h: 30, strength: 10, target: 'secondary' },
      { id: 'b', x: 50, y: 900, w: 300, h: 80, strength: 40 },
    ]);
    // Swapping back restores the recipe.
    expect(swapRecipeSources(swapped)).toEqual(recipe);
  });

  it('before / after: a box stays with its own image, and pins stay over the same spot', () => {
    // After is the same shape at twice the pixels.
    const recipe: OxberryRecipe = {
      ...recipeFor({ kind: 'before-after' }, [{ id: 'a', x: 100, y: 50, w: 200, h: 40, strength: 10 }]),
      secondary: { name: 'after.png', width: 1360, height: 800 },
      annotations: [{ id: 'n', kind: 'callout', x: 340, y: 200 }],
    };
    const swapped = swapRecipeSources(recipe);
    expect(swapped.source).toEqual({ name: 'after.png', width: 1360, height: 800 });
    // The box still hides the same pixels of the same image, which is now the second one.
    expect(swapped.blurs).toEqual([{ id: 'a', x: 100, y: 50, w: 200, h: 40, strength: 10, target: 'secondary' }]);
    expect(swapped.annotations).toEqual([{ id: 'n', kind: 'callout', x: 680, y: 400 }]);
    // Swapping back restores every box.
    expect(swapRecipeSources(swapped).blurs).toEqual(recipe.blurs);
  });

  it('before / after: a box that hid only the After image becomes a main-screenshot box', () => {
    const recipe: OxberryRecipe = {
      ...recipeFor({ kind: 'before-after' }, [
        { id: 'b', x: 400, y: 300, w: 200, h: 100, strength: 16, target: 'secondary' },
      ]),
      secondary: { name: 'after.png', width: 1360, height: 800 },
    };
    expect(swapRecipeSources(recipe).blurs).toEqual([{ id: 'b', x: 400, y: 300, w: 200, h: 100, strength: 16 }]);
  });
});
