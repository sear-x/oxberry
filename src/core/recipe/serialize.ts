import {
  DEFAULT_SPOTLIGHT_DIM,
  type Annotation,
  type AnnotationStyle,
  type Backdrop,
  type BlurRegion,
  type FrameSettings,
  type OxberryRecipe,
  type SourceInfo,
  type StyledAnnotation,
} from './schema';
import { parseRecipe, type ParseResult } from './validate';

function grainOf(grain: number | undefined): { grain?: number } {
  return grain !== undefined && grain > 0 ? { grain } : {};
}

function orderedBackdrop(backdrop: Backdrop): Backdrop {
  switch (backdrop.kind) {
    case 'preset':
      return { kind: 'preset', id: backdrop.id, ...grainOf(backdrop.grain) };
    case 'color':
      return { kind: 'color', hex: backdrop.hex, ...grainOf(backdrop.grain) };
    case 'transparent':
      return { kind: 'transparent' };
  }
}

function orderedSource(source: SourceInfo): SourceInfo {
  return { name: source.name, width: source.width, height: source.height };
}

/** Optional fields are written only when set, so older recipes re-save byte for byte. */
function ownStyle(note: StyledAnnotation): Partial<AnnotationStyle> {
  return {
    ...(note.color !== undefined ? { color: note.color } : {}),
    ...(note.size !== undefined ? { size: note.size } : {}),
  };
}

function orderedAnnotation(note: Annotation): Annotation {
  switch (note.kind) {
    case 'callout':
      return { id: note.id, kind: 'callout', x: note.x, y: note.y, ...ownStyle(note) };
    case 'arrow':
      return {
        id: note.id,
        kind: 'arrow',
        x1: note.x1,
        y1: note.y1,
        x2: note.x2,
        y2: note.y2,
        ...(note.cx !== undefined && note.cy !== undefined ? { cx: note.cx, cy: note.cy } : {}),
        ...ownStyle(note),
      };
    case 'text':
      return {
        id: note.id,
        kind: 'text',
        x: note.x,
        y: note.y,
        text: note.text,
        ...ownStyle(note),
        ...(note.pill !== undefined ? { pill: note.pill } : {}),
      };
    case 'spotlight':
      return { id: note.id, kind: 'spotlight', x: note.x, y: note.y, w: note.w, h: note.h };
  }
}

function orderedFrame(frame: FrameSettings): FrameSettings {
  return {
    aspect: frame.aspect,
    padding: frame.padding,
    radius: frame.radius,
    shadow: frame.shadow,
    ...(frame.style !== undefined && frame.style !== 'none' ? { style: frame.style } : {}),
    ...(frame.url ? { url: frame.url } : {}),
    ...(frame.phoneBezel ? { phoneBezel: true } : {}),
  };
}

function orderedBlur(blur: BlurRegion): BlurRegion {
  return {
    id: blur.id,
    x: blur.x,
    y: blur.y,
    w: blur.w,
    h: blur.h,
    strength: blur.strength,
    ...(blur.mode !== undefined && blur.mode !== 'blur' ? { mode: blur.mode } : {}),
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
    frame: orderedFrame(recipe.frame),
    backdrop: orderedBackdrop(recipe.backdrop),
    blurs: recipe.blurs.map(orderedBlur),
    annotations: recipe.annotations.map(orderedAnnotation),
    annotationStyle: {
      color: recipe.annotationStyle.color,
      size: recipe.annotationStyle.size,
      ...(recipe.annotationStyle.dim !== undefined && recipe.annotationStyle.dim !== DEFAULT_SPOTLIGHT_DIM
        ? { dim: recipe.annotationStyle.dim }
        : {}),
    },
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
