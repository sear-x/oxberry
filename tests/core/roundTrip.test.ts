import { describe, expect, it } from 'vitest';
import {
  BACKDROP_PRESET_IDS,
  createDefaultRecipe,
  parseRecipeJson,
  RECIPE_KEYS,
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
    secondary: { name: 'phone.png', width: 1170, height: 2532 },
    layout: { kind: 'before-after', gap: 32, phoneScale: 70, split: 35 },
    frame: { aspect: 'github-readme', padding: 96, radius: 18, shadow: 72 },
    backdrop,
    blurs: [
      { id: 'blur-1', x: 40, y: 60, w: 300, h: 24, strength: 20 },
      { id: 'blur-2', x: 800.5, y: 12.25, w: 120, h: 18, strength: 64 },
    ],
    annotations: [
      { id: 'note-1', kind: 'callout', x: 320, y: 200 },
      { id: 'note-2', kind: 'arrow', x1: 900, y1: 700, x2: 640.5, y2: 420 },
      { id: 'note-3', kind: 'callout', x: 1200, y: 90 },
    ],
    annotationStyle: { color: '#f5a524', size: 22 },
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
      annotationStyle: { size: 22, color: '#f5a524' },
      annotations: [
        { y: 200, x: 320, kind: 'callout', id: 'note-1' },
        { y2: 420, x2: 640.5, y1: 700, x1: 900, kind: 'arrow', id: 'note-2' },
        { y: 90, x: 1200, kind: 'callout', id: 'note-3' },
      ],
      blurs: tidy.blurs.map((b) => ({ strength: b.strength, h: b.h, w: b.w, y: b.y, x: b.x, id: b.id })),
      backdrop: { hex: '#112233', kind: 'color' },
      frame: { shadow: 72, radius: 18, padding: 96, aspect: 'github-readme' },
      layout: { split: 35, phoneScale: 70, gap: 32, kind: 'before-after' },
      secondary: { height: 2532, width: 1170, name: 'phone.png' },
      source: { height: 1439, width: 2559, name: tidy.source.name },
      name: tidy.name,
      version: 1,
    } as OxberryRecipe;
    expect(stringifyRecipe(shuffled)).toBe(stringifyRecipe(tidy));
    expect(Object.keys(JSON.parse(stringifyRecipe(shuffled)))).toEqual([...RECIPE_KEYS]);
    expect([...RECIPE_KEYS]).toEqual([
      'version',
      'name',
      'source',
      'secondary',
      'layout',
      'frame',
      'backdrop',
      'blurs',
      'annotations',
      'annotationStyle',
      'output',
    ]);
  });

  it('keeps the per-item fields and writes them only where they are set', () => {
    const recipe: OxberryRecipe = {
      ...fullRecipe({ kind: 'transparent' }),
      blurs: [
        { id: 'blur-1', x: 40, y: 60, w: 300, h: 24, strength: 4 },
        { id: 'blur-2', x: 10, y: 900, w: 500, h: 60, strength: 48, target: 'secondary' },
      ],
      annotations: [
        { id: 'note-1', kind: 'callout', x: 320, y: 200 },
        { id: 'note-2', kind: 'callout', x: -40, y: 2600, color: '#e5484d', size: 30 },
        { id: 'note-3', kind: 'arrow', x1: 900, y1: 700, x2: 3100, y2: 420, color: '#ffffff' },
      ],
    };
    expect(roundTrip(recipe)).toEqual(recipe);

    const written = JSON.parse(stringifyRecipe(recipe));
    expect(Object.keys(written.blurs[0])).toEqual(['id', 'x', 'y', 'w', 'h', 'strength']);
    expect(Object.keys(written.blurs[1])).toEqual(['id', 'x', 'y', 'w', 'h', 'strength', 'target']);
    expect(Object.keys(written.annotations[0])).toEqual(['id', 'kind', 'x', 'y']);
    expect(Object.keys(written.annotations[1])).toEqual(['id', 'kind', 'x', 'y', 'color', 'size']);
    expect(Object.keys(written.annotations[2])).toEqual(['id', 'kind', 'x1', 'y1', 'x2', 'y2', 'color']);
  });

  it('re-saves a recipe written before the per-item fields existed byte for byte', () => {
    const old = stringifyRecipe(fullRecipe({ kind: 'preset', id: 'graphite' }));
    expect(old).not.toMatch(/"target"|"color": "#[0-9a-f]{6}",\n\s+"size": \d+\n\s+}\n\s+]/);
    expect(stringifyRecipe(roundTrip(fullRecipe({ kind: 'preset', id: 'graphite' })))).toBe(old);
    // "primary" is the default, so it is never written, even when given.
    const explicit = { ...fullRecipe({ kind: 'preset', id: 'graphite' }) };
    explicit.blurs = explicit.blurs.map((blur) => ({ ...blur, target: 'primary' as const }));
    expect(stringifyRecipe(roundTrip(explicit))).toBe(old);
  });

  it('writes a missing second image as null', () => {
    const text = stringifyRecipe(createDefaultRecipe());
    expect(JSON.parse(text).secondary).toBeNull();
    expect(roundTrip(createDefaultRecipe()).secondary).toBeNull();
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
