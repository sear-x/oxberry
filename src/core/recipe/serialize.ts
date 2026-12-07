import type { Annotation, AnnotationStyle, Backdrop, BlurRegion, OxberryRecipe, SourceInfo } from './schema';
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

function orderedSource(source: SourceInfo): SourceInfo {
  return { name: source.name, width: source.width, height: source.height };
}

/** Optional fields are written only when set, so older recipes re-save byte for byte. */
function ownStyle(note: Annotation): Partial<AnnotationStyle> {
  return {
    ...(note.color !== undefined ? { color: note.color } : {}),
    ...(note.size !== undefined ? { size: note.size } : {}),
  };
}

function orderedAnnotation(note: Annotation): Annotation {
  return note.kind === 'callout'
    ? { id: note.id, kind: 'callout', x: note.x, y: note.y, ...ownStyle(note) }
    : { id: note.id, kind: 'arrow', x1: note.x1, y1: note.y1, x2: note.x2, y2: note.y2, ...ownStyle(note) };
}

function orderedBlur(blur: BlurRegion): BlurRegion {
  return {
    id: blur.id,
    x: blur.x,
    y: blur.y,
    w: blur.w,
    h: blur.h,
    strength: blur.strength,
    ...(blur.target === 'secondary' ? { target: blur.target } : {}),
  };
}

/**
 * Serialises a recipe with a fixed key order and 2-space indentation, so the
 * same recipe always produces byte-identical text (clean diffs, stable hashes).
 */
export function stringifyRecipe(recipe: OxberryRecipe): string {
  const ordered: OxberryRecipe = {
    version: recipe.version,
    name: recipe.name,
    source: orderedSource(recipe.source),
    secondary: recipe.secondary ? orderedSource(recipe.secondary) : null,
    layout: {
      kind: recipe.layout.kind,
      gap: recipe.layout.gap,
      phoneScale: recipe.layout.phoneScale,
      split: recipe.layout.split,
    },
    frame: {
      aspect: recipe.frame.aspect,
      padding: recipe.frame.padding,
      radius: recipe.frame.radius,
      shadow: recipe.frame.shadow,
    },
    backdrop: orderedBackdrop(recipe.backdrop),
    blurs: recipe.blurs.map(orderedBlur),
    annotations: recipe.annotations.map(orderedAnnotation),
    annotationStyle: { color: recipe.annotationStyle.color, size: recipe.annotationStyle.size },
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
