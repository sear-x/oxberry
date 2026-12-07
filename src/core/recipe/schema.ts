/**
 * OxberryRecipe v1: the single description of a shot shared by the browser
 * studio and the headless CLI.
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
  'midnight-aurora',
  'sunset-ember',
  'cobalt-studio',
  'emerald-mist',
  'warm-sand',
  'porcelain',
] as const;
export type BackdropPresetId = (typeof BACKDROP_PRESET_IDS)[number];

export const LAYOUT_KINDS = ['single', 'desktop-phone', 'before-after'] as const;
export type LayoutKind = (typeof LAYOUT_KINDS)[number];

export interface SourceInfo {
  /** Display name of the screenshot the recipe was made with. */
  name: string;
  /** Source image width in pixels. */
  width: number;
  /** Source image height in pixels. */
  height: number;
}

export const FRAME_STYLES = ['none', 'macos', 'windows', 'browser', 'glass'] as const;
export type FrameStyle = (typeof FRAME_STYLES)[number];

export interface FrameSettings {
  aspect: AspectId;
  /** Space around the screenshot, in 1x layout pixels. */
  padding: number;
  /** Corner radius of the screenshot, in 1x layout pixels. */
  radius: number;
  /** Shadow intensity, 0 (none) to 100 (deep). */
  shadow: number;
  /**
   * What surrounds the screenshot: nothing (a plain rounded card, the default
   * and what every older recipe means), a macOS title bar, a Windows 11 title
   * bar, a minimal browser bar, or a frosted glass rim. Left out when it is `none`.
   */
  style?: FrameStyle;
  /** Text shown in the address pill of the `browser` style. Left out when empty. */
  url?: string;
  /**
   * Wraps the phone screenshot in a phone bezel: the phone card of Desktop +
   * Phone, or a single tall shot. Left out when off.
   */
  phoneBezel?: boolean;
}

export type Backdrop =
  /** `grain` is film grain over the backdrop, 0 to 20 percent. Left out when 0. */
  | { kind: 'preset'; id: BackdropPresetId; grain?: number }
  | { kind: 'color'; hex: string; grain?: number }
  | { kind: 'transparent' };

export const BLUR_MODES = ['blur', 'pixelate', 'solid'] as const;
export type BlurMode = (typeof BLUR_MODES)[number];

export const BLUR_TARGETS = ['primary', 'secondary'] as const;
export type BlurTarget = (typeof BLUR_TARGETS)[number];

export interface BlurRegion {
  id: string;
  /** Position and size in pixels of the image the box belongs to (see `target`). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Blur radius, or mosaic block size, in pixels of that same image. Unused by `solid`. */
  strength: number;
  /**
   * How the box hides what is under it: a blur (the default, and what every
   * older recipe means), mosaic blocks, or an opaque bar. Left out when `blur`.
   */
  mode?: BlurMode;
  /**
   * Which screenshot the box hides: the main one (the default, and what every
   * older recipe means) or the second one. Left out when it is the main one.
   */
  target?: BlurTarget;
}

export interface LayoutSettings {
  kind: LayoutKind;
  /** Desktop + Phone: space between the two cards, in 1x layout pixels. */
  gap: number;
  /** Desktop + Phone: phone height as a percentage of the main screenshot height (above 100 is taller). */
  phoneScale: number;
  /** Before / After: divider position as a percentage of the card width. */
  split: number;
}

export interface CalloutAnnotation {
  id: string;
  kind: 'callout';
  /**
   * Pin centre in pixels of the main screenshot, measured from its top-left
   * corner. It may lie outside the screenshot (negative, or past its size) to
   * sit anywhere on the composition, e.g. on the phone card.
   */
  x: number;
  y: number;
  /** Own colour (lowercase 6-digit hex). Falls back to `annotationStyle.color`. */
  color?: string;
  /** Own pin radius in main-screenshot pixels. Falls back to `annotationStyle.size`. */
  size?: number;
}

export interface ArrowAnnotation {
  id: string;
  kind: 'arrow';
  /**
   * Tail (x1, y1) and head (x2, y2) in pixels of the main screenshot. Like a
   * pin, either end may lie outside it, so an arrow can cross between cards.
   */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /**
   * Optional bend: a point the arrow curves through on its way from tail to
   * head. Both are left out for a straight arrow.
   */
  cx?: number;
  cy?: number;
  /** Own colour (lowercase 6-digit hex). Falls back to `annotationStyle.color`. */
  color?: string;
  /** Own size in main-screenshot pixels. Falls back to `annotationStyle.size`. */
  size?: number;
}

export const TEXT_PILLS = ['dark', 'light'] as const;
export type TextPill = (typeof TEXT_PILLS)[number];

export interface TextAnnotation {
  id: string;
  kind: 'text';
  /** Top-left corner of the label, in pixels of the main screenshot. */
  x: number;
  y: number;
  /** One line of text. */
  text: string;
  /** Own text colour (lowercase 6-digit hex). Falls back to `annotationStyle.color`. */
  color?: string;
  /** Own size. Falls back to `annotationStyle.size`; the letters are drawn larger than a pin of that size. */
  size?: number;
  /** Optional rounded backing behind the text. Left out for bare text. */
  pill?: TextPill;
}

export interface SpotlightAnnotation {
  id: string;
  kind: 'spotlight';
  /**
   * The region kept bright, in pixels of the main screenshot. While a recipe
   * has any spotlight, every screenshot card is dimmed outside of them.
   */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Callout pins are numbered 1, 2, 3... by their order in the list. */
export type Annotation = CalloutAnnotation | ArrowAnnotation | TextAnnotation | SpotlightAnnotation;

/** The annotation kinds that carry their own colour and size. */
export type StyledAnnotation = CalloutAnnotation | ArrowAnnotation | TextAnnotation;

/** The look of annotations that do not carry their own colour or size. */
export interface AnnotationStyle {
  /** Lowercase 6-digit hex colour. */
  color: string;
  /** Pin radius in source-image pixels; arrows and text scale from the same value. */
  size: number;
  /** How dark a spotlight makes everything outside it, 10 to 90 percent. Left out at the default. */
  dim?: number;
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
  /** The second screenshot of a multi-shot layout, or null when there is none. */
  secondary: SourceInfo | null;
  layout: LayoutSettings;
  frame: FrameSettings;
  backdrop: Backdrop;
  blurs: BlurRegion[];
  annotations: Annotation[];
  annotationStyle: AnnotationStyle;
  output: OutputSettings;
}

export const LIMITS = {
  padding: { min: 0, max: 400 },
  radius: { min: 0, max: 96 },
  shadow: { min: 0, max: 100 },
  /**
   * The floor is low so small UI text can be blurred without a giant smudge.
   * A faint blur over a short token can be reversed, so the choice of a
   * strong enough value is left to the person making the shot.
   */
  blurStrength: { min: 2, max: 64 },
  /** Smallest blur box side, in source pixels. */
  blurMinSize: 4,
  maxBlurs: 64,
  layoutGap: { min: 0, max: 240 },
  phoneScale: { min: 40, max: 200 },
  split: { min: 10, max: 90 },
  annotationSize: { min: 8, max: 48 },
  maxAnnotations: 64,
  /** Film grain over the backdrop, in percent. */
  grain: { min: 0, max: 20 },
  /** Longest text label and browser address, in characters. */
  textLength: 120,
  /** Smallest spotlight side, in source pixels. */
  spotlightMinSize: 8,
  spotlightDim: { min: 10, max: 90 },
  /** Shortest arrow, in source pixels. Anything shorter is treated as a stray click. */
  arrowMinLength: 8,
  sourceSide: { min: 1, max: 16384 },
  nameLength: 120,
} as const;

export const DEFAULT_NAME = 'untitled-shot';
export const DEFAULT_BLUR_STRENGTH = 10;

export const DEFAULT_SOURCE: SourceInfo = { name: DEFAULT_NAME, width: 1280, height: 800 };
export const DEFAULT_FRAME: FrameSettings = { aspect: 'auto', padding: 64, radius: 12, shadow: 40 };
export const DEFAULT_BACKDROP: Backdrop = { kind: 'preset', id: 'graphite' };
export const DEFAULT_OUTPUT: OutputSettings = { format: 'png', scale: 2 };
export const DEFAULT_LAYOUT: LayoutSettings = { kind: 'single', gap: 48, phoneScale: 80, split: 50 };
export const DEFAULT_ANNOTATION_STYLE: AnnotationStyle = { color: '#4c8dff', size: 14 };
export const DEFAULT_SPOTLIGHT_DIM = 55;
export const DEFAULT_FRAME_STYLE: FrameStyle = 'none';
export const DEFAULT_BLUR_MODE: BlurMode = 'blur';

export function createDefaultRecipe(source: SourceInfo = DEFAULT_SOURCE): OxberryRecipe {
  return {
    version: RECIPE_VERSION,
    name: DEFAULT_NAME,
    source: { ...source },
    secondary: null,
    layout: { ...DEFAULT_LAYOUT },
    frame: { ...DEFAULT_FRAME },
    backdrop: { ...DEFAULT_BACKDROP },
    blurs: [],
    annotations: [],
    annotationStyle: { ...DEFAULT_ANNOTATION_STYLE },
    output: { ...DEFAULT_OUTPUT },
  };
}
