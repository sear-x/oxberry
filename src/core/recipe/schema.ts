/**
 * OxberryRecipe v1: the single description of a shot shared by the browser
 * studio and (from Milestone 2) the headless CLI.
 *
 * A recipe holds settings only. It never contains image pixels, so sharing a
 * recipe cannot leak the un-blurred screenshot.
 */

export const RECIPE_VERSION = 1 as const;

export const ASPECT_IDS = ['auto', '16:9', 'github-readme', '1:1'] as const;
export type AspectId = (typeof ASPECT_IDS)[number];

export const OUTPUT_FORMATS = ['png', 'webp'] as const;
export type OutputFormat = (typeof OUTPUT_FORMATS)[number];

export const OUTPUT_SCALES = [1, 2] as const;
export type OutputScale = (typeof OUTPUT_SCALES)[number];

export const BACKDROP_PRESET_IDS = [
  'graphite',
  'slate',
  'ink',
  'dusk',
  'mesh',
  'stone',
  'paper',
] as const;
export type BackdropPresetId = (typeof BACKDROP_PRESET_IDS)[number];

export interface SourceInfo {
  /** Display name of the screenshot the recipe was made with. */
  name: string;
  /** Source image width in pixels. */
  width: number;
  /** Source image height in pixels. */
  height: number;
}

export interface FrameSettings {
  aspect: AspectId;
  /** Space around the screenshot, in 1x layout pixels. */
  padding: number;
  /** Corner radius of the screenshot, in 1x layout pixels. */
  radius: number;
  /** Shadow intensity, 0 (none) to 100 (deep). */
  shadow: number;
}

export type Backdrop =
  | { kind: 'preset'; id: BackdropPresetId }
  | { kind: 'color'; hex: string }
  | { kind: 'transparent' };

export interface BlurRegion {
  id: string;
  /** Position and size in source-image pixels. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Blur radius in source-image pixels. */
  strength: number;
}

export interface OutputSettings {
  format: OutputFormat;
  scale: OutputScale;
}

export interface OxberryRecipe {
  version: typeof RECIPE_VERSION;
  /** Shot name, used for the export file name. */
  name: string;
  source: SourceInfo;
  frame: FrameSettings;
  backdrop: Backdrop;
  blurs: BlurRegion[];
  output: OutputSettings;
}

export const LIMITS = {
  padding: { min: 0, max: 400 },
  radius: { min: 0, max: 96 },
  shadow: { min: 0, max: 100 },
  /**
   * The floor is deliberate: a faint blur over a token or path can be
   * reversed, so a privacy blur is never allowed to be weak.
   */
  blurStrength: { min: 8, max: 64 },
  /** Smallest blur box side, in source pixels. */
  blurMinSize: 4,
  maxBlurs: 64,
  sourceSide: { min: 1, max: 16384 },
  nameLength: 120,
} as const;

export const DEFAULT_NAME = 'untitled-shot';
export const DEFAULT_BLUR_STRENGTH = 20;

export const DEFAULT_SOURCE: SourceInfo = { name: DEFAULT_NAME, width: 1280, height: 800 };
export const DEFAULT_FRAME: FrameSettings = { aspect: 'auto', padding: 64, radius: 12, shadow: 40 };
export const DEFAULT_BACKDROP: Backdrop = { kind: 'preset', id: 'graphite' };
export const DEFAULT_OUTPUT: OutputSettings = { format: 'png', scale: 1 };

export function createDefaultRecipe(source: SourceInfo = DEFAULT_SOURCE): OxberryRecipe {
  return {
    version: RECIPE_VERSION,
    name: DEFAULT_NAME,
    source: { ...source },
    frame: { ...DEFAULT_FRAME },
    backdrop: { ...DEFAULT_BACKDROP },
    blurs: [],
    output: { ...DEFAULT_OUTPUT },
  };
}
