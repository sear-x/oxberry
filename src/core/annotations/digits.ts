import type { Point } from '../geometry';

/**
 * Callout numbers are drawn as vector strokes instead of font text. Font
 * rasterisation is the one thing that differs between a browser and a headless
 * canvas, so stroked shapes are what keep a pin identical everywhere, with no
 * font files to ship.
 *
 * Each digit is designed on a 6 x 10 grid (y grows downward). Commands:
 * M x y (move), L x y (line), Q cx cy x y (quadratic curve).
 */
const GLYPH_WIDTH = 6;
const GLYPH_HEIGHT = 10;
const GLYPH_GAP = 1.9;
const CURVE_STEPS = 8;

const GLYPHS: readonly string[] = [
  'M3 0 Q6 0 6 3.2 L6 6.8 Q6 10 3 10 Q0 10 0 6.8 L0 3.2 Q0 0 3 0',
  'M1.3 2.3 L3.7 0 L3.7 10',
  'M0.3 2.7 Q0.5 0 3 0 Q5.8 0 5.8 2.7 Q5.8 4.5 3.9 6.2 L0.1 10 L6 10',
  'M0.4 1.9 Q1.1 0 3 0 Q5.7 0 5.7 2.4 Q5.7 4.7 2.7 4.7 Q6 4.7 6 7.3 Q6 10 3 10 Q0.8 10 0.2 8.1',
  'M4.6 10 L4.6 0 L0 6.9 L6 6.9',
  'M5.6 0 L1.1 0 L0.6 4.4 Q1.6 3.5 3.1 3.5 Q6 3.5 6 6.7 Q6 10 3 10 Q0.9 10 0.2 8.2',
  'M5.4 1.3 Q4.7 0 3.2 0 Q0 0 0 5 L0 6.8 Q0 10 3 10 Q6 10 6 6.9 Q6 4 3 4 Q0.7 4 0 6.3',
  'M0 0 L6 0 L2.3 10',
  'M3 4.6 Q0.5 4.6 0.5 2.3 Q0.5 0 3 0 Q5.5 0 5.5 2.3 Q5.5 4.6 3 4.6 Q0 4.6 0 7.3 Q0 10 3 10 Q6 10 6 7.3 Q6 4.6 3 4.6',
  'M0.6 8.7 Q1.3 10 2.8 10 Q6 10 6 5 L6 3.2 Q6 0 3 0 Q0 0 0 3.1 Q0 6 3 6 Q5.3 6 6 3.7',
];

/** Turns one glyph's commands into polylines on the design grid. */
function flatten(commands: string): Point[][] {
  const tokens = commands.match(/[MLQ]|-?\d+(?:\.\d+)?/g) ?? [];
  const lines: Point[][] = [];
  let current: Point[] = [];
  let i = 0;
  const next = () => Number(tokens[i++]);

  while (i < tokens.length) {
    const command = tokens[i++];
    if (command === 'M') {
      current = [{ x: next(), y: next() }];
      lines.push(current);
    } else if (command === 'L') {
      current.push({ x: next(), y: next() });
    } else if (command === 'Q') {
      const from = current[current.length - 1] ?? { x: 0, y: 0 };
      const cx = next();
      const cy = next();
      const x = next();
      const y = next();
      for (let step = 1; step <= CURVE_STEPS; step++) {
        const t = step / CURVE_STEPS;
        const a = (1 - t) * (1 - t);
        const b = 2 * (1 - t) * t;
        const c = t * t;
        current.push({ x: a * from.x + b * cx + c * x, y: a * from.y + b * cy + c * y });
      }
    }
  }
  return lines;
}

const FLAT_GLYPHS: readonly Point[][][] = GLYPHS.map(flatten);

export interface NumberStrokes {
  /** Polylines centred on (0, 0). The digits are exactly 1 unit tall. */
  lines: Point[][];
  /** Total width of the number in the same units. */
  width: number;
}

/**
 * Stroke polylines for a whole number, centred on the origin and 1 unit tall.
 * Multiply by the wanted digit height and add the pin centre to place it.
 */
export function numberStrokes(value: number): NumberStrokes {
  const digits = String(Math.max(0, Math.floor(Number.isFinite(value) ? value : 0)))
    .split('')
    .map(Number);
  const total = digits.length * GLYPH_WIDTH + (digits.length - 1) * GLYPH_GAP;
  const lines: Point[][] = [];

  digits.forEach((digit, index) => {
    const left = index * (GLYPH_WIDTH + GLYPH_GAP) - total / 2;
    for (const line of FLAT_GLYPHS[digit] ?? []) {
      lines.push(
        line.map((point) => ({
          x: (point.x + left) / GLYPH_HEIGHT,
          y: (point.y - GLYPH_HEIGHT / 2) / GLYPH_HEIGHT,
        })),
      );
    }
  });
  return { lines, width: total / GLYPH_HEIGHT };
}
