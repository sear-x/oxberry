/**
 * Mosaic redaction on raw RGBA bytes: the image is cut into square blocks and
 * every block is filled with its own average colour. Like the blur, it runs on
 * plain bytes so the browser and the headless CLI give the same pixels.
 *
 * The grid starts at the top-left pixel. Blocks on the right and bottom edges
 * may be narrower.
 */
export function pixelateRGBA(data: Uint8ClampedArray, width: number, height: number, block: number): void {
  const size = Math.max(1, Math.round(block));
  if (size <= 1 || width <= 0 || height <= 0) return;

  for (let top = 0; top < height; top += size) {
    const bottom = Math.min(height, top + size);
    for (let left = 0; left < width; left += size) {
      const right = Math.min(width, left + size);

      // Average with alpha weighting, so a transparent pixel does not darken the block.
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const i = (y * width + x) * 4;
          const alpha = data[i + 3]!;
          r += data[i]! * alpha;
          g += data[i + 1]! * alpha;
          b += data[i + 2]! * alpha;
          a += alpha;
        }
      }
      const count = (right - left) * (bottom - top);
      const outR = a > 0 ? Math.round(r / a) : 0;
      const outG = a > 0 ? Math.round(g / a) : 0;
      const outB = a > 0 ? Math.round(b / a) : 0;
      const outA = Math.round(a / count);

      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const i = (y * width + x) * 4;
          data[i] = outR;
          data[i + 1] = outG;
          data[i + 2] = outB;
          data[i + 3] = outA;
        }
      }
    }
  }
}

/** Mosaic block size, in source pixels, for a redaction strength. */
export function pixelBlockForStrength(strength: number): number {
  return Math.max(2, Math.round(strength));
}
