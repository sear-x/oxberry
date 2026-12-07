import { clamp } from '../geometry';
import { LIMITS } from '../recipe/schema';
import type { Canvas2DLike, RenderEnv } from '../render/types';

/** Side of the repeating grain tile, in output pixels. */
export const GRAIN_TILE = 128;
/** Opacity of the strongest speck at 100 percent grain. */
const GRAIN_GAIN = 0.55;
const GRAIN_SEED = 0x0b5e55ed;

/** A small, fast, seedable random number generator (mulberry32). Same seed, same numbers, on every machine. */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fills RGBA bytes with film grain: every pixel is a white or a black speck
 * whose opacity is random, up to a ceiling set by `percent` (0 to 20). Laid
 * over a gradient it breaks up banding and adds an editorial texture. The
 * pattern is fixed, so the same recipe always exports the same pixels.
 */
export function fillGrain(data: Uint8ClampedArray, percent: number): void {
  const strength = clamp(percent, LIMITS.grain.min, LIMITS.grain.max) / 100;
  const random = createRandom(GRAIN_SEED);
  const ceiling = 255 * GRAIN_GAIN * strength;
  for (let i = 0; i < data.length; i += 4) {
    // The sum of two random numbers clusters around the middle, like real grain.
    const value = random() + random() - 1;
    const tone = value > 0 ? 255 : 0;
    data[i] = tone;
    data[i + 1] = tone;
    data[i + 2] = tone;
    data[i + 3] = Math.round(Math.abs(value) * ceiling);
  }
}

/** Lays grain over the whole `width` x `height` canvas. Does nothing at zero. */
export function paintGrain(ctx: Canvas2DLike, percent: number, width: number, height: number, env: RenderEnv): void {
  if (!(percent > 0)) return;
  const tile = env.createScratch(GRAIN_TILE, GRAIN_TILE, true);
  const pixels = tile.ctx.getImageData(0, 0, GRAIN_TILE, GRAIN_TILE);
  fillGrain(pixels.data, percent);
  tile.ctx.putImageData(pixels, 0, 0);
  for (let y = 0; y < height; y += GRAIN_TILE) {
    for (let x = 0; x < width; x += GRAIN_TILE) {
      ctx.drawImage(tile.canvas, x, y);
    }
  }
}
