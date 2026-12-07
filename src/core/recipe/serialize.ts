import type { Backdrop, OxberryRecipe } from './schema';
import { parseRecipe, type ParseResult } from './validate';

function orderedBackdrop(backdrop: Backdrop): Backdrop {
  switch (backdrop.kind) {
    case 'preset':
      return { kind: 'preset', id: backdrop.id };
    case 'color':
      return { kind: 'color', hex: backdrop.hex };
    case 'transparent':
      return { kind: 'transparent' };
  }
}

/**
 * Serialises a recipe with a fixed key order and 2-space indentation, so the
 * same recipe always produces byte-identical text (clean diffs, stable hashes).
 */
export function stringifyRecipe(recipe: OxberryRecipe): string {
  const ordered: OxberryRecipe = {
    version: recipe.version,
    name: recipe.name,
    source: {
      name: recipe.source.name,
      width: recipe.source.width,
      height: recipe.source.height,
    },
    frame: {
      aspect: recipe.frame.aspect,
      padding: recipe.frame.padding,
      radius: recipe.frame.radius,
      shadow: recipe.frame.shadow,
    },
    backdrop: orderedBackdrop(recipe.backdrop),
    blurs: recipe.blurs.map((b) => ({ id: b.id, x: b.x, y: b.y, w: b.w, h: b.h, strength: b.strength })),
    output: { format: recipe.output.format, scale: recipe.output.scale },
  };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

/** Parses recipe text. Never throws: malformed JSON is reported as an issue. */
export function parseRecipeJson(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unknown error';
    return { ok: false, errors: [{ path: '', message: `Not valid JSON: ${detail}` }] };
  }
  return parseRecipe(data);
}
