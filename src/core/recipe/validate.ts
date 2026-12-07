import {
  ASPECT_IDS,
  BACKDROP_PRESET_IDS,
  DEFAULT_BACKDROP,
  DEFAULT_FRAME,
  DEFAULT_NAME,
  DEFAULT_OUTPUT,
  DEFAULT_SOURCE,
  LIMITS,
  OUTPUT_FORMATS,
  OUTPUT_SCALES,
  RECIPE_VERSION,
  type Backdrop,
  type BlurRegion,
  type FrameSettings,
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

function parseSource(value: unknown, issues: RecipeIssue[]): SourceInfo {
  if (value === undefined) return { ...DEFAULT_SOURCE };
  if (!isRecord(value)) {
    issues.push({ path: 'source', message: 'Must be an object.' });
    return { ...DEFAULT_SOURCE };
  }
  checkKeys(value, ['name', 'width', 'height'], 'source', issues);
  return {
    name: readName(value, 'name', 'source', DEFAULT_SOURCE.name, issues),
    width: readNumber(value, 'width', 'source', LIMITS.sourceSide, undefined, issues, true),
    height: readNumber(value, 'height', 'source', LIMITS.sourceSide, undefined, issues, true),
  };
}

function parseFrame(value: unknown, issues: RecipeIssue[]): FrameSettings {
  if (value === undefined) return { ...DEFAULT_FRAME };
  if (!isRecord(value)) {
    issues.push({ path: 'frame', message: 'Must be an object.' });
    return { ...DEFAULT_FRAME };
  }
  checkKeys(value, ['aspect', 'padding', 'radius', 'shadow'], 'frame', issues);
  return {
    aspect: readEnum(value, 'aspect', 'frame', ASPECT_IDS, DEFAULT_FRAME.aspect, issues),
    padding: readNumber(value, 'padding', 'frame', LIMITS.padding, DEFAULT_FRAME.padding, issues),
    radius: readNumber(value, 'radius', 'frame', LIMITS.radius, DEFAULT_FRAME.radius, issues),
    shadow: readNumber(value, 'shadow', 'frame', LIMITS.shadow, DEFAULT_FRAME.shadow, issues),
  };
}

function parseBackdrop(value: unknown, issues: RecipeIssue[]): Backdrop {
  if (value === undefined) return { ...DEFAULT_BACKDROP };
  if (!isRecord(value)) {
    issues.push({ path: 'backdrop', message: 'Must be an object.' });
    return { ...DEFAULT_BACKDROP };
  }
  switch (value.kind) {
    case 'preset': {
      checkKeys(value, ['kind', 'id'], 'backdrop', issues);
      if (!BACKDROP_PRESET_IDS.includes(value.id as never)) {
        issues.push({
          path: 'backdrop.id',
          message: `Must be one of: ${BACKDROP_PRESET_IDS.join(', ')}.`,
        });
        return { ...DEFAULT_BACKDROP };
      }
      return { kind: 'preset', id: value.id as (typeof BACKDROP_PRESET_IDS)[number] };
    }
    case 'color': {
      checkKeys(value, ['kind', 'hex'], 'backdrop', issues);
      const hex = typeof value.hex === 'string' ? normalizeHex(value.hex) : null;
      if (!hex) {
        issues.push({ path: 'backdrop.hex', message: 'Must be a hex colour such as #1c1e22.' });
        return { ...DEFAULT_BACKDROP };
      }
      return { kind: 'color', hex };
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
    checkKeys(entry, ['id', 'x', 'y', 'w', 'h', 'strength'], path, issues);

    let id = `blur-${index + 1}`;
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

    regions.push({
      id,
      x: readNumber(entry, 'x', path, position, undefined, issues),
      y: readNumber(entry, 'y', path, position, undefined, issues),
      w: readNumber(entry, 'w', path, side, undefined, issues),
      h: readNumber(entry, 'h', path, side, undefined, issues),
      strength: readNumber(entry, 'strength', path, LIMITS.blurStrength, undefined, issues),
    });
  });
  return regions;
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

/**
 * Validates untrusted data (a pasted or imported recipe) and returns a complete
 * recipe with defaults filled in, or every problem found with its path.
 */
export function parseRecipe(input: unknown): ParseResult {
  if (!isRecord(input)) {
    return { ok: false, errors: [{ path: '', message: 'A recipe must be a JSON object.' }] };
  }
  const issues: RecipeIssue[] = [];
  checkKeys(input, ['version', 'name', 'source', 'frame', 'backdrop', 'blurs', 'output'], '', issues);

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
    frame: parseFrame(input.frame, issues),
    backdrop: parseBackdrop(input.backdrop, issues),
    blurs: parseBlurs(input.blurs, issues),
    output: parseOutput(input.output, issues),
  };

  return issues.length > 0 ? { ok: false, errors: issues } : { ok: true, recipe };
}
