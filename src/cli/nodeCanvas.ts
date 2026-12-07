import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import { LIMITS, WEBP_QUALITY, type Canvas2DLike, type OutputFormat, type RenderEnv, type RenderSource } from '../core';
import { CliError } from './errors';

/**
 * The only file that knows about the Node canvas library. Everything the core
 * renderer needs from a host is provided here: images to draw, scratch
 * surfaces, and encoding.
 */

export interface LoadedSource extends RenderSource {
  /** File name without its folder, used as the recipe's source name. */
  name: string;
}

/** Reads and decodes an image file. Nothing leaves this machine. */
export async function loadSource(path: string, label: string): Promise<LoadedSource> {
  let bytes: Buffer;
  try {
    bytes = await readFile(path);
  } catch {
    throw new CliError(1, `${label} not found or not readable: ${path}`);
  }

  let image;
  try {
    image = await loadImage(bytes);
  } catch {
    throw new CliError(1, `${label} is not an image this tool can read: ${path}`);
  }

  const { width, height } = image;
  if (width < 1 || height < 1) throw new CliError(1, `${label} is empty: ${path}`);
  if (width > LIMITS.sourceSide.max || height > LIMITS.sourceSide.max) {
    throw new CliError(
      1,
      `${label} is ${width} x ${height} px. The limit is ${LIMITS.sourceSide.max} px per side: ${path}`,
    );
  }
  return { image, width, height, name: basename(path) };
}

export interface Surface {
  canvas: Canvas;
  ctx: Canvas2DLike;
}

export function createSurface(width: number, height: number): Surface {
  const canvas = createCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
  // The library's context has every method the core calls. The cast is only
  // needed because its ImageData type declares extra fields; the core hands
  // back the very object getImageData returned, so they are always present.
  return { canvas, ctx: canvas.getContext('2d') as unknown as Canvas2DLike };
}

/** A fresh render environment. Blur patches are cached for the length of one render. */
export function createRenderEnv(): RenderEnv {
  return {
    blurCache: new Map(),
    createScratch: (width, height) => createSurface(width, height),
  };
}

export async function encodeCanvas(canvas: Canvas, format: OutputFormat): Promise<Buffer> {
  if (format === 'webp') return canvas.encode('webp', Math.round(WEBP_QUALITY * 100));
  return canvas.encode('png');
}
