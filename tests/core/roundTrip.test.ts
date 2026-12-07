import { describe, expect, it } from 'vitest';
import {
  BACKDROP_PRESET_IDS,
  createDefaultRecipe,
  parseRecipeJson,
  stringifyRecipe,
  type Backdrop,
  type OxberryRecipe,
} from '../../src/core';

function roundTrip(recipe: OxberryRecipe): OxberryRecipe {
  const result = parseRecipeJson(stringifyRecipe(recipe));
  if (!result.ok) throw new Error(`Round trip failed: ${JSON.stringify(result.errors)}`);
  return result.recipe;
}

function fullRecipe(backdrop: Backdrop): OxberryRecipe {
  return {
    version: 1,
    name: 'launch shot v2',
    source: { name: 'Screenshot 2026-12-07.png', width: 2559, height: 1439 },
    frame: { aspect: 'github-readme', padding: 96, radius: 18, shadow: 72 },
    backdrop,
    blurs: [
      { id: 'blur-1', x: 40, y: 60, w: 300, h: 24, strength: 20 },
      { id: 'blur-2', x: 800.5, y: 12.25, w: 120, h: 18, strength: 64 },
    ],
    output: { format: 'webp', scale: 2 },
  };
}

describe('recipe JSON round trip', () => {
  it('returns an identical default recipe', () => {
    const recipe = createDefaultRecipe();
    expect(roundTrip(recipe)).toEqual(recipe);
  });

  it('returns an identical recipe for every backdrop', () => {
    const backdrops: Backdrop[] = [
      { kind: 'transparent' },
      { kind: 'color', hex: '#1c1e22' },
      ...BACKDROP_PRESET_IDS.map((id): Backdrop => ({ kind: 'preset', id })),
    ];
    for (const backdrop of backdrops) {
      const recipe = fullRecipe(backdrop);
      expect(roundTrip(recipe)).toEqual(recipe);
    }
  });

  it('is stable: a second round trip produces the same text', () => {
    const first = stringifyRecipe(fullRecipe({ kind: 'preset', id: 'mesh' }));
    const second = stringifyRecipe(roundTrip(fullRecipe({ kind: 'preset', id: 'mesh' })));
    expect(second).toBe(first);
  });

  it('writes keys in a fixed order regardless of how the object was built', () => {
    const tidy = fullRecipe({ kind: 'color', hex: '#112233' });
    const shuffled = {
      output: { scale: tidy.output.scale, format: tidy.output.format },
      blurs: tidy.blurs.map((b) => ({ strength: b.strength, h: b.h, w: b.w, y: b.y, x: b.x, id: b.id })),
      backdrop: { hex: '#112233', kind: 'color' },
      frame: { shadow: 72, radius: 18, padding: 96, aspect: 'github-readme' },
      source: { height: 1439, width: 2559, name: tidy.source.name },
      name: tidy.name,
      version: 1,
    } as OxberryRecipe;
    expect(stringifyRecipe(shuffled)).toBe(stringifyRecipe(tidy));
    expect(Object.keys(JSON.parse(stringifyRecipe(shuffled)))).toEqual([
      'version',
      'name',
      'source',
      'frame',
      'backdrop',
      'blurs',
      'output',
    ]);
  });

  it('does not write anything beyond the schema', () => {
    const withExtra = { ...fullRecipe({ kind: 'transparent' }), secret: 'C:/Users/me' } as OxberryRecipe;
    expect(stringifyRecipe(withExtra)).not.toContain('secret');
  });

  it('ends with a newline and uses two-space indentation', () => {
    const text = stringifyRecipe(createDefaultRecipe());
    expect(text.endsWith('}\n')).toBe(true);
    expect(text.split('\n')[1]).toBe('  "version": 1,');
  });
});

describe('parseRecipeJson', () => {
  it('fills defaults for a minimal recipe', () => {
    const result = parseRecipeJson('{ "version": 1, "frame": { "padding": 120 } }');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.recipe.frame).toEqual({ ...createDefaultRecipe().frame, padding: 120 });
      expect(result.recipe.blurs).toEqual([]);
    }
  });

  it('reports malformed JSON without throwing', () => {
    const result = parseRecipeJson('{ "version": 1, ');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]?.message).toMatch(/^Not valid JSON/);
    }
  });

  it('reports schema problems from valid JSON', () => {
    const result = parseRecipeJson('{ "version": 1, "output": { "format": "gif" } }');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]?.path).toBe('output.format');
  });
});
