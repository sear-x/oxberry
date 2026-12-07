import { describe, expect, it } from 'vitest';
import {
  annotationBounds,
  BACKDROP_PRESETS,
  BACKDROP_PRESET_IDS,
  computeLayout,
  createDefaultRecipe,
  isPhoneShaped,
  mainChrome,
  parseRecipe,
  parseRecipeJson,
  phoneCardChrome,
  stringifyRecipe,
  swapRecipeSources,
  type FrameSettings,
  type OxberryRecipe,
} from '../../src/core';

const source = { width: 2880, height: 1800 };
const frame: FrameSettings = { aspect: 'auto', padding: 100, radius: 18, shadow: 50 };

function parsed(input: unknown): OxberryRecipe {
  const result = parseRecipe(input);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.recipe;
}

function errorPaths(input: unknown): string[] {
  const result = parseRecipe(input);
  return result.ok ? [] : result.errors.map((issue) => issue.path);
}

describe('frame chrome sizes', () => {
  it('scales the bar with the screenshot, within sensible limits', () => {
    expect(mainChrome({ ...frame, style: 'macos' }, source, 'single').top).toBe(75);
    expect(mainChrome({ ...frame, style: 'macos' }, { width: 600, height: 400 }, 'single').top).toBe(28);
    expect(mainChrome({ ...frame, style: 'macos' }, { width: 8000, height: 4000 }, 'single').top).toBe(80);
    expect(mainChrome({ ...frame, style: 'browser' }, source, 'single').top).toBe(98);
  });

  it('gives a Windows window a title bar on top only, a little slimmer than the macOS one', () => {
    const bar = mainChrome({ ...frame, style: 'windows' }, source, 'single');
    expect(bar.kind).toBe('windows');
    expect([bar.top, bar.right, bar.bottom, bar.left]).toEqual([69, 0, 0, 0]);
    expect(mainChrome({ ...frame, style: 'windows' }, { width: 600, height: 400 }, 'single').top).toBe(28);
    expect(mainChrome({ ...frame, style: 'windows' }, { width: 8000, height: 4000 }, 'single').top).toBe(72);
    // Like every window bar, it is for the desktop shot only.
    expect(phoneCardChrome({ ...frame, style: 'windows' }, { width: 390, height: 844 }).kind).toBe('none');
    expect(parsed({ ...createDefaultRecipe(), frame: { ...frame, style: 'windows' } }).frame.style).toBe('windows');
  });

  it('adds a bar on top only, and a glass rim on every side', () => {
    const bar = mainChrome({ ...frame, style: 'browser' }, source, 'single');
    expect([bar.left, bar.right, bar.bottom]).toEqual([0, 0, 0]);
    expect(bar.outerRadius).toBe(18);
    const glass = mainChrome({ ...frame, style: 'glass' }, source, 'single');
    expect([glass.top, glass.right, glass.bottom, glass.left]).toEqual([22, 22, 22, 22]);
    expect(glass.outerRadius).toBe(40);
  });

  it('gives the phone card a bezel, a glass rim, or nothing, never a window bar', () => {
    const phone = { width: 390, height: 844 };
    expect(phoneCardChrome({ ...frame, style: 'macos' }, phone).kind).toBe('none');
    expect(phoneCardChrome({ ...frame, style: 'glass' }, phone).kind).toBe('glass');
    expect(phoneCardChrome({ ...frame, style: 'glass', phoneBezel: true }, phone).kind).toBe('phone');
  });

  it('knows a phone-shaped screenshot', () => {
    expect(isPhoneShaped({ width: 390, height: 844 })).toBe(true);
    expect(isPhoneShaped({ width: 1000, height: 1200 })).toBe(false);
  });
});

describe('layout with a frame', () => {
  it('grows the canvas by the chrome and keeps the screenshot rectangle its own size', () => {
    const plain = computeLayout(source, frame, 1);
    const mac = computeLayout(source, { ...frame, style: 'macos' }, 1);
    expect(plain.canvas).toEqual({ width: 3080, height: 2000 });
    expect(mac.canvas).toEqual({ width: 3080, height: 2075 });
    expect(mac.image).toEqual({ x: 100, y: 175, w: 2880, h: 1800 });
    expect(mac.window).toEqual({ x: 100, y: 100, w: 2880, h: 1875 });
    expect(plain.window).toEqual(plain.image);
    expect(plain.secondaryWindow).toBeNull();
  });

  it('keeps annotation coordinates anchored to the screenshot, whatever the frame', () => {
    const plain = annotationBounds(computeLayout(source, frame, 1));
    const glass = annotationBounds(computeLayout(source, { ...frame, style: 'glass' }, 1));
    expect(plain).toEqual({ x: -100, y: -100, w: 3080, h: 2000 });
    // The rim adds 22 px all round, so the canvas reaches 22 px further out on each side.
    expect(glass).toEqual({ x: -122, y: -122, w: 3124, h: 2044 });
  });

  it('lays out Desktop + Phone around both windows', () => {
    const layout = computeLayout(
      { width: 1000, height: 600 },
      { aspect: 'auto', padding: 20, radius: 12, shadow: 0, style: 'macos', phoneBezel: true },
      1,
      { layout: { kind: 'desktop-phone', gap: 50, phoneScale: 100, split: 50 }, secondary: { width: 400, height: 800 } },
    );
    // Main window 1000 x 628 (28 px bar); phone window 322 x 622 (11 px bezel).
    expect(layout.window).toEqual({ x: 20, y: 20, w: 1000, h: 628 });
    expect(layout.secondaryWindow).toEqual({ x: 1070, y: 23, w: 322, h: 622 });
    expect(layout.secondary).toEqual({ x: 1081, y: 34, w: 300, h: 600 });
    expect(layout.canvas).toEqual({ width: 1412, height: 668 });
  });

  it('still honours a fixed aspect ratio with a frame', () => {
    const layout = computeLayout(source, { ...frame, aspect: '1:1', style: 'browser' }, 1);
    expect(layout.canvas.width).toBe(layout.canvas.height);
    expect(layout.window.y - 0).toBe(layout.canvas.height - (layout.window.y + layout.window.h));
  });
});

describe('recipe: the Milestone 3 fields', () => {
  const base = () => JSON.parse(stringifyRecipe(createDefaultRecipe())) as Record<string, unknown>;

  it('reads every new field', () => {
    const recipe = parsed({
      ...base(),
      frame: { aspect: 'auto', padding: 64, radius: 12, shadow: 40, style: 'browser', url: 'oxberry.app', phoneBezel: true },
      backdrop: { kind: 'preset', id: 'midnight-aurora', grain: 12 },
      blurs: [
        { id: 'a', x: 0, y: 0, w: 10, h: 10, strength: 8, mode: 'pixelate' },
        { id: 'b', x: 0, y: 0, w: 10, h: 10, strength: 8, mode: 'solid', target: 'secondary' },
      ],
      annotations: [
        { id: 'n1', kind: 'arrow', x1: 0, y1: 0, x2: 50, y2: 50, cx: 10, cy: 40 },
        { id: 'n2', kind: 'text', x: 5, y: 6, text: 'Ship it', color: '#FFF', size: 20, pill: 'dark' },
        { id: 'n3', kind: 'spotlight', x: 1, y: 2, w: 30, h: 40 },
      ],
      annotationStyle: { color: '#3b82f6', size: 14, dim: 70 },
    });
    expect(recipe.frame).toMatchObject({ style: 'browser', url: 'oxberry.app', phoneBezel: true });
    expect(recipe.backdrop).toEqual({ kind: 'preset', id: 'midnight-aurora', grain: 12 });
    expect(recipe.blurs.map((blur) => blur.mode)).toEqual(['pixelate', 'solid']);
    expect(recipe.annotations[0]).toMatchObject({ cx: 10, cy: 40 });
    expect(recipe.annotations[1]).toEqual({ id: 'n2', kind: 'text', x: 5, y: 6, text: 'Ship it', color: '#ffffff', size: 20, pill: 'dark' });
    expect(recipe.annotations[2]).toEqual({ id: 'n3', kind: 'spotlight', x: 1, y: 2, w: 30, h: 40 });
    expect(recipe.annotationStyle.dim).toBe(70);
  });

  it('never writes a default out, so an older recipe re-saves byte for byte', () => {
    const old = stringifyRecipe(createDefaultRecipe());
    const withDefaults = parsed({
      ...base(),
      frame: { aspect: 'auto', padding: 64, radius: 12, shadow: 40, style: 'none', url: '', phoneBezel: false },
      backdrop: { kind: 'preset', id: 'graphite', grain: 0 },
      annotationStyle: { color: '#4c8dff', size: 14, dim: 55 },
    });
    expect(stringifyRecipe(withDefaults)).toBe(old);
    expect(old).not.toMatch(/style|grain|mode|dim|phoneBezel|url/);

    const blur = parsed({ ...base(), blurs: [{ id: 'a', x: 0, y: 0, w: 10, h: 10, strength: 8, mode: 'blur' }] });
    expect(blur.blurs[0]).not.toHaveProperty('mode');
  });

  it('round-trips a recipe that uses everything', () => {
    const recipe: OxberryRecipe = {
      ...createDefaultRecipe(),
      frame: { aspect: '16:9', padding: 80, radius: 16, shadow: 60, style: 'glass', phoneBezel: true },
      backdrop: { kind: 'color', hex: '#101216', grain: 8 },
      blurs: [{ id: 'blur-1', x: 1, y: 2, w: 30, h: 40, strength: 16, mode: 'pixelate' }],
      annotations: [
        { id: 'note-1', kind: 'arrow', x1: 0, y1: 0, x2: 90, y2: 40, cx: 20, cy: 60, color: '#ff4d4f', size: 16 },
        { id: 'note-2', kind: 'text', x: 10, y: 20, text: 'New: spotlight', color: '#ffffff', size: 18, pill: 'light' },
        { id: 'note-3', kind: 'spotlight', x: 100, y: 100, w: 300, h: 120 },
      ],
      annotationStyle: { color: '#3b82f6', size: 14, dim: 40 },
    };
    const text = stringifyRecipe(recipe);
    const again = parseRecipeJson(text);
    expect(again.ok && again.recipe).toEqual(recipe);
    expect(again.ok && stringifyRecipe(again.recipe)).toBe(text);
  });

  it('rejects bad values with the path of each one', () => {
    expect(errorPaths({ ...base(), frame: { style: 'linux' } })).toEqual(['frame.style']);
    expect(errorPaths({ ...base(), frame: { url: 'x'.repeat(121) } })).toEqual(['frame.url']);
    expect(errorPaths({ ...base(), frame: { phoneBezel: 'yes' } })).toEqual(['frame.phoneBezel']);
    expect(errorPaths({ ...base(), backdrop: { kind: 'preset', id: 'slate', grain: 21 } })).toEqual(['backdrop.grain']);
    expect(errorPaths({ ...base(), backdrop: { kind: 'transparent', grain: 5 } })).toEqual(['backdrop.grain']);
    expect(errorPaths({ ...base(), blurs: [{ x: 0, y: 0, w: 5, h: 5, strength: 8, mode: 'smear' }] })).toEqual(['blurs[0].mode']);
    expect(errorPaths({ ...base(), annotations: [{ kind: 'text', x: 0, y: 0 }] })).toEqual(['annotations[0].text']);
    expect(errorPaths({ ...base(), annotations: [{ kind: 'text', x: 0, y: 0, text: 'a', pill: 'pink' }] })).toEqual(['annotations[0].pill']);
    expect(errorPaths({ ...base(), annotations: [{ kind: 'spotlight', x: 0, y: 0, w: 0, h: 5 }] })).toEqual(['annotations[0].w']);
    expect(errorPaths({ ...base(), annotations: [{ kind: 'arrow', x1: 0, y1: 0, x2: 9, y2: 9, cx: 4 }] })).toEqual(['annotations[0].cy']);
    expect(errorPaths({ ...base(), annotationStyle: { dim: 99 } })).toEqual(['annotationStyle.dim']);
  });

  it('keeps a text label on one line', () => {
    const recipe = parsed({ ...base(), annotations: [{ kind: 'text', x: 0, y: 0, text: 'two\nlines' }] });
    expect(recipe.annotations[0]).toMatchObject({ text: 'two lines' });
  });
});

describe('backdrop presets', () => {
  it('has a preset for every id, six of them studio meshes', () => {
    expect(BACKDROP_PRESETS.map((preset) => preset.id).sort()).toEqual([...BACKDROP_PRESET_IDS].sort());
    const studio = BACKDROP_PRESETS.filter((preset) => preset.group === 'studio');
    expect(studio.map((preset) => preset.label)).toEqual([
      'Midnight Aurora',
      'Sunset Ember',
      'Cobalt Studio',
      'Emerald Mist',
      'Warm Sand',
      'Porcelain',
    ]);
    for (const preset of studio) {
      expect(preset.paint.type).toBe('mesh');
      if (preset.paint.type === 'mesh') expect(preset.paint.blobs.length).toBeGreaterThanOrEqual(4);
    }
  });
});

describe('swapping images with the new annotations', () => {
  it('re-expresses a bend, a label and a spotlight in the new main image', () => {
    const recipe: OxberryRecipe = {
      ...createDefaultRecipe({ name: 'a.png', width: 1000, height: 600 }),
      secondary: { name: 'b.png', width: 2000, height: 1200 },
      layout: { kind: 'before-after', gap: 48, phoneScale: 80, split: 50 },
      annotations: [
        { id: 'n1', kind: 'arrow', x1: 0, y1: 0, x2: 100, y2: 0, cx: 50, cy: 30 },
        { id: 'n2', kind: 'text', x: 10, y: 20, text: 'Hi' },
        { id: 'n3', kind: 'spotlight', x: 100, y: 100, w: 200, h: 50 },
      ],
    };
    const swapped = swapRecipeSources(recipe);
    // The new main image has twice the pixels across the same card.
    expect(swapped.annotations[0]).toMatchObject({ x2: 200, cx: 100, cy: 60 });
    expect(swapped.annotations[1]).toMatchObject({ x: 20, y: 40 });
    expect(swapped.annotations[2]).toMatchObject({ x: 200, y: 200, w: 400, h: 100 });
  });
});
