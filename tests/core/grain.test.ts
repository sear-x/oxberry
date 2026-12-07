import { describe, expect, it } from 'vitest';
import { fillGrain, GRAIN_TILE } from '../../src/core';

function tile(percent: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(GRAIN_TILE * GRAIN_TILE * 4);
  fillGrain(data, percent);
  return data;
}

function alphas(data: Uint8ClampedArray): number[] {
  const out: number[] = [];
  for (let i = 3; i < data.length; i += 4) out.push(data[i]!);
  return out;
}

describe('fillGrain', () => {
  it('gives the same grain every time, so exports are repeatable', () => {
    expect(tile(10)).toEqual(tile(10));
  });

  it('is made of white and black specks only, in roughly equal numbers', () => {
    const data = tile(10);
    let white = 0;
    for (let i = 0; i < data.length; i += 4) {
      expect([0, 255]).toContain(data[i]);
      expect(data[i + 1]).toBe(data[i]);
      expect(data[i + 2]).toBe(data[i]);
      if (data[i] === 255) white += 1;
    }
    const share = white / (GRAIN_TILE * GRAIN_TILE);
    expect(share).toBeGreaterThan(0.45);
    expect(share).toBeLessThan(0.55);
  });

  it('stays subtle: even at the maximum no speck is more than about a tenth opaque', () => {
    expect(Math.max(...alphas(tile(20)))).toBeLessThanOrEqual(Math.round(255 * 0.55 * 0.2));
  });

  it('gets stronger with the setting and vanishes at zero', () => {
    const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
    expect(mean(alphas(tile(20)))).toBeGreaterThan(mean(alphas(tile(5))) * 3);
    expect(Math.max(...alphas(tile(0)))).toBe(0);
    // Out-of-range values are held to the limit.
    expect(tile(500)).toEqual(tile(20));
  });
});
