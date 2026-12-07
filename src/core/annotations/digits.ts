import type { Point } from '../geometry';

/**
 * Callout numbers are drawn as filled vector outlines instead of font text.
 * Font rasterisation is the one thing that differs between a browser and a
 * headless canvas, so plain polygons are what keep a pin identical everywhere,
 * with no font files to ship or load.
 *
 * The outlines are the ExtraBold digits of Plus Jakarta Sans, the studio's own
 * UI font (Copyright 2020 The Plus Jakarta Sans Project Authors, SIL Open Font
 * License 1.1), so pins match the rest of the interface.
 *
 * Each digit sits on a grid 10 units tall (y grows downward) with its left
 * edge at x = 0. Round digits overshoot the top and bottom slightly, as they
 * do in the font. Commands: M x y (move), L x y (line), Q cx cy x y
 * (quadratic curve), Z (close). Counters wind the opposite way to the outer
 * shape and some contours overlap, so the outlines must be filled with the
 * non-zero rule (the canvas default).
 */
const GLYPH_HEIGHT = 10;
/** Space between two digits, in grid units. */
const GLYPH_GAP = 0.85;
const CURVE_STEPS = 5;

interface Glyph {
  width: number;
  path: string;
}

const GLYPHS: readonly Glyph[] = [
  {
    width: 8.05,
    path: 'M4.03 10.16 Q2.83 10.16 1.93 9.52 Q1.02 8.87 0.51 7.7 Q0 6.54 0 4.99 Q0 3.44 0.5 2.28 Q1.01 1.13 1.91 0.48 Q2.82 -0.16 4.01 -0.16 Q5.23 -0.16 6.14 0.48 Q7.05 1.13 7.55 2.29 Q8.05 3.45 8.05 4.99 Q8.05 6.54 7.55 7.7 Q7.05 8.86 6.14 9.51 Q5.23 10.16 4.03 10.16 Z M4.04 8.28 Q4.66 8.28 5.09 7.89 Q5.52 7.5 5.74 6.77 Q5.97 6.03 5.97 4.99 Q5.97 3.96 5.74 3.23 Q5.52 2.5 5.08 2.11 Q4.64 1.72 4.01 1.72 Q3.4 1.72 2.97 2.11 Q2.54 2.5 2.31 3.23 Q2.08 3.96 2.08 4.99 Q2.08 6.01 2.31 6.75 Q2.54 7.49 2.97 7.89 Q3.41 8.28 4.04 8.28 Z',
  },
  {
    width: 4.03,
    path: 'M1.95 10 L1.95 1.76 L0 1.76 L0 0 L4.03 0 L4.03 10 Z',
  },
  {
    width: 6.85,
    path: 'M0.07 10 L0.07 8.39 L2.75 5.62 Q3.54 4.81 3.95 4.33 Q4.36 3.85 4.52 3.53 Q4.67 3.21 4.67 2.9 Q4.67 2.35 4.32 2.03 Q3.96 1.72 3.42 1.72 Q2.87 1.72 2.44 2.03 Q2.01 2.35 1.81 2.99 L0 2.4 Q0.16 1.62 0.67 1.05 Q1.18 0.47 1.91 0.15 Q2.63 -0.16 3.42 -0.16 Q4.42 -0.16 5.17 0.19 Q5.92 0.54 6.34 1.17 Q6.75 1.8 6.75 2.64 Q6.75 3.18 6.56 3.7 Q6.38 4.21 5.99 4.74 Q5.61 5.28 5.01 5.89 L2.71 8.26 L6.85 8.26 L6.85 10 Z',
  },
  {
    width: 7.25,
    path: 'M3.56 10.16 Q2.72 10.16 1.97 9.85 Q1.22 9.53 0.7 8.95 Q0.17 8.38 0 7.6 L1.84 6.98 Q2.07 7.62 2.51 7.95 Q2.95 8.28 3.56 8.28 Q4.05 8.28 4.41 8.09 Q4.77 7.91 4.97 7.56 Q5.17 7.22 5.17 6.77 Q5.17 6.31 4.97 5.98 Q4.78 5.65 4.42 5.47 Q4.07 5.29 3.56 5.29 Q3.26 5.29 2.97 5.36 Q2.67 5.42 2.43 5.54 L1.95 4.54 L4.51 1.74 L0.6 1.74 L0.6 0 L6.85 0 L6.85 1.61 L4.21 4.6 L4.28 3.76 Q5.18 3.76 5.85 4.13 Q6.51 4.5 6.88 5.15 Q7.25 5.81 7.25 6.68 Q7.25 7.68 6.77 8.47 Q6.28 9.26 5.45 9.71 Q4.62 10.16 3.56 10.16 Z',
  },
  {
    width: 8.05,
    path: 'M4.43 10 L4.43 7.85 L0 7.85 L0 6.11 L4.3 0 L6.51 0 L6.51 6.11 L8.05 6.11 L8.05 7.85 L6.51 7.85 L6.51 10 Z M1.52 6.86 L1.13 6.11 L4.43 6.11 L4.43 1.61 L4.95 1.77 Z',
  },
  {
    width: 7.11,
    path: 'M3.48 10.16 Q2.68 10.16 1.95 9.86 Q1.21 9.56 0.68 9 Q0.16 8.44 0 7.66 L1.84 7.05 Q2.04 7.69 2.48 7.99 Q2.93 8.28 3.48 8.28 Q3.95 8.28 4.3 8.09 Q4.64 7.89 4.84 7.54 Q5.03 7.18 5.03 6.71 Q5.03 6.24 4.84 5.89 Q4.64 5.54 4.3 5.35 Q3.95 5.15 3.48 5.15 Q2.99 5.15 2.62 5.36 Q2.24 5.57 2.07 6 L0.36 5.6 L1.17 0 L6.75 0 L6.75 1.74 L2.01 1.74 L2.79 0.81 L2.24 4.97 L1.68 4.47 Q2.01 3.92 2.53 3.66 Q3.05 3.41 3.87 3.41 Q4.87 3.41 5.6 3.83 Q6.32 4.26 6.72 4.99 Q7.11 5.73 7.11 6.71 Q7.11 7.69 6.64 8.48 Q6.16 9.26 5.34 9.71 Q4.52 10.16 3.48 10.16 Z',
  },
  {
    width: 7.11,
    path: 'M3.56 10.16 Q2.52 10.16 1.72 9.72 Q0.91 9.29 0.46 8.54 Q0 7.79 0 6.85 Q0 6.38 0.09 5.91 Q0.19 5.44 0.47 4.87 Q0.75 4.31 1.32 3.58 L4.09 0 L6.58 0 L3.21 4.31 L2.87 3.84 Q3.06 3.74 3.23 3.69 Q3.41 3.64 3.58 3.61 Q3.74 3.58 3.93 3.58 Q4.86 3.58 5.58 4 Q6.3 4.42 6.7 5.13 Q7.11 5.85 7.11 6.75 Q7.11 7.73 6.66 8.5 Q6.2 9.28 5.4 9.72 Q4.6 10.16 3.56 10.16 Z M3.56 8.28 Q3.97 8.28 4.3 8.09 Q4.63 7.91 4.83 7.56 Q5.03 7.22 5.03 6.78 Q5.03 6.32 4.83 5.99 Q4.63 5.66 4.3 5.48 Q3.97 5.29 3.56 5.29 Q3.15 5.29 2.82 5.48 Q2.48 5.66 2.28 5.99 Q2.08 6.32 2.08 6.78 Q2.08 7.22 2.28 7.56 Q2.48 7.91 2.82 8.09 Q3.15 8.28 3.56 8.28 Z',
  },
  {
    width: 6.81,
    path: 'M0.58 10 L4.62 1.74 L0 1.74 L0 0 L6.81 0 L6.81 1.74 L2.89 10 Z',
  },
  {
    width: 7.25,
    path: 'M3.61 10.16 Q2.48 10.16 1.67 9.74 Q0.86 9.33 0.43 8.63 Q0 7.93 0 7.11 Q0 6.13 0.52 5.48 Q1.03 4.82 2.04 4.48 L1.91 4.99 Q1.19 4.78 0.77 4.11 Q0.35 3.44 0.35 2.62 Q0.35 1.81 0.77 1.18 Q1.18 0.55 1.92 0.19 Q2.66 -0.16 3.61 -0.16 Q4.56 -0.16 5.3 0.19 Q6.03 0.55 6.45 1.18 Q6.87 1.81 6.87 2.62 Q6.87 3.44 6.46 4.11 Q6.04 4.78 5.32 5.01 L5.19 4.47 Q6.2 4.85 6.72 5.5 Q7.25 6.15 7.25 7.13 Q7.25 7.95 6.81 8.64 Q6.38 9.33 5.56 9.74 Q4.74 10.16 3.61 10.16 Z M3.61 8.42 Q4.08 8.42 4.43 8.24 Q4.78 8.07 4.97 7.76 Q5.17 7.45 5.17 7.05 Q5.17 6.63 4.97 6.33 Q4.78 6.03 4.43 5.86 Q4.08 5.69 3.61 5.69 Q3.15 5.69 2.81 5.86 Q2.47 6.03 2.28 6.33 Q2.08 6.63 2.08 7.05 Q2.08 7.45 2.28 7.76 Q2.47 8.07 2.81 8.24 Q3.15 8.42 3.61 8.42 Z M3.61 3.95 Q3.97 3.95 4.23 3.79 Q4.5 3.62 4.64 3.36 Q4.79 3.09 4.79 2.77 Q4.79 2.43 4.64 2.16 Q4.5 1.89 4.23 1.74 Q3.97 1.58 3.61 1.58 Q3.26 1.58 2.99 1.74 Q2.72 1.89 2.58 2.16 Q2.43 2.43 2.43 2.77 Q2.43 3.09 2.58 3.36 Q2.72 3.62 2.99 3.79 Q3.26 3.95 3.61 3.95 Z',
  },
  {
    width: 7.11,
    path: 'M0.54 10 L3.91 5.69 L4.24 6.16 Q4.05 6.24 3.89 6.3 Q3.72 6.36 3.54 6.39 Q3.37 6.42 3.18 6.42 Q2.26 6.42 1.54 6 Q0.82 5.58 0.41 4.87 Q0 4.15 0 3.25 Q0 2.26 0.46 1.49 Q0.91 0.72 1.72 0.28 Q2.52 -0.16 3.56 -0.16 Q4.6 -0.16 5.4 0.28 Q6.2 0.71 6.66 1.46 Q7.11 2.2 7.11 3.15 Q7.11 3.62 7.02 4.09 Q6.93 4.56 6.64 5.12 Q6.36 5.68 5.8 6.42 L3.02 10 Z M3.56 4.71 Q3.97 4.71 4.3 4.52 Q4.63 4.34 4.83 4 Q5.03 3.66 5.03 3.22 Q5.03 2.77 4.83 2.43 Q4.63 2.09 4.3 1.91 Q3.97 1.72 3.56 1.72 Q3.15 1.72 2.82 1.91 Q2.48 2.09 2.28 2.43 Q2.08 2.77 2.08 3.22 Q2.08 3.66 2.28 4 Q2.48 4.34 2.82 4.52 Q3.15 4.71 3.56 4.71 Z',
  },
];

/** Turns one glyph's commands into closed polygons on the design grid. */
function flatten(commands: string): Point[][] {
  const tokens = commands.match(/[MLQZ]|-?\d+(?:\.\d+)?/g) ?? [];
  const polygons: Point[][] = [];
  let current: Point[] = [];
  let i = 0;
  const next = () => Number(tokens[i++]);

  while (i < tokens.length) {
    const command = tokens[i++];
    if (command === 'M') {
      current = [{ x: next(), y: next() }];
      polygons.push(current);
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
    // Z needs nothing: every polygon is closed when it is drawn.
  }
  return polygons;
}

const FLAT_GLYPHS: readonly Point[][][] = GLYPHS.map((glyph) => flatten(glyph.path));

export interface NumberOutlines {
  /**
   * Closed polygons centred on (0, 0), to be filled together in one path with
   * the non-zero rule. Flat-topped digits are exactly 1 unit tall.
   */
  polygons: Point[][];
  /** Total width of the number in the same units. */
  width: number;
}

/**
 * Filled outlines for a whole number, centred on the origin and 1 unit tall.
 * Multiply by the wanted digit height and add the pin centre to place it.
 */
export function numberOutlines(value: number): NumberOutlines {
  const digits = String(Math.max(0, Math.floor(Number.isFinite(value) ? value : 0)))
    .split('')
    .map(Number);
  const widths = digits.map((digit) => GLYPHS[digit]?.width ?? 0);
  const total = widths.reduce((sum, width) => sum + width, 0) + (digits.length - 1) * GLYPH_GAP;
  const polygons: Point[][] = [];

  let left = -total / 2;
  digits.forEach((digit, index) => {
    for (const polygon of FLAT_GLYPHS[digit] ?? []) {
      polygons.push(
        polygon.map((point) => ({
          x: (point.x + left) / GLYPH_HEIGHT,
          y: (point.y - GLYPH_HEIGHT / 2) / GLYPH_HEIGHT,
        })),
      );
    }
    left += (widths[index] ?? 0) + GLYPH_GAP;
  });
  return { polygons, width: total / GLYPH_HEIGHT };
}
