import { describe, expect, it } from 'vitest';
import {
  createDefaultRecipe,
  LIMITS,
  normalizeHex,
  parseRecipe,
  type OxberryRecipe,
  type RecipeIssue,
} from '../../src/core';

function errorsOf(input: unknown): RecipeIssue[] {
  const result = parseRecipe(input);
  if (result.ok) throw new Error('Expected the recipe to be rejected.');
  return result.errors;
}

function paths(input: unknown): string[] {
  return errorsOf(input).map((issue) => issue.path);
}

function validRecipe(): OxberryRecipe {
  return {
    version: 1,
    name: 'quickdrop-hero',
    source: { name: 'quickdrop.png', width: 1600, height: 1000 },
    secondary: { name: 'quickdrop-phone.png', width: 390, height: 844 },
    layout: { kind: 'desktop-phone', gap: 60, phoneScale: 85, split: 40 },
    frame: { aspect: '16:9', padding: 80, radius: 14, shadow: 55 },
    backdrop: { kind: 'preset', id: 'slate' },
    blurs: [{ id: 'blur-1', x: 120, y: 340, w: 420, h: 28, strength: 24 }],
    annotations: [
      { id: 'note-1', kind: 'callout', x: 200, y: 120 },
      { id: 'note-2', kind: 'arrow', x1: 600, y1: 500, x2: 420, y2: 360 },
    ],
    annotationStyle: { color: '#e5484d', size: 18 },
    output: { format: 'webp', scale: 2 },
  };
}

/** A recipe exactly as Milestone 1 wrote it, before layouts and annotations existed. */
function milestoneOneRecipe(): Record<string, unknown> {
  return {
    version: 1,
    name: 'old-shot',
    source: { name: 'old.png', width: 800, height: 600 },
    frame: { aspect: 'auto', padding: 40, radius: 8, shadow: 30 },
    backdrop: { kind: 'color', hex: '#101216' },
    blurs: [{ id: 'blur-1', x: 10, y: 10, w: 100, h: 20, strength: 16 }],
    output: { format: 'png', scale: 1 },
  };
}

describe('parseRecipe: accepted input', () => {
  it('accepts a complete valid recipe unchanged', () => {
    const recipe = validRecipe();
    const result = parseRecipe(recipe);
    expect(result).toEqual({ ok: true, recipe });
  });

  it('accepts the default recipe', () => {
    expect(parseRecipe(createDefaultRecipe()).ok).toBe(true);
  });

  it('fills defaults when only the version is given', () => {
    const result = parseRecipe({ version: 1 });
    expect(result).toEqual({ ok: true, recipe: createDefaultRecipe() });
  });

  it('accepts every backdrop kind and normalises hex colours', () => {
    const transparent = parseRecipe({ version: 1, backdrop: { kind: 'transparent' } });
    expect(transparent.ok && transparent.recipe.backdrop).toEqual({ kind: 'transparent' });

    const color = parseRecipe({ version: 1, backdrop: { kind: 'color', hex: '#ABC' } });
    expect(color.ok && color.recipe.backdrop).toEqual({ kind: 'color', hex: '#aabbcc' });
  });

  it('gives blur regions an id when one is missing', () => {
    const result = parseRecipe({ version: 1, blurs: [{ x: 0, y: 0, w: 10, h: 10, strength: 20 }] });
    expect(result.ok && result.recipe.blurs[0]?.id).toBe('blur-1');
  });

  it('still reads a Milestone 1 recipe and fills in the newer fields', () => {
    const result = parseRecipe(milestoneOneRecipe());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.recipe.blurs).toHaveLength(1);
    expect(result.recipe.secondary).toBeNull();
    expect(result.recipe.layout).toEqual({ kind: 'single', gap: 48, phoneScale: 80, split: 50 });
    expect(result.recipe.annotations).toEqual([]);
    expect(result.recipe.annotationStyle).toEqual({ color: '#4c8dff', size: 14 });
  });

  it('fills layout defaults around a chosen kind', () => {
    const result = parseRecipe({ version: 1, layout: { kind: 'before-after' } });
    expect(result.ok && result.recipe.layout).toEqual({ kind: 'before-after', gap: 48, phoneScale: 80, split: 50 });
  });

  it('treats a null second image the same as none', () => {
    const result = parseRecipe({ version: 1, secondary: null });
    expect(result.ok && result.recipe.secondary).toBeNull();
  });

  it('gives annotations an id when one is missing and normalises the colour', () => {
    const result = parseRecipe({
      version: 1,
      annotations: [
        { kind: 'callout', x: 5, y: 6 },
        { kind: 'arrow', x1: 0, y1: 0, x2: 50, y2: 50 },
      ],
      annotationStyle: { color: '#F80' },
    });
    expect(result.ok && result.recipe.annotations.map((note) => note.id)).toEqual(['note-1', 'note-2']);
    expect(result.ok && result.recipe.annotationStyle).toEqual({ color: '#ff8800', size: 14 });
  });

  it('defaults a new shot to 2x output and a gentle blur', () => {
    expect(createDefaultRecipe().output).toEqual({ format: 'png', scale: 2 });
    expect(LIMITS.blurStrength.min).toBe(2);
    const result = parseRecipe({ version: 1, blurs: [{ x: 0, y: 0, w: 10, h: 10, strength: 4 }] });
    expect(result.ok && result.recipe.blurs[0]?.strength).toBe(4);
  });

  it('reads which screenshot a blur box is on, treating none as the main one', () => {
    const result = parseRecipe({
      version: 1,
      blurs: [
        { x: 0, y: 0, w: 10, h: 10, strength: 20 },
        { x: 0, y: 0, w: 10, h: 10, strength: 20, target: 'primary' },
        { x: 0, y: 0, w: 10, h: 10, strength: 20, target: 'secondary' },
      ],
    });
    expect(result.ok && result.recipe.blurs.map((blur) => blur.target)).toEqual([undefined, undefined, 'secondary']);
  });

  it('reads the own colour and size of an annotation and leaves them out when absent', () => {
    const result = parseRecipe({
      version: 1,
      annotations: [
        { kind: 'callout', x: 5, y: 6 },
        { kind: 'callout', x: -30, y: 900, color: '#F80', size: 30 },
        { kind: 'arrow', x1: 0, y1: 0, x2: 50, y2: 50, size: 9 },
      ],
    });
    expect(result.ok && result.recipe.annotations).toEqual([
      { id: 'note-1', kind: 'callout', x: 5, y: 6 },
      { id: 'note-2', kind: 'callout', x: -30, y: 900, color: '#ff8800', size: 30 },
      { id: 'note-3', kind: 'arrow', x1: 0, y1: 0, x2: 50, y2: 50, size: 9 },
    ]);
  });

  it('accepts boundary values', () => {
    const recipe = validRecipe();
    recipe.frame.padding = LIMITS.padding.max;
    recipe.frame.radius = LIMITS.radius.min;
    recipe.frame.shadow = LIMITS.shadow.max;
    recipe.blurs[0]!.strength = LIMITS.blurStrength.min;
    expect(parseRecipe(recipe).ok).toBe(true);
  });
});

describe('parseRecipe: rejected input', () => {
  it.each([null, undefined, 42, 'recipe', [], true])('rejects non-object input %j', (input) => {
    expect(paths(input)).toEqual(['']);
  });

  it('rejects a missing or unsupported version', () => {
    expect(paths({})).toEqual(['version']);
    expect(paths({ version: 2 })).toEqual(['version']);
    expect(paths({ version: '1' })).toEqual(['version']);
  });

  it('rejects unknown fields at every level with their path', () => {
    const recipe = {
      ...validRecipe(),
      colour: 'red',
      frame: { ...validRecipe().frame, paddng: 10 },
      output: { ...validRecipe().output, quality: 1 },
    };
    expect(paths(recipe).sort()).toEqual(['colour', 'frame.paddng', 'output.quality']);
  });

  it('rejects out-of-range and non-numeric frame values', () => {
    const base = validRecipe();
    expect(paths({ ...base, frame: { ...base.frame, padding: -1 } })).toEqual(['frame.padding']);
    expect(paths({ ...base, frame: { ...base.frame, padding: LIMITS.padding.max + 1 } })).toEqual([
      'frame.padding',
    ]);
    expect(paths({ ...base, frame: { ...base.frame, radius: '12' } })).toEqual(['frame.radius']);
    expect(paths({ ...base, frame: { ...base.frame, shadow: Number.NaN } })).toEqual(['frame.shadow']);
    expect(paths({ ...base, frame: { ...base.frame, shadow: Number.POSITIVE_INFINITY } })).toEqual([
      'frame.shadow',
    ]);
  });

  it('rejects unknown enum values', () => {
    const base = validRecipe();
    expect(paths({ ...base, frame: { ...base.frame, aspect: '4:3' } })).toEqual(['frame.aspect']);
    expect(paths({ ...base, output: { format: 'jpeg', scale: 1 } })).toEqual(['output.format']);
    expect(paths({ ...base, output: { format: 'png', scale: 3 } })).toEqual(['output.scale']);
  });

  it('rejects bad backdrops', () => {
    const base = validRecipe();
    expect(paths({ ...base, backdrop: { kind: 'preset', id: 'neon' } })).toEqual(['backdrop.id']);
    expect(paths({ ...base, backdrop: { kind: 'color', hex: 'blue' } })).toEqual(['backdrop.hex']);
    expect(paths({ ...base, backdrop: { kind: 'image' } })).toEqual(['backdrop.kind']);
    expect(paths({ ...base, backdrop: 'graphite' })).toEqual(['backdrop']);
  });

  it('rejects a weak privacy blur below the strength floor', () => {
    const base = validRecipe();
    const weak = { ...base.blurs[0]!, strength: LIMITS.blurStrength.min - 1 };
    expect(paths({ ...base, blurs: [weak] })).toEqual(['blurs[0].strength']);
  });

  it('reports the index of a broken blur region', () => {
    const base = validRecipe();
    const good = base.blurs[0]!;
    const blurs = [good, { ...good, id: 'blur-2', w: 0 }, { id: 'blur-3', x: 1, y: 1, w: 5, strength: 20 }];
    expect(paths({ ...base, blurs }).sort()).toEqual(['blurs[1].w', 'blurs[2].h']);
  });

  it('rejects duplicate blur ids and non-array blurs', () => {
    const base = validRecipe();
    const good = base.blurs[0]!;
    expect(paths({ ...base, blurs: [good, { ...good }] })).toEqual(['blurs[1].id']);
    expect(paths({ ...base, blurs: {} })).toEqual(['blurs']);
  });

  it('rejects too many blur regions', () => {
    const base = validRecipe();
    const blurs = Array.from({ length: LIMITS.maxBlurs + 1 }, (_, i) => ({
      id: `blur-${i + 1}`,
      x: 0,
      y: 0,
      w: 10,
      h: 10,
      strength: 20,
    }));
    expect(paths({ ...base, blurs })).toEqual(['blurs']);
  });

  it('rejects a bad source size', () => {
    const base = validRecipe();
    expect(paths({ ...base, source: { name: 'a', width: 0, height: 10 } })).toEqual(['source.width']);
    expect(paths({ ...base, source: { name: 'a', width: 10.5, height: 10 } })).toEqual(['source.width']);
    expect(paths({ ...base, source: { name: 'a', width: 10 } })).toEqual(['source.height']);
  });

  it('rejects bad layout settings by path', () => {
    const base = validRecipe();
    expect(paths({ ...base, layout: { ...base.layout, kind: 'grid' } })).toEqual(['layout.kind']);
    expect(paths({ ...base, layout: { ...base.layout, gap: LIMITS.layoutGap.max + 1 } })).toEqual(['layout.gap']);
    expect(paths({ ...base, layout: { ...base.layout, phoneScale: 10 } })).toEqual(['layout.phoneScale']);
    expect(paths({ ...base, layout: { ...base.layout, split: 99 } })).toEqual(['layout.split']);
    expect(paths({ ...base, layout: { ...base.layout, columns: 2 } })).toEqual(['layout.columns']);
    expect(paths({ ...base, layout: 'single' })).toEqual(['layout']);
  });

  it('rejects a bad second image', () => {
    const base = validRecipe();
    expect(paths({ ...base, secondary: { name: 'p', width: 0, height: 10 } })).toEqual(['secondary.width']);
    expect(paths({ ...base, secondary: { name: 'p', width: 10 } })).toEqual(['secondary.height']);
    expect(paths({ ...base, secondary: 'phone.png' })).toEqual(['secondary']);
  });

  it('rejects broken annotations with their index', () => {
    const base = validRecipe();
    const pin = { id: 'a', kind: 'callout', x: 1, y: 2 };
    expect(paths({ ...base, annotations: [pin, { id: 'b', kind: 'circle', x: 1, y: 2 }] })).toEqual([
      'annotations[1].kind',
    ]);
    expect(paths({ ...base, annotations: [{ id: 'a', kind: 'callout', x: 1 }] })).toEqual(['annotations[0].y']);
    expect(paths({ ...base, annotations: [{ id: 'a', kind: 'arrow', x1: 1, y1: 2, x2: '3', y2: 4 }] })).toEqual([
      'annotations[0].x2',
    ]);
    // A pin has no x1: fields from the other kind are unknown, not silently dropped.
    expect(paths({ ...base, annotations: [{ ...pin, x1: 4 }] })).toEqual(['annotations[0].x1']);
    expect(paths({ ...base, annotations: [pin, { ...pin }] })).toEqual(['annotations[1].id']);
    expect(paths({ ...base, annotations: {} })).toEqual(['annotations']);
  });

  it('rejects too many annotations', () => {
    const annotations = Array.from({ length: LIMITS.maxAnnotations + 1 }, (_, i) => ({
      id: `note-${i + 1}`,
      kind: 'callout',
      x: i,
      y: i,
    }));
    expect(paths({ ...validRecipe(), annotations })).toEqual(['annotations']);
  });

  it('rejects a bad blur target and a bad per-annotation colour or size', () => {
    const base = validRecipe();
    const blur = { id: 'b', x: 0, y: 0, w: 10, h: 10, strength: 20 };
    const pin = { id: 'a', kind: 'callout', x: 1, y: 2 };
    expect(paths({ ...base, blurs: [{ ...blur, target: 'phone' }] })).toEqual(['blurs[0].target']);
    expect(paths({ ...base, annotations: [{ ...pin, color: 'red' }] })).toEqual(['annotations[0].color']);
    expect(paths({ ...base, annotations: [{ ...pin, size: LIMITS.annotationSize.max + 1 }] })).toEqual([
      'annotations[0].size',
    ]);
    expect(paths({ ...base, annotations: [{ ...pin, size: '14' }] })).toEqual(['annotations[0].size']);
  });

  it('rejects a bad annotation style', () => {
    const base = validRecipe();
    expect(paths({ ...base, annotationStyle: { color: 'red', size: 14 } })).toEqual(['annotationStyle.color']);
    expect(paths({ ...base, annotationStyle: { color: '#fff', size: 2 } })).toEqual(['annotationStyle.size']);
    expect(paths({ ...base, annotationStyle: { color: '#fff', size: 14, font: 'x' } })).toEqual([
      'annotationStyle.font',
    ]);
  });

  it('collects every problem instead of stopping at the first', () => {
    const errors = errorsOf({ version: 3, frame: { padding: -5, radius: 999 }, output: { format: 'gif' } });
    expect(errors.map((e) => e.path).sort()).toEqual([
      'frame.padding',
      'frame.radius',
      'output.format',
      'version',
    ]);
    for (const issue of errors) expect(issue.message.length).toBeGreaterThan(0);
  });
});

describe('normalizeHex', () => {
  it('normalises valid colours', () => {
    expect(normalizeHex('#1C1E22')).toBe('#1c1e22');
    expect(normalizeHex('1c1e22')).toBe('#1c1e22');
    expect(normalizeHex(' #fff ')).toBe('#ffffff');
  });

  it('returns null for anything else', () => {
    expect(normalizeHex('')).toBeNull();
    expect(normalizeHex('#12')).toBeNull();
    expect(normalizeHex('#12345')).toBeNull();
    expect(normalizeHex('#gggggg')).toBeNull();
    expect(normalizeHex('rgb(0,0,0)')).toBeNull();
  });
});
