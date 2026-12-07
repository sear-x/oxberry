/**
 * Deterministic blur on raw RGBA bytes.
 *
 * Three box-blur passes are visually very close to a Gaussian blur. Doing it
 * here, instead of using the browser's blur filter, means every browser and
 * the headless CLI produce the same pixels from the same recipe.
 */

export const BLUR_PASSES = 3;

function premultiply(data: Uint8ClampedArray): boolean {
  let hasAlpha = false;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 255) {
      hasAlpha = true;
      break;
    }
  }
  if (!hasAlpha) return false;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3]! / 255;
    data[i] = Math.round(data[i]! * a);
    data[i + 1] = Math.round(data[i + 1]! * a);
    data[i + 2] = Math.round(data[i + 2]! * a);
  }
  return true;
}

function unpremultiply(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3]!;
    if (a === 0) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      continue;
    }
    const k = 255 / a;
    data[i] = Math.round(data[i]! * k);
    data[i + 1] = Math.round(data[i + 1]! * k);
    data[i + 2] = Math.round(data[i + 2]! * k);
  }
}

/**
 * One box-blur pass along a line of pixels using a running sum. Edge pixels
 * are repeated outward so the blur never darkens toward the border.
 *
 * `count` pixels are read from `src` starting at `start`, `stride` bytes apart,
 * and written to the same positions in `dst`.
 */
function blurLine(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  start: number,
  stride: number,
  count: number,
  radius: number,
): void {
  const window = radius * 2 + 1;
  const half = window >> 1;
  const last = count - 1;

  for (let channel = 0; channel < 4; channel++) {
    const base = start + channel;
    let sum = 0;
    for (let i = -radius; i <= radius; i++) {
      const index = i < 0 ? 0 : i > last ? last : i;
      sum += src[base + index * stride]!;
    }
    for (let i = 0; i < count; i++) {
      dst[base + i * stride] = ((sum + half) / window) | 0;
      const add = i + radius + 1;
      const drop = i - radius;
      sum += src[base + (add > last ? last : add) * stride]! - src[base + (drop < 0 ? 0 : drop) * stride]!;
    }
  }
}

/**
 * Blurs an RGBA buffer in place.
 *
 * @param data   width * height * 4 bytes, row-major RGBA (same layout as ImageData).
 * @param radius blur radius in pixels; values below 1 leave the data untouched.
 */
export function boxBlurRGBA(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  passes: number = BLUR_PASSES,
): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('boxBlurRGBA: width and height must be positive whole numbers.');
  }
  if (data.length !== width * height * 4) {
    throw new RangeError('boxBlurRGBA: data length does not match width * height * 4.');
  }
  const r = Math.floor(radius);
  if (!(r >= 1) || passes < 1) return;

  const hadAlpha = premultiply(data);
  const scratch = new Uint8ClampedArray(data.length);
  const rowBytes = width * 4;

  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < height; y++) {
      blurLine(data, scratch, y * rowBytes, 4, width, r);
    }
    for (let x = 0; x < width; x++) {
      blurLine(scratch, data, x * 4, rowBytes, height, r);
    }
  }

  if (hadAlpha) unpremultiply(data);
}
