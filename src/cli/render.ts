import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import {
  exportFileName,
  extensionFor,
  fitRecipeToSources,
  layoutForRecipe,
  parseRecipeJson,
  renderRecipe,
  type LayoutKind,
  type OutputFormat,
  type OutputScale,
  type OxberryRecipe,
} from '../core';
import { formatFromPath } from './args';
import { CliError } from './errors';
import { createRenderEnv, createSurface, encodeCanvas, ensureLabelFont, loadSource } from './nodeCanvas';

/** Largest canvas side the Skia backend allocates reliably. */
const MAX_OUTPUT_SIDE = 32767;
const BYTE_ORDER_MARK = 0xfeff;

export interface RenderOptions {
  recipePath: string;
  imagePath: string;
  secondaryPath?: string | null;
  /** Output file. Without it the name comes from the recipe and lands in `cwd`. */
  outPath?: string | null;
  format?: OutputFormat | null;
  scale?: OutputScale | null;
  /** Folder that relative paths are resolved against. */
  cwd?: string;
}

export interface RenderResult {
  outPath: string;
  width: number;
  height: number;
  bytes: number;
  format: OutputFormat;
  scale: OutputScale;
  /** The layout that was actually drawn. */
  layout: LayoutKind;
  warnings: string[];
}

async function readRecipe(path: string): Promise<OxberryRecipe> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch {
    throw new CliError(1, `Recipe not found or not readable: ${path}`);
  }
  // Editors on Windows often save JSON with a byte-order mark.
  const result = parseRecipeJson(text.charCodeAt(0) === BYTE_ORDER_MARK ? text.slice(1) : text);
  if (!result.ok) {
    throw new CliError(
      2,
      `Invalid recipe: ${path}`,
      result.errors.map((issue) => (issue.path ? `${issue.path}: ${issue.message}` : issue.message)),
    );
  }
  return result.recipe;
}

/**
 * Renders a recipe file to an image file with the shared core engine: the same
 * layout maths, blur and drawing calls the studio uses.
 */
export async function renderToFile(options: RenderOptions): Promise<RenderResult> {
  const cwd = options.cwd ?? process.cwd();
  const warnings: string[] = [];

  const parsed = await readRecipe(resolve(cwd, options.recipePath));
  const primary = await loadSource(resolve(cwd, options.imagePath), 'Image');
  const secondary = options.secondaryPath
    ? await loadSource(resolve(cwd, options.secondaryPath), 'Secondary image')
    : null;

  const format = options.format ?? (options.outPath ? formatFromPath(options.outPath) : null) ?? parsed.output.format;
  const scale = options.scale ?? parsed.output.scale;
  const recipe = fitRecipeToSources({ ...parsed, output: { format, scale } }, primary, secondary);

  if (recipe.layout.kind !== 'single' && !secondary) {
    warnings.push(
      `The recipe layout is "${recipe.layout.kind}" but no --secondary image was given. Rendered as a single shot.`,
    );
  }
  if (recipe.layout.kind === 'single' && secondary) {
    warnings.push('The recipe layout is "single", so the --secondary image was not used.');
  }

  const layout = layoutForRecipe(recipe, primary, secondary);
  if (layout.output.width > MAX_OUTPUT_SIDE || layout.output.height > MAX_OUTPUT_SIDE) {
    throw new CliError(
      1,
      `The output would be ${layout.output.width} x ${layout.output.height} px, above the ${MAX_OUTPUT_SIDE} px limit.`,
    );
  }

  // Only shots that contain text need the label font.
  const hasText =
    recipe.annotations.some((note) => note.kind === 'text') ||
    (recipe.frame.style === 'browser' && Boolean(recipe.frame.url));
  if (hasText && !ensureLabelFont()) {
    warnings.push('The label font could not be loaded, so text was drawn in a system font. Run "npm install".');
  }

  const target = createSurface(layout.output.width, layout.output.height);
  renderRecipe(target.ctx, primary, recipe, createRenderEnv(), secondary);
  const bytes = await encodeCanvas(target.canvas, format);

  let outPath = resolve(cwd, options.outPath ?? exportFileName(recipe.name, format, scale));
  if (extname(outPath) === '') outPath += `.${extensionFor(format)}`;
  try {
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, bytes);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown error';
    throw new CliError(1, `Could not write ${outPath}: ${reason}`);
  }

  return {
    outPath,
    width: layout.output.width,
    height: layout.output.height,
    bytes: bytes.byteLength,
    format,
    scale,
    layout: layout.kind,
    warnings,
  };
}
