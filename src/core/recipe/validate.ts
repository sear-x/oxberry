import {
  ASPECT_IDS,
  BLUR_MODES,
  BLUR_TARGETS,
  BACKDROP_PRESET_IDS,
  DEFAULT_ANNOTATION_STYLE,
  DEFAULT_BACKDROP,
  DEFAULT_FRAME,
  DEFAULT_LAYOUT,
  DEFAULT_NAME,
  DEFAULT_OUTPUT,
  DEFAULT_SOURCE,
  DEFAULT_SPOTLIGHT_DIM,
  FRAME_STYLES,
  LAYOUT_KINDS,
  LIMITS,
  OUTPUT_FORMATS,
  OUTPUT_SCALES,
  RECIPE_VERSION,
  TEXT_PILLS,
  type Annotation,
  type AnnotationStyle,
  type Backdrop,
  type BlurRegion,
  type FrameSettings,
  type LayoutSettings,
  type OutputSettings,
  type OxberryRecipe,
  type SourceInfo,
} from './schema';

export interface RecipeIssue {
  /** Dotted path to the offending value, e.g. "blurs[2].strength". Empty for the root. */
  path: string;
  message: string;
}

export type ParseResult =
  | { ok: true; recipe: OxberryRecipe }
  | { ok: false; errors: RecipeIssue[] };

type Json = Record<string, unknown>;

interface Range {
  min: number;
  max: number;
}

const HEX_PATTERN = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function join(path: string, key: string): string {
  return path ? `${path}.${key}` : key;
}

/** Unknown keys are rejected so a typo in a hand-written recipe is not silently ignored. */
function checkKeys(obj: Json, allowed: readonly string[], path: string, issues: RecipeIssue[]): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) {
      issues.push({ path: join(path, key), message: `Unknown field. Allowed: ${allowed.join(', ')}.` });
    }
  }
}

function readNumber(
  obj: Json,
  key: string,
  path: string,
  range: Range,
  fallback: number | undefined,
  issues: RecipeIssue[],
  integer = false,
): number {
  const value = obj[key];
  const at = join(path, key);
  if (value === undefined) {
    if (fallback !== undefined) return fallback;
    issues.push({ path: at, message: 'Required number is missing.' });
    return range.min;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    issues.push({ path: at, message: 'Must be a finite number.' });
    return fallback ?? range.min;
  }
  if (integer && !Number.isInteger(value)) {
    issues.push({ path: at, message: 'Must be a whole number.' });
    return fallback ?? range.min;
  }
  if (value < range.min || value > range.max) {
    issues.push({ path: at, message: `Must be between ${range.min} and ${range.max}.` });
    return fallback ?? range.min;
  }
  return value;
}

function readEnum<T extends string | number>(
  obj: Json,
  key: string,
  path: string,
  allowed: readonly T[],
  fallback: T,
  issues: RecipeIssue[],
): T {
  const value = obj[key];
  if (value === undefined) return fallback;
  if (!allowed.includes(value as T)) {
    issues.push({ path: join(path, key), message: `Must be one of: ${allowed.join(', ')}.` });
    return fallback;
  }
  return value as T;
}

function readName(obj: Json, key: string, path: string, fallback: string, issues: RecipeIssue[]): string {
  const value = obj[key];
  if (value === undefined) return fallback;
  if (typeof value !== 'string') {
    issues.push({ path: join(path, key), message: 'Must be a string.' });
    return fallback;
  }
  if (value.length > LIMITS.nameLength) {
    issues.push({ path: join(path, key), message: `Must be at most ${LIMITS.nameLength} characters.` });
    return fallback;
  }
  return value;
}

/** An optional string of at most `max` characters. Absent, or empty, reads as undefined. */
function readText(obj: Json, key: string, path: string, max: number, issues: RecipeIssue[]): string | undefined {
  const value = obj[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    issues.push({ path: join(path, key), message: 'Must be a string.' });
    return undefined;
  }
  if (value.length > max) {
    issues.push({ path: join(path, key), message: `Must be at most ${max} characters.` });
    return undefined;
  }
  // One line only: line breaks and tabs become spaces.
  const flat = value.replace(/[\r\n\t]+/g, ' ');
  return flat.length > 0 ? flat : undefined;
}

function readFlag(obj: Json, key: string, path: string, issues: RecipeIssue[]): boolean {
  const value = obj[key];
  if (value === undefined) return false;
  if (typeof value !== 'boolean') {
    issues.push({ path: join(path, key), message: 'Must be true or false.' });
    return false;
  }
  return value;
}

/** Returns a lowercase 6-digit hex colour, or null when the text is not a hex colour. */
export function normalizeHex(text: string): string | null {
  const trimmed = text.trim();
  const candidate = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  if (!HEX_PATTERN.test(candidate)) return null;
  const digits = candidate.slice(1).toLowerCase();
  if (digits.length === 6) return `#${digits}`;
  return `#${digits
    .split('')
    .map((d) => d + d)
    .join('')}`;
}

function parseSourceInfo(value: Json, path: string, issues: RecipeIssue[]): SourceInfo {
  checkKeys(value, ['name', 'width', 'height'], path, issues);
  return {
    name: readName(value, 'name', path, DEFAULT_SOURCE.name, issues),
    width: readNumber(value, 'width', path, LIMITS.sourceSide, undefined, issues, true),
    height: readNumber(value, 'height', path, LIMITS.sourceSide, undefined, issues, true),
  };
}

function parseSource(value: unknown, issues: RecipeIssue[]): SourceInfo {
  if (value === undefined) return { ...DEFAULT_SOURCE };
  if (!isRecord(value)) {
    issues.push({ path: 'source', message: 'Must be an object.' });
    return { ...DEFAULT_SOURCE };
  }
  return parseSourceInfo(value, 'source', issues);
}

function parseSecondary(value: unknown, issues: RecipeIssue[]): SourceInfo | null {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) {
    issues.push({ path: 'secondary', message: 'Must be an object or null.' });
    return null;
  }
  return parseSourceInfo(value, 'secondary', issues);
}

function parseLayout(value: unknown, issues: RecipeIssue[]): LayoutSettings {
  if (value === undefined) return { ...DEFAULT_LAYOUT };
  if (!isRecord(value)) {
    issues.push({ path: 'layout', message: 'Must be an object.' });
    return { ...DEFAULT_LAYOUT };
  }
  checkKeys(value, ['kind', 'gap', 'phoneScale', 'split'], 'layout', issues);
  return {
    kind: readEnum(value, 'kind', 'layout', LAYOUT_KINDS, DEFAULT_LAYOUT.kind, issues),
    gap: readNumber(value, 'gap', 'layout', LIMITS.layoutGap, DEFAULT_LAYOUT.gap, issues),
    phoneScale: readNumber(value, 'phoneScale', 'layout', LIMITS.phoneScale, DEFAULT_LAYOUT.phoneScale, issues),
    split: readNumber(value, 'split', 'layout', LIMITS.split, DEFAULT_LAYOUT.split, issues),
  };
}

function parseFrame(value: unknown, issues: RecipeIssue[]): FrameSettings {
  if (value === undefined) return { ...DEFAULT_FRAME };
  if (!isRecord(value)) {
    issues.push({ path: 'frame', message: 'Must be an object.' });
    return { ...DEFAULT_FRAME };
  }
  checkKeys(value, ['aspect', 'padding', 'radius', 'shadow', 'style', 'url', 'phoneBezel'], 'frame', issues);
  const style = readEnum(value, 'style', 'frame', FRAME_STYLES, 'none', issues);
  const url = readText(value, 'url', 'frame', LIMITS.textLength, issues);
  const phoneBezel = readFlag(value, 'phoneBezel', 'frame', issues);
  return {
    aspect: readEnum(value, 'aspect', 'frame', ASPECT_IDS, DEFAULT_FRAME.aspect, issues),
    padding: readNumber(value, 'padding', 'frame', LIMITS.padding, DEFAULT_FRAME.padding, issues),
    radius: readNumber(value, 'radius', 'frame', LIMITS.radius, DEFAULT_FRAME.radius, issues),
    shadow: readNumber(value, 'shadow', 'frame', LIMITS.shadow, DEFAULT_FRAME.shadow, issues),
    // Defaults are never written out, so older recipes re-save unchanged.
    ...(style !== 'none' ? { style } : {}),
    ...(url !== undefined ? { url } : {}),
    ...(phoneBezel ? { phoneBezel } : {}),
  };
}

/** Film grain of a backdrop. Zero is the default and is left out. */
function readGrain(value: Json, issues: RecipeIssue[]): { grain?: number } {
  if (value.grain === undefined) return {};
  const grain = readNumber(value, 'grain', 'backdrop', LIMITS.grain, 0, issues);
  return grain > 0 ? { grain } : {};
}

function parseBackdrop(value: unknown, issues: RecipeIssue[]): Backdrop {
  if (value === undefined) return { ...DEFAULT_BACKDROP };
  if (!isRecord(value)) {
    issues.push({ path: 'backdrop', message: 'Must be an object.' });
    return { ...DEFAULT_BACKDROP };
  }
  switch (value.kind) {
    case 'preset': {
      checkKeys(value, ['kind', 'id', 'grain'], 'backdrop', issues);
      if (!BACKDROP_PRESET_IDS.includes(value.id as never)) {
        issues.push({
          path: 'backdrop.id',
          message: `Must be one of: ${BACKDROP_PRESET_IDS.join(', ')}.`,
        });
        return { ...DEFAULT_BACKDROP };
      }
      return { kind: 'preset', id: value.id as (typeof BACKDROP_PRESET_IDS)[number], ...readGrain(value, issues) };
    }
    case 'color': {
      checkKeys(value, ['kind', 'hex', 'grain'], 'backdrop', issues);
      const hex = typeof value.hex === 'string' ? normalizeHex(value.hex) : null;
      if (!hex) {
        issues.push({ path: 'backdrop.hex', message: 'Must be a hex colour such as #1c1e22.' });
        return { ...DEFAULT_BACKDROP };
      }
      return { kind: 'color', hex, ...readGrain(value, issues) };
    }
    case 'transparent':
      checkKeys(value, ['kind'], 'backdrop', issues);
      return { kind: 'transparent' };
    default:
      issues.push({ path: 'backdrop.kind', message: 'Must be one of: preset, color, transparent.' });
      return { ...DEFAULT_BACKDROP };
  }
}

function parseBlurs(value: unknown, issues: RecipeIssue[]): BlurRegion[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    issues.push({ path: 'blurs', message: 'Must be an array.' });
    return [];
  }
  if (value.length > LIMITS.maxBlurs) {
    issues.push({ path: 'blurs', message: `At most ${LIMITS.maxBlurs} blur regions are allowed.` });
    return [];
  }
  const position: Range = { min: -LIMITS.sourceSide.max, max: LIMITS.sourceSide.max };
  const side: Range = { min: 1, max: LIMITS.sourceSide.max };
  const seen = new Set<string>();
  const regions: BlurRegion[] = [];

  value.forEach((entry: unknown, index: number) => {
    const path = `blurs[${index}]`;
    if (!isRecord(entry)) {
      issues.push({ path, message: 'Must be an object.' });
      return;
    }
    checkKeys(entry, ['id', 'x', 'y', 'w', 'h', 'strength', 'mode', 'target'], path, issues);

    const id = readId(entry, path, `blur-${index + 1}`, seen, issues);
    const target = readEnum(entry, 'target', path, BLUR_TARGETS, 'primary', issues);
    const mode = readEnum(entry, 'mode', path, BLUR_MODES, 'blur', issues);

    regions.push({
      id,
      x: readNumber(entry, 'x', path, position, undefined, issues),
      y: readNumber(entry, 'y', path, position, undefined, issues),
      w: readNumber(entry, 'w', path, side, undefined, issues),
      h: readNumber(entry, 'h', path, side, undefined, issues),
      strength: readNumber(entry, 'strength', path, LIMITS.blurStrength, undefined, issues),
      ...(mode !== 'blur' ? { mode } : {}),
      // The main screenshot is the default, so it is never written out.
      ...(target === 'secondary' ? { target } : {}),
    });
  });
  return regions;
}

/** Reads an optional id, falling back to a positional one, and reports duplicates. */
function readId(entry: Json, path: string, fallback: string, seen: Set<string>, issues: RecipeIssue[]): string {
  let id = fallback;
  if (entry.id !== undefined) {
    if (typeof entry.id !== 'string' || entry.id.length === 0 || entry.id.length > 64) {
      issues.push({ path: `${path}.id`, message: 'Must be a non-empty string of at most 64 characters.' });
    } else {
      id = entry.id;
    }
  }
  if (seen.has(id)) {
    issues.push({ path: `${path}.id`, message: `Duplicate id "${id}".` });
  }
  seen.add(id);
  return id;
}

/** The optional own colour and size of one annotation. Absent keys stay absent. */
function readNoteStyle(entry: Json, path: string, issues: RecipeIssue[]): Partial<AnnotationStyle> {
  const style: Partial<AnnotationStyle> = {};
  if (entry.color !== undefined) {
    const hex = typeof entry.color === 'string' ? normalizeHex(entry.color) : null;
    if (hex) style.color = hex;
    else issues.push({ path: `${path}.color`, message: 'Must be a hex colour such as #4c8dff.' });
  }
  if (entry.size !== undefined) {
    style.size = readNumber(entry, 'size', path, LIMITS.annotationSize, DEFAULT_ANNOTATION_STYLE.size, issues);
  }
  return style;
}

function parseAnnotations(value: unknown, issues: RecipeIssue[]): Annotation[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    issues.push({ path: 'annotations', message: 'Must be an array.' });
    return [];
  }
  if (value.length > LIMITS.maxAnnotations) {
    issues.push({ path: 'annotations', message: `At most ${LIMITS.maxAnnotations} annotations are allowed.` });
    return [];
  }
  const position: Range = { min: -LIMITS.sourceSide.max, max: LIMITS.sourceSide.max };
  const seen = new Set<string>();
  const annotations: Annotation[] = [];

  value.forEach((entry: unknown, index: number) => {
    const path = `annotations[${index}]`;
    if (!isRecord(entry)) {
      issues.push({ path, message: 'Must be an object.' });
      return;
    }
    const num = (key: string) => readNumber(entry, key, path, position, undefined, issues);
    switch (entry.kind) {
      case 'callout': {
        checkKeys(entry, ['id', 'kind', 'x', 'y', 'color', 'size'], path, issues);
        const id = readId(entry, path, `note-${index + 1}`, seen, issues);
        annotations.push({ id, kind: 'callout', x: num('x'), y: num('y'), ...readNoteStyle(entry, path, issues) });
        return;
      }
      case 'arrow': {
        checkKeys(entry, ['id', 'kind', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'color', 'size'], path, issues);
        const id = readId(entry, path, `note-${index + 1}`, seen, issues);
        const hasBend = entry.cx !== undefined || entry.cy !== undefined;
        annotations.push({
          id,
          kind: 'arrow',
          x1: num('x1'),
          y1: num('y1'),
          x2: num('x2'),
          y2: num('y2'),
          // A bend needs both numbers; a missing one is reported by num().
          ...(hasBend ? { cx: num('cx'), cy: num('cy') } : {}),
          ...readNoteStyle(entry, path, issues),
        });
        return;
      }
      case 'text': {
        checkKeys(entry, ['id', 'kind', 'x', 'y', 'text', 'color', 'size', 'pill'], path, issues);
        const id = readId(entry, path, `note-${index + 1}`, seen, issues);
        if (entry.text === undefined) issues.push({ path: `${path}.text`, message: 'Required text is missing.' });
        const pill = readEnum(entry, 'pill', path, [...TEXT_PILLS, 'none'] as const, 'none', issues);
        annotations.push({
          id,
          kind: 'text',
          x: num('x'),
          y: num('y'),
          text: readText(entry, 'text', path, LIMITS.textLength, issues) ?? '',
          ...readNoteStyle(entry, path, issues),
          ...(pill !== 'none' ? { pill } : {}),
        });
        return;
      }
      case 'spotlight': {
        checkKeys(entry, ['id', 'kind', 'x', 'y', 'w', 'h'], path, issues);
        const id = readId(entry, path, `note-${index + 1}`, seen, issues);
        const side: Range = { min: 1, max: LIMITS.sourceSide.max };
        annotations.push({
          id,
          kind: 'spotlight',
          x: num('x'),
          y: num('y'),
          w: readNumber(entry, 'w', path, side, undefined, issues),
          h: readNumber(entry, 'h', path, side, undefined, issues),
        });
        return;
      }
      default:
        issues.push({ path: `${path}.kind`, message: 'Must be one of: callout, arrow, text, spotlight.' });
    }
  });
  return annotations;
}

function parseAnnotationStyle(value: unknown, issues: RecipeIssue[]): AnnotationStyle {
  if (value === undefined) return { ...DEFAULT_ANNOTATION_STYLE };
  if (!isRecord(value)) {
    issues.push({ path: 'annotationStyle', message: 'Must be an object.' });
    return { ...DEFAULT_ANNOTATION_STYLE };
  }
  checkKeys(value, ['color', 'size', 'dim'], 'annotationStyle', issues);
  const dim =
    value.dim === undefined
      ? DEFAULT_SPOTLIGHT_DIM
      : readNumber(value, 'dim', 'annotationStyle', LIMITS.spotlightDim, DEFAULT_SPOTLIGHT_DIM, issues);
  let color = DEFAULT_ANNOTATION_STYLE.color;
  if (value.color !== undefined) {
    const hex = typeof value.color === 'string' ? normalizeHex(value.color) : null;
    if (hex) color = hex;
    else issues.push({ path: 'annotationStyle.color', message: 'Must be a hex colour such as #4c8dff.' });
  }
  return {
    color,
    size: readNumber(value, 'size', 'annotationStyle', LIMITS.annotationSize, DEFAULT_ANNOTATION_STYLE.size, issues),
    ...(dim !== DEFAULT_SPOTLIGHT_DIM ? { dim } : {}),
  };
}

function parseOutput(value: unknown, issues: RecipeIssue[]): OutputSettings {
  if (value === undefined) return { ...DEFAULT_OUTPUT };
  if (!isRecord(value)) {
    issues.push({ path: 'output', message: 'Must be an object.' });
    return { ...DEFAULT_OUTPUT };
  }
  checkKeys(value, ['format', 'scale'], 'output', issues);
  return {
    format: readEnum(value, 'format', 'output', OUTPUT_FORMATS, DEFAULT_OUTPUT.format, issues),
    scale: readEnum(value, 'scale', 'output', OUTPUT_SCALES, DEFAULT_OUTPUT.scale, issues),
  };
}

export const RECIPE_KEYS = [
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
] as const;

/**
 * Validates untrusted data (a pasted or imported recipe) and returns a complete
 * recipe with defaults filled in, or every problem found with its path.
 */
export function parseRecipe(input: unknown): ParseResult {
  if (!isRecord(input)) {
    return { ok: false, errors: [{ path: '', message: 'A recipe must be a JSON object.' }] };
  }
  const issues: RecipeIssue[] = [];
  checkKeys(input, RECIPE_KEYS, '', issues);

  if (input.version === undefined) {
    issues.push({ path: 'version', message: `Required. This build reads version ${RECIPE_VERSION}.` });
  } else if (input.version !== RECIPE_VERSION) {
    issues.push({
      path: 'version',
      message: `Unsupported version ${JSON.stringify(input.version)}. This build reads version ${RECIPE_VERSION}.`,
    });
  }

  const recipe: OxberryRecipe = {
    version: RECIPE_VERSION,
    name: readName(input, 'name', '', DEFAULT_NAME, issues),
    source: parseSource(input.source, issues),
    secondary: parseSecondary(input.secondary, issues),
    layout: parseLayout(input.layout, issues),
    frame: parseFrame(input.frame, issues),
    backdrop: parseBackdrop(input.backdrop, issues),
    blurs: parseBlurs(input.blurs, issues),
    annotations: parseAnnotations(input.annotations, issues),
    annotationStyle: parseAnnotationStyle(input.annotationStyle, issues),
    output: parseOutput(input.output, issues),
  };

  return issues.length > 0 ? { ok: false, errors: issues } : { ok: true, recipe };
}
