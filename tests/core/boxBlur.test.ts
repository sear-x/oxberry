import { describe, expect, it } from 'vitest';
import { boxBlurRGBA } from '../../src/core';

function solid(width: number, height: number, rgba: [number, number, number, number]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
  return data;
}

/** Left half black, right half white, fully opaque. */
function hardEdge(width: number, height: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = x < width / 2 ? 0 : 255;
      data.set([v, v, v, 255], (y * width + x) * 4);
    }
  }
  return data;
}

function red(data: Uint8ClampedArray, width: number, x: number, y: number): number {
  return data[(y * width + x) * 4]!;
}

describe('boxBlurRGBA', () => {
  it('leaves a uniform image unchanged', () => {
    const data = solid(24, 16, [37, 142, 201, 255]);
    boxBlurRGBA(data, 24, 16, 5);
    expect(Array.from(data)).toEqual(Array.from(solid(24, 16, [37, 142, 201, 255])));
  });

  it('does nothing for a radius below one', () => {
    const data = hardEdge(16, 4);
    const before = Array.from(data);
    boxBlurRGBA(data, 16, 4, 0);
    boxBlurRGBA(data, 16, 4, 0.9);
    expect(Array.from(data)).toEqual(before);
  });

  it('turns a hard edge into a smooth ramp', () => {
    const width = 64;
    const data = hardEdge(width, 4);
    boxBlurRGBA(data, width, 4, 4);

    const row = Array.from({ length: width }, (_, x) => red(data, width, x, 1));
    // Never decreasing from the black side to the white side.
    for (let x = 1; x < width; x++) expect(row[x]!).toBeGreaterThanOrEqual(row[x - 1]!);
    // Far ends are untouched, the middle is mixed.
    expect(row[0]).toBe(0);
    expect(row[width - 1]).toBe(255);
    expect(row[width / 2 - 1]!).toBeGreaterThan(60);
    expect(row[width / 2]!).toBeLessThan(195);
    // The original one-pixel jump of 255 is gone.
    const steepest = Math.max(...row.slice(1).map((v, i) => v - row[i]!));
    expect(steepest).toBeLessThan(60);
  });

  it('removes fine detail: one-pixel stripes become flat grey', () => {
    // Wide enough that the sampled middle is beyond the reach of the repeated edge pixels.
    const width = 128;
    const height = 8;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const v = x % 2 === 0 ? 0 : 255;
        data.set([v, v, v, 255], (y * width + x) * 4);
      }
    }
    boxBlurRGBA(data, width, height, 8);
    const middle = Array.from({ length: 16 }, (_, i) => red(data, width, 56 + i, 4));
    expect(Math.max(...middle) - Math.min(...middle)).toBeLessThanOrEqual(2);
    expect(middle[0]!).toBeGreaterThan(115);
    expect(middle[0]!).toBeLessThan(140);
  });

  it('keeps opaque pixels opaque', () => {
    const data = hardEdge(32, 8);
    boxBlurRGBA(data, 32, 8, 6);
    for (let i = 3; i < data.length; i += 4) expect(data[i]).toBe(255);
  });

  it('does not bleed the colour of transparent pixels into visible ones', () => {
    // Left half: fully transparent pure green. Right half: opaque pure red.
    const width = 32;
    const height = 4;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        data.set(x < width / 2 ? [0, 255, 0, 0] : [255, 0, 0, 255], (y * width + x) * 4);
      }
    }
    boxBlurRGBA(data, width, height, 3);
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]! > 0) {
        expect(data[i + 1]!).toBeLessThanOrEqual(2);
        expect(data[i]!).toBeGreaterThanOrEqual(250);
      }
    }
  });

  it('blurs vertically as well as horizontally', () => {
    const width = 4;
    const height = 64;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const v = y < height / 2 ? 0 : 255;
        data.set([v, v, v, 255], (y * width + x) * 4);
      }
    }
    boxBlurRGBA(data, width, height, 4);
    const mid = red(data, width, 1, height / 2);
    expect(mid).toBeGreaterThan(60);
    expect(mid).toBeLessThan(195);
  });

  it('is deterministic', () => {
    const a = hardEdge(40, 12);
    const b = hardEdge(40, 12);
    boxBlurRGBA(a, 40, 12, 7);
    boxBlurRGBA(b, 40, 12, 7);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('handles a radius larger than the image', () => {
    const data = hardEdge(8, 2);
    expect(() => boxBlurRGBA(data, 8, 2, 50)).not.toThrow();
    for (let i = 3; i < data.length; i += 4) expect(data[i]).toBe(255);
  });

  it('rejects mismatched buffer sizes', () => {
    expect(() => boxBlurRGBA(new Uint8ClampedArray(10), 4, 4, 2)).toThrow(RangeError);
    expect(() => boxBlurRGBA(new Uint8ClampedArray(0), 0, 0, 2)).toThrow(RangeError);
  });
});
