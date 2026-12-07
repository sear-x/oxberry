import { describe, expect, it } from 'vitest';
import { pixelateRGBA, pixelBlockForStrength } from '../../src/core';

/** Every pixel a different grey, so any averaging is visible. */
function ramp(width: number, height: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([i % 256, i % 256, i % 256, 255], i * 4);
  return data;
}

function red(data: Uint8ClampedArray, width: number, x: number, y: number): number {
  return data[(y * width + x) * 4]!;
}

describe('pixelateRGBA', () => {
  it('fills every block with one colour: the average of what was there', () => {
    const data = new Uint8ClampedArray(4 * 2 * 4);
    // Left 2x2 block: 0, 100, 100, 200. Right block: all 40.
    const values = [0, 100, 40, 40, 100, 200, 40, 40];
    values.forEach((v, i) => data.set([v, v, v, 255], i * 4));
    pixelateRGBA(data, 4, 2, 2);
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) expect(red(data, 4, x, y)).toBe(100);
    for (const [x, y] of [[2, 0], [3, 0], [2, 1], [3, 1]] as const) expect(red(data, 4, x, y)).toBe(40);
  });

  it('leaves no detail smaller than a block', () => {
    const width = 16;
    const data = ramp(width, 8);
    pixelateRGBA(data, width, 8, 4);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < width; x++) {
        expect(red(data, width, x, y)).toBe(red(data, width, x - (x % 4), y - (y % 4)));
      }
    }
  });

  it('handles edge blocks that are narrower than the block size', () => {
    const data = ramp(5, 5);
    pixelateRGBA(data, 5, 5, 4);
    // The last column is its own 1 px wide block.
    expect(red(data, 5, 4, 0)).toBe(red(data, 5, 4, 3));
    expect(red(data, 5, 4, 0)).not.toBe(red(data, 5, 3, 0));
  });

  it('does not let transparent pixels darken a block', () => {
    const data = new Uint8ClampedArray(2 * 1 * 4);
    data.set([200, 200, 200, 255], 0);
    data.set([0, 0, 0, 0], 4);
    pixelateRGBA(data, 2, 1, 2);
    expect(Array.from(data.slice(0, 4))).toEqual([200, 200, 200, 128]);
  });

  it('is deterministic and does nothing for a block of one pixel', () => {
    const a = ramp(12, 12);
    const b = ramp(12, 12);
    pixelateRGBA(a, 12, 12, 3);
    pixelateRGBA(b, 12, 12, 3);
    expect(a).toEqual(b);
    const untouched = ramp(6, 6);
    pixelateRGBA(untouched, 6, 6, 1);
    expect(untouched).toEqual(ramp(6, 6));
  });

  it('maps strength to a block size of at least two pixels', () => {
    expect(pixelBlockForStrength(2)).toBe(2);
    expect(pixelBlockForStrength(11.6)).toBe(12);
    expect(pixelBlockForStrength(0)).toBe(2);
  });
});
