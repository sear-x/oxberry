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
    frame: { aspect: '16:9', padding: 80, radius: 14, shadow: 55 },
    backdrop: { kind: 'preset', id: 'slate' },
    blurs: [{ id: 'blur-1', x: 120, y: 340, w: 420, h: 28, strength: 24 }],
    output: { format: 'webp', scale: 2 },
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
