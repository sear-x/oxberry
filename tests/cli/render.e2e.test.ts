import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { run } from '../../src/cli/run';
import { computeLayout, createDefaultRecipe, stringifyRecipe, type OxberryRecipe } from '../../src/core';

/**
 * End-to-end: real files in, a real image file out, through the same `run`
 * function the command line calls. The fixtures are drawn here, so no binary
 * files live in the repository.
 */

const PAD = 40;
const MAIN = { width: 400, height: 300 };
const MAIN_COLOR = [0x20, 0x40, 0x60];
const BACKDROP = '#102030';
const BACKDROP_RGB = [0x10, 0x20, 0x30];
const PHONE = { width: 100, height: 200 };
const PHONE_RGB = [0x00, 0xaa, 0x55];
const AFTER_RGB = [0xc0, 0x30, 0x90];
/** 2px black / white stripes: the "sensitive text" a blur must flatten. */
const STRIPES = { x: 100, y: 100, w: 200, h: 100 };

let dir = '';
const file = (name: string) => join(dir, name);

function baseRecipe(overrides: Partial<OxberryRecipe> = {}): OxberryRecipe {
  return {
    ...createDefaultRecipe({ name: 'main shot.png', ...MAIN }),
    name: 'e2e-shot',
    frame: { aspect: 'auto', padding: PAD, radius: 0, shadow: 0 },
    backdrop: { kind: 'color', hex: BACKDROP },
    // Pixel positions below are 1x unless a test asks for another scale.
    output: { format: 'png', scale: 1 },
    ...overrides,
  };
}

async function writeRecipe(name: string, recipe: OxberryRecipe): Promise<string> {
  await writeFile(file(name), stringifyRecipe(recipe), 'utf8');
  return file(name);
}

interface CliRun {
  code: number;
  stdout: string;
  stderr: string;
}

async function cli(args: string[], cwd = dir): Promise<CliRun> {
  let stdout = '';
  let stderr = '';
  const code = await run(args, {
    stdout: (text) => (stdout += text),
    stderr: (text) => (stderr += text),
    cwd,
  });
  return { code, stdout, stderr };
}

interface Decoded {
  width: number;
  height: number;
  /** RGBA of one pixel. */
  at(x: number, y: number): number[];
}

async function decode(path: string): Promise<Decoded> {
  const image = await loadImage(await readFile(path));
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, image.width, image.height);
  return {
    width: image.width,
    height: image.height,
    at: (x, y) => Array.from(data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)),
  };
}

function rgb(pixel: number[]): number[] {
  return pixel.slice(0, 3);
}

/** Largest difference between the red values of a horizontal run of pixels. */
function contrast(image: Decoded, x0: number, x1: number, y: number): number {
  const reds = [];
  for (let x = x0; x < x1; x++) reds.push(image.at(x, y)[0] ?? 0);
  return Math.max(...reds) - Math.min(...reds);
}

beforeAll(async () => {
  // A folder name with a space, like a real Windows user folder.
  dir = await mkdtemp(join(tmpdir(), 'oxberry e2e '));

  const main = createCanvas(MAIN.width, MAIN.height);
  const ctx = main.getContext('2d');
  ctx.fillStyle = '#204060';
  ctx.fillRect(0, 0, MAIN.width, MAIN.height);
  for (let x = STRIPES.x; x < STRIPES.x + STRIPES.w; x += 2) {
    ctx.fillStyle = (x / 2) % 2 === 0 ? '#000000' : '#ffffff';
    ctx.fillRect(x, STRIPES.y, 2, STRIPES.h);
  }
  await writeFile(file('main shot.png'), await main.encode('png'));

  const solid = async (name: string, size: { width: number; height: number }, color: string) => {
    const canvas = createCanvas(size.width, size.height);
    const c = canvas.getContext('2d');
    c.fillStyle = color;
    c.fillRect(0, 0, size.width, size.height);
    await writeFile(file(name), await canvas.encode('png'));
  };
  await solid('phone.png', PHONE, '#00aa55');
  await solid('after.png', MAIN, '#c03090');
});

afterAll(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe('oxberry CLI: single shot', () => {
  it('renders a recipe to a PNG of exactly the computed size', async () => {
    const recipe = await writeRecipe('basic.json', baseRecipe());
    const result = await cli([recipe, '--image', file('main shot.png'), '-o', file('basic.png')]);
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('480 x 380 px');

    const bytes = await readFile(file('basic.png'));
    expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    const expected = computeLayout(MAIN, baseRecipe().frame, 1).output;
    const image = await decode(file('basic.png'));
    expect({ width: image.width, height: image.height }).toEqual(expected);
    expect(image.at(2, 2)).toEqual([...BACKDROP_RGB, 255]);
    expect(image.at(477, 377)).toEqual([...BACKDROP_RGB, 255]);
    // The screenshot sits exactly at the padding, pixel for pixel.
    expect(rgb(image.at(PAD - 1, PAD + 10))).toEqual(BACKDROP_RGB);
    expect(rgb(image.at(PAD, PAD + 10))).toEqual(MAIN_COLOR);
    expect(rgb(image.at(PAD + MAIN.width - 1, PAD + 10))).toEqual(MAIN_COLOR);
    expect(rgb(image.at(PAD + MAIN.width, PAD + 10))).toEqual(BACKDROP_RGB);
  });

  it('doubles the pixels at 2x', async () => {
    const recipe = await writeRecipe('basic.json', baseRecipe());
    const result = await cli([recipe, '-i', file('main shot.png'), '-o', file('basic@2x.png'), '--scale', '2']);
    expect(result.code).toBe(0);
    const image = await decode(file('basic@2x.png'));
    expect({ width: image.width, height: image.height }).toEqual({ width: 960, height: 760 });
    expect(rgb(image.at(PAD * 2 + 4, PAD * 2 + 4))).toEqual(MAIN_COLOR);
  });

  it('leaves a transparent backdrop transparent', async () => {
    const recipe = await writeRecipe('clear.json', baseRecipe({ backdrop: { kind: 'transparent' } }));
    const result = await cli([recipe, '-i', file('main shot.png'), '-o', file('clear.png')]);
    expect(result.code).toBe(0);
    const image = await decode(file('clear.png'));
    expect(image.at(2, 2)[3]).toBe(0);
    expect(image.at(PAD + 5, PAD + 5)[3]).toBe(255);
  });

  it('writes the same bytes for the same input', async () => {
    const recipe = await writeRecipe(
      'repeat.json',
      baseRecipe({
        frame: { aspect: '16:9', padding: PAD, radius: 14, shadow: 60 },
        backdrop: { kind: 'preset', id: 'mesh' },
        blurs: [{ id: 'blur-1', x: 120, y: 110, w: 160, h: 80, strength: 16 }],
        annotations: [{ id: 'note-1', kind: 'callout', x: 60, y: 60 }],
      }),
    );
    await cli([recipe, '-i', file('main shot.png'), '-o', file('repeat-a.png')]);
    await cli([recipe, '-i', file('main shot.png'), '-o', file('repeat-b.png')]);
    const a = await readFile(file('repeat-a.png'));
    const b = await readFile(file('repeat-b.png'));
    expect(a.length).toBeGreaterThan(1000);
    expect(a.equals(b)).toBe(true);
  });
});

describe('oxberry CLI: blur and annotations', () => {
  it('flattens the pixels inside a blur box and leaves the rest sharp', async () => {
    const plain = await writeRecipe('sharp.json', baseRecipe());
    await cli([plain, '-i', file('main shot.png'), '-o', file('sharp.png')]);
    const blurred = await writeRecipe(
      'blurred.json',
      baseRecipe({ blurs: [{ id: 'blur-1', x: 100, y: 100, w: 100, h: 100, strength: 16 }] }),
    );
    const result = await cli([blurred, '-i', file('main shot.png'), '-o', file('blurred.png')]);
    expect(result.code).toBe(0);

    const sharp = await decode(file('sharp.png'));
    const soft = await decode(file('blurred.png'));
    const y = PAD + 150;
    // Without a blur the stripes are full black / white.
    expect(contrast(sharp, PAD + 130, PAD + 170, y)).toBe(255);
    // Inside the box they melt to an even grey...
    expect(contrast(soft, PAD + 130, PAD + 170, y)).toBeLessThan(12);
    expect(soft.at(PAD + 150, y)[0]).toBeGreaterThan(100);
    expect(soft.at(PAD + 150, y)[0]).toBeLessThan(155);
    // ...while the stripes right of the box are untouched.
    expect(contrast(soft, PAD + 210, PAD + 250, y)).toBe(255);
  });

  it('draws a numbered pin as a flat disc in the annotation colour, with no ring', async () => {
    const recipe = await writeRecipe(
      'pin.json',
      baseRecipe({
        annotations: [{ id: 'note-1', kind: 'callout', x: 50, y: 50 }],
        annotationStyle: { color: '#ff0000', size: 20 },
      }),
    );
    const result = await cli([recipe, '-i', file('main shot.png'), '-o', file('pin.png')]);
    expect(result.code).toBe(0);
    const image = await decode(file('pin.png'));
    const cx = PAD + 50;
    const cy = PAD + 50;
    // Disc, away from the digit in the middle.
    expect(rgb(image.at(cx - 12, cy))).toEqual([255, 0, 0]);
    expect(rgb(image.at(cx + 12, cy))).toEqual([255, 0, 0]);
    // No rim: the disc is its own colour right up to its edge.
    expect(rgb(image.at(cx - 18, cy))).toEqual([255, 0, 0]);
    expect(rgb(image.at(cx, cy - 18))).toEqual([255, 0, 0]);
    // The digit "1" puts light ink near the centre.
    const centreRow = [];
    for (let x = cx - 6; x <= cx + 6; x++) centreRow.push(image.at(x, cy)[1] ?? 0);
    expect(Math.max(...centreRow)).toBe(255);
    // Well outside the pin the screenshot is unchanged.
    expect(rgb(image.at(cx + 40, cy + 40))).toEqual(MAIN_COLOR);
  });

  it('draws an arrow from tail to head', async () => {
    const recipe = await writeRecipe(
      'arrow.json',
      baseRecipe({
        annotations: [{ id: 'note-1', kind: 'arrow', x1: 20, y1: 250, x2: 90, y2: 250 }],
        annotationStyle: { color: '#00ff00', size: 12 },
      }),
    );
    const result = await cli([recipe, '-i', file('main shot.png'), '-o', file('arrow.png')]);
    expect(result.code).toBe(0);
    const image = await decode(file('arrow.png'));
    const y = PAD + 250;
    expect(rgb(image.at(PAD + 40, y))).toEqual([0, 255, 0]); // shaft
    expect(rgb(image.at(PAD + 85, y))).toEqual([0, 255, 0]); // just behind the tip
    // A slim line: a few pixels off its centre there is no green at all.
    expect(image.at(PAD + 40, y + 4)[1]).toBeLessThan(128);
    // The chevron opens out behind the tip, on both sides: barbs at about (77, +/-8.6).
    // (The line is under 3 px wide there, so its edge pixels are blended, not pure green.)
    expect(image.at(PAD + 78, y + 8)[1]).toBeGreaterThan(150);
    expect(image.at(PAD + 78, y - 8)[1]).toBeGreaterThan(150);
    // It is open, not a filled wedge: between the barbs and behind them is only the shaft.
    expect(image.at(PAD + 74, y + 5)[1]).toBeLessThan(128);
    // Nothing is drawn past the tip.
    expect(rgb(image.at(PAD + 100, y))).toEqual(MAIN_COLOR);
  });

  it('bends an arrow through its bend point', async () => {
    const recipe = await writeRecipe(
      'bent.json',
      baseRecipe({
        annotations: [{ id: 'note-1', kind: 'arrow', x1: 20, y1: 250, x2: 180, y2: 250, cx: 100, cy: 210 }],
        annotationStyle: { color: '#00ff00', size: 12 },
      }),
    );
    const result = await cli([recipe, '-i', file('main shot.png'), '-o', file('bent.png')]);
    expect(result.code).toBe(0);
    const image = await decode(file('bent.png'));
    // The curve passes through the bend, well above the straight line between the ends.
    expect(rgb(image.at(PAD + 100, PAD + 210))).toEqual([0, 255, 0]);
    expect(rgb(image.at(PAD + 100, PAD + 250))).toEqual(MAIN_COLOR);
  });

  it('pixelates a region into flat blocks and blacks out a solid one', async () => {
    const recipe = await writeRecipe(
      'modes.json',
      baseRecipe({
        blurs: [
          { id: 'blur-1', x: 100, y: 100, w: 96, h: 40, strength: 16, mode: 'pixelate' },
          { id: 'blur-2', x: 200, y: 150, w: 80, h: 40, strength: 16, mode: 'solid' },
        ],
      }),
    );
    const result = await cli([recipe, '-i', file('main shot.png'), '-o', file('modes.png')]);
    expect(result.code).toBe(0);
    const image = await decode(file('modes.png'));
    // Mosaic: the 2 px stripes average to mid grey, flat across a 16 px block.
    expect(contrast(image, PAD + 100, PAD + 116, PAD + 110)).toBe(0);
    const grey = image.at(PAD + 108, PAD + 110)[0] ?? 0;
    expect(grey).toBeGreaterThan(110);
    expect(grey).toBeLessThan(145);
    // Solid: an opaque near-black bar, edge to edge.
    expect(rgb(image.at(PAD + 200, PAD + 150))).toEqual([0x0b, 0x0c, 0x0e]);
    expect(rgb(image.at(PAD + 279, PAD + 189))).toEqual([0x0b, 0x0c, 0x0e]);
    // The stripes are untouched outside both boxes.
    expect(contrast(image, PAD + 110, PAD + 150, PAD + 195)).toBe(255);
  });

  it('dims everything on the card except the spotlight', async () => {
    const recipe = await writeRecipe(
      'spot.json',
      baseRecipe({
        annotations: [{ id: 'note-1', kind: 'spotlight', x: 20, y: 20, w: 60, h: 40 }],
        annotationStyle: { color: '#ff0000', size: 20, dim: 50 },
      }),
    );
    const result = await cli([recipe, '-i', file('main shot.png'), '-o', file('spot.png')]);
    expect(result.code).toBe(0);
    const image = await decode(file('spot.png'));
    // Inside the spotlight: the screenshot as it was.
    expect(rgb(image.at(PAD + 50, PAD + 40))).toEqual(MAIN_COLOR);
    // Outside it: half way to the near-black dim colour.
    const dimmed = rgb(image.at(PAD + 300, PAD + 250));
    dimmed.forEach((channel, index) => {
      const want = (MAIN_COLOR[index]! + [8, 9, 12][index]!) / 2;
      expect(Math.abs(channel - want)).toBeLessThanOrEqual(1);
    });
    // The backdrop is not dimmed.
    expect(rgb(image.at(5, 5))).toEqual(BACKDROP_RGB);
  });

  it('writes a text label in the bundled font, on a pill', async () => {
    const recipe = await writeRecipe(
      'text.json',
      baseRecipe({
        annotations: [{ id: 'note-1', kind: 'text', x: 20, y: 20, text: 'HHHH', color: '#ffffff', size: 20, pill: 'dark' }],
      }),
    );
    const result = await cli([recipe, '-i', file('main shot.png'), '-o', file('text.png'), '--json']);
    expect(result.code).toBe(0);
    // No warning: the label font was found and registered.
    expect(JSON.parse(result.stdout).warnings).toEqual([]);
    const image = await decode(file('text.png'));
    // The pill: dark, starting at the label's corner. Font 28 px, so it is about 53 px tall.
    for (const channel of rgb(image.at(PAD + 24, PAD + 46))) expect(channel).toBeLessThan(40);
    // White letters somewhere along the middle of the pill.
    let brightest = 0;
    for (let x = PAD + 30; x < PAD + 130; x++) brightest = Math.max(brightest, image.at(x, PAD + 46)[0] ?? 0);
    expect(brightest).toBe(255);
    // Far from the label the screenshot is unchanged.
    expect(rgb(image.at(PAD + 350, PAD + 250))).toEqual(MAIN_COLOR);
  });

  it('draws a macOS title bar above the screenshot', async () => {
    const recipe = await writeRecipe('mac.json', baseRecipe({ frame: { aspect: 'auto', padding: PAD, radius: 0, shadow: 0, style: 'macos' } }));
    const result = await cli([recipe, '-i', file('main shot.png'), '-o', file('mac.png')]);
    expect(result.code).toBe(0);
    const image = await decode(file('mac.png'));
    // A 28 px bar is added on top of the 300 px screenshot.
    expect(image.height).toBe(300 + 28 + PAD * 2);
    // Dark screenshot, so a dark bar; the red traffic light is the first dot.
    expect(rgb(image.at(PAD + 200, PAD + 10))).toEqual([0x25, 0x27, 0x2d]);
    expect(rgb(image.at(PAD + 17, PAD + 14))).toEqual([0xff, 0x5f, 0x57]);
    // The screenshot starts right under the bar.
    expect(rgb(image.at(PAD + 200, PAD + 28 + 5))).toEqual(MAIN_COLOR);
  });

  it('draws a Windows title bar with its marks at the right', async () => {
    const recipe = await writeRecipe('win.json', baseRecipe({ frame: { aspect: 'auto', padding: PAD, radius: 0, shadow: 0, style: 'windows' } }));
    const result = await cli([recipe, '-i', file('main shot.png'), '-o', file('win.png')]);
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);
    const image = await decode(file('win.png'));
    // A 28 px bar is added on top of the 300 px screenshot.
    expect(image.height).toBe(300 + 28 + PAD * 2);
    // Dark screenshot, so a dark bar, and it is flat on the left: no traffic lights.
    expect(rgb(image.at(PAD + 17, PAD + 14))).toEqual([0x25, 0x27, 0x2d]);
    expect(rgb(image.at(PAD + 200, PAD + 10))).toEqual([0x25, 0x27, 0x2d]);
    // Each of the three cells at the right holds a light mark (cells are 40.6 px wide).
    // The marks are hairlines, so anti-aliasing leaves them well short of white.
    for (const fromRight of [0, 1, 2]) {
      const centre = PAD + MAIN.width - 40.6 * (fromRight + 0.5);
      let brightest = 0;
      for (let x = Math.floor(centre - 6); x <= centre + 6; x++) {
        for (let y = PAD + 8; y <= PAD + 20; y++) brightest = Math.max(brightest, image.at(x, y)[0] ?? 0);
      }
      expect(brightest).toBeGreaterThan(90);
    }
    // The screenshot starts right under the bar.
    expect(rgb(image.at(PAD + 200, PAD + 28 + 5))).toEqual(MAIN_COLOR);
  });

  it('adds grain to the backdrop only', async () => {
    const recipe = await writeRecipe('grain.json', baseRecipe({ backdrop: { kind: 'color', hex: BACKDROP, grain: 20 } }));
    const result = await cli([recipe, '-i', file('main shot.png'), '-o', file('grain.png')]);
    expect(result.code).toBe(0);
    const image = await decode(file('grain.png'));
    // The flat backdrop now varies a little from pixel to pixel...
    const spread = contrast(image, 2, 38, 10);
    expect(spread).toBeGreaterThan(3);
    expect(spread).toBeLessThan(60);
    // ...and the screenshot does not.
    expect(contrast(image, PAD + 10, PAD + 60, PAD + 10)).toBe(0);
  });

  it('pulls annotations inside the composition of a smaller image than the recipe expected', async () => {
    const recipe = await writeRecipe(
      'oversized.json',
      baseRecipe({
        source: { name: 'huge.png', width: 4000, height: 3000 },
        annotations: [{ id: 'note-1', kind: 'callout', x: 3900, y: 2900 }],
        annotationStyle: { color: '#ff0000', size: 20 },
      }),
    );
    const result = await cli([recipe, '-i', file('main shot.png'), '-o', file('oversized.png')]);
    expect(result.code).toBe(0);
    const image = await decode(file('oversized.png'));
    expect(image.width).toBe(480);
    // Pins may sit anywhere on the canvas, so it landed on the canvas's bottom-right corner.
    expect(rgb(image.at(image.width - 12, image.height - 1))).toEqual([255, 0, 0]);
  });
});

describe('oxberry CLI: multi-shot layouts', () => {
  const phoneLayout = { kind: 'desktop-phone', gap: 48, phoneScale: 80, split: 50 } as const;

  it('desktop + phone widens the canvas and draws the phone beside the screenshot', async () => {
    const recipe = await writeRecipe('phone.json', baseRecipe({ layout: { ...phoneLayout } }));
    const result = await cli([
      recipe,
      '--image',
      file('main shot.png'),
      '--secondary',
      file('phone.png'),
      '-o',
      file('phone-out.png'),
    ]);
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);

    // Phone card: 240 tall (80% of 300), 120 wide.
    const image = await decode(file('phone-out.png'));
    expect({ width: image.width, height: image.height }).toEqual({ width: PAD + 400 + 48 + 120 + PAD, height: 380 });
    const phoneX = PAD + 400 + 48;
    const phoneY = PAD + 30;
    expect(rgb(image.at(phoneX + 60, phoneY + 120))).toEqual(PHONE_RGB);
    expect(rgb(image.at(phoneX, phoneY))).toEqual(PHONE_RGB);
    expect(rgb(image.at(phoneX + 119, phoneY + 239))).toEqual(PHONE_RGB);
    // The gap and the space above the shorter phone card show the backdrop.
    expect(rgb(image.at(PAD + 400 + 24, 190))).toEqual(BACKDROP_RGB);
    expect(rgb(image.at(phoneX + 60, PAD + 10))).toEqual(BACKDROP_RGB);
    expect(rgb(image.at(PAD + 10, PAD + 10))).toEqual(MAIN_COLOR);
  });

  it('renders a single shot, with a note, when the second image is not given', async () => {
    const recipe = await writeRecipe('phone.json', baseRecipe({ layout: { ...phoneLayout } }));
    const result = await cli([recipe, '-i', file('main shot.png'), '-o', file('phone-missing.png')]);
    expect(result.code).toBe(0);
    expect(result.stderr).toMatch(/no --secondary image/);
    const image = await decode(file('phone-missing.png'));
    expect({ width: image.width, height: image.height }).toEqual({ width: 480, height: 380 });
  });

  it('notes an unused second image', async () => {
    const recipe = await writeRecipe('basic.json', baseRecipe());
    const result = await cli([recipe, '-i', file('main shot.png'), '-s', file('phone.png'), '-o', file('unused.png')]);
    expect(result.code).toBe(0);
    expect(result.stderr).toMatch(/was not used/);
  });

  it('before / after splits one card at the divider', async () => {
    const recipe = await writeRecipe(
      'split.json',
      baseRecipe({ layout: { kind: 'before-after', gap: 48, phoneScale: 80, split: 25 } }),
    );
    const result = await cli([recipe, '-i', file('main shot.png'), '-s', file('after.png'), '-o', file('split.png')]);
    expect(result.code).toBe(0);
    const image = await decode(file('split.png'));
    expect({ width: image.width, height: image.height }).toEqual({ width: 480, height: 380 });
    const y = PAD + 20;
    expect(rgb(image.at(PAD + 50, y))).toEqual(MAIN_COLOR);
    expect(rgb(image.at(PAD + 98, y))).toEqual(MAIN_COLOR);
    expect(rgb(image.at(PAD + 102, y))).toEqual(AFTER_RGB);
    expect(rgb(image.at(PAD + 399, y))).toEqual(AFTER_RGB);
    // The divider is a light line on the split.
    for (const channel of rgb(image.at(PAD + 100, y))) expect(channel).toBeGreaterThan(225);
  });

  it('before / after: each blur box hides only its own image', async () => {
    // Use the striped image as the After image: only a box that targets it may flatten it.
    const recipe = await writeRecipe(
      'split-blur.json',
      baseRecipe({
        layout: { kind: 'before-after', gap: 48, phoneScale: 80, split: 10 },
        blurs: [
          { id: 'blur-1', x: 100, y: 100, w: 100, h: 40, strength: 16, target: 'secondary' },
          // A Before box that lies right of the divider is covered by the After half.
          { id: 'blur-2', x: 100, y: 150, w: 100, h: 40, strength: 16 },
        ],
      }),
    );
    const result = await cli([
      recipe,
      '-i',
      file('after.png'),
      '-s',
      file('main shot.png'),
      '-o',
      file('split-blur.png'),
    ]);
    expect(result.code).toBe(0);
    const image = await decode(file('split-blur.png'));
    const y = PAD + 120;
    expect(contrast(image, PAD + 130, PAD + 170, y)).toBeLessThan(12);
    expect(contrast(image, PAD + 210, PAD + 250, y)).toBe(255);
    // The Before box did not bleed onto the After half.
    expect(contrast(image, PAD + 130, PAD + 170, PAD + 170)).toBe(255);
  });
});

describe('oxberry CLI: the second card', () => {
  /** The striped image as the "phone", beside a plain main image, both shown 1:1. */
  const pair = { kind: 'desktop-phone', gap: 48, phoneScale: 100, split: 50 } as const;
  const PHONE_X = PAD + MAIN.width + 48;
  const box = { id: 'blur-1', x: 100, y: 100, w: 100, h: 100, strength: 16 };

  const renderPair = async (name: string, recipe: OxberryRecipe): Promise<Decoded> => {
    const path = await writeRecipe(`${name}.json`, recipe);
    const out = file(`${name}.png`);
    const result = await cli([path, '-i', file('after.png'), '-s', file('main shot.png'), '-o', out]);
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);
    return decode(out);
  };

  it('bakes a blur box into the phone card when it targets the second image', async () => {
    const image = await renderPair(
      'phone-blur',
      baseRecipe({ layout: { ...pair }, blurs: [{ ...box, target: 'secondary' }] }),
    );
    const y = PAD + 150;
    // Inside the box the phone's stripes melt; right of it they stay sharp.
    expect(contrast(image, PHONE_X + 130, PHONE_X + 170, y)).toBeLessThan(12);
    expect(contrast(image, PHONE_X + 210, PHONE_X + 250, y)).toBe(255);
    // The main card is untouched.
    expect(rgb(image.at(PAD + 150, y))).toEqual(AFTER_RGB);
  });

  it('leaves the phone card alone for a box on the main screenshot', async () => {
    const image = await renderPair('main-blur', baseRecipe({ layout: { ...pair }, blurs: [box] }));
    expect(contrast(image, PHONE_X + 130, PHONE_X + 170, PAD + 150)).toBe(255);
  });

  it('draws an arrow from the main card across the gap onto the phone card', async () => {
    const recipe = await writeRecipe(
      'cross-arrow.json',
      baseRecipe({
        layout: { kind: 'desktop-phone', gap: 48, phoneScale: 80, split: 50 },
        // The head is 100px past the right edge of the 400px main screenshot.
        annotations: [{ id: 'note-1', kind: 'arrow', x1: 350, y1: 150, x2: 500, y2: 150, color: '#ff0000', size: 12 }],
      }),
    );
    const out = file('cross-arrow.png');
    const result = await cli([recipe, '-i', file('main shot.png'), '-s', file('phone.png'), '-o', out]);
    expect(result.code).toBe(0);
    const image = await decode(out);
    const y = PAD + 150;
    const phoneLeft = PAD + MAIN.width + 48;
    expect(rgb(image.at(PAD + 420, y))).toEqual([255, 0, 0]); // shaft, over the gap
    expect(PAD + 492).toBeGreaterThan(phoneLeft);
    expect(rgb(image.at(PAD + 492, y))).toEqual([255, 0, 0]); // head, on the phone card
    expect(rgb(image.at(PAD + 510, y))).toEqual(PHONE_RGB); // past the tip
  });

  it('gives each annotation its own colour and size', async () => {
    const recipe = await writeRecipe(
      'two-pins.json',
      baseRecipe({
        annotations: [
          { id: 'note-1', kind: 'callout', x: 60, y: 60 },
          { id: 'note-2', kind: 'callout', x: 200, y: 60, color: '#00ff00', size: 30 },
        ],
        annotationStyle: { color: '#ff0000', size: 12 },
      }),
    );
    const out = file('two-pins.png');
    expect((await cli([recipe, '-i', file('main shot.png'), '-o', out])).code).toBe(0);
    const image = await decode(out);
    const y = PAD + 60;
    expect(rgb(image.at(PAD + 60 - 8, y))).toEqual([255, 0, 0]);
    expect(rgb(image.at(PAD + 200 - 22, y))).toEqual([0, 255, 0]);
    // 22px from the small pin's centre is outside it, but still inside the big one.
    expect(rgb(image.at(PAD + 60 - 22, y))).toEqual(MAIN_COLOR);
  });
});

describe('oxberry CLI: output options', () => {
  it('writes WebP when the output name asks for it', async () => {
    const recipe = await writeRecipe('basic.json', baseRecipe());
    const result = await cli([recipe, '-i', file('main shot.png'), '-o', file('out.webp')]);
    expect(result.code).toBe(0);
    const bytes = await readFile(file('out.webp'));
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('RIFF');
    expect(bytes.subarray(8, 12).toString('latin1')).toBe('WEBP');
    const image = await decode(file('out.webp'));
    expect({ width: image.width, height: image.height }).toEqual({ width: 480, height: 380 });
  });

  it('names the file after the recipe when no output is given', async () => {
    const recipe = await writeRecipe(
      'named.json',
      baseRecipe({ name: 'launch hero', output: { format: 'webp', scale: 2 } }),
    );
    const result = await cli([recipe, '-i', 'main shot.png']);
    expect(result.code).toBe(0);
    const image = await decode(file('launch hero@2x.webp'));
    expect(image.width).toBe(960);
  });

  it('resolves relative paths against the working folder and creates output folders', async () => {
    await writeRecipe('basic.json', baseRecipe());
    const result = await cli(['basic.json', '-i', 'main shot.png', '-o', 'nested/deep/out']);
    expect(result.code).toBe(0);
    const image = await decode(file(join('nested', 'deep', 'out.png')));
    expect(image.width).toBe(480);
  });

  it('prints a JSON summary on request', async () => {
    const recipe = await writeRecipe('basic.json', baseRecipe());
    const result = await cli([recipe, '-i', file('main shot.png'), '-o', file('json.png'), '--json']);
    expect(result.code).toBe(0);
    const summary = JSON.parse(result.stdout);
    expect(summary).toMatchObject({ width: 480, height: 380, format: 'png', scale: 1, layout: 'single', warnings: [] });
    expect(summary.outPath).toBe(file('json.png'));
    expect(summary.bytes).toBe((await readFile(file('json.png'))).length);
  });

  it('reads a recipe saved with a byte-order mark', async () => {
    const mark = String.fromCharCode(0xfeff);
    await writeFile(file('bom.json'), mark + stringifyRecipe(baseRecipe()), 'utf8');
    const result = await cli(['bom.json', '-i', 'main shot.png', '-o', 'bom.png']);
    expect(result.code).toBe(0);
  });
});

describe('oxberry CLI: failures', () => {
  it('exits 2 and names every problem in an invalid recipe', async () => {
    await writeFile(
      file('broken.json'),
      JSON.stringify({ version: 1, frame: { padding: -5 }, annotations: [{ kind: 'circle' }] }),
      'utf8',
    );
    const result = await cli(['broken.json', '-i', 'main shot.png', '-o', 'never.png']);
    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Invalid recipe');
    expect(result.stderr).toContain('frame.padding');
    expect(result.stderr).toContain('annotations[0].kind');
    await expect(readFile(file('never.png'))).rejects.toThrow();
  });

  it('exits 2 for text that is not JSON', async () => {
    await writeFile(file('garbage.json'), '{ not json', 'utf8');
    const result = await cli(['garbage.json', '-i', 'main shot.png']);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain('Not valid JSON');
  });

  it('exits 2 for bad arguments', async () => {
    const result = await cli(['basic.json']);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain('--image');
  });

  it('exits 1 when a file is missing or is not an image', async () => {
    await writeRecipe('basic.json', baseRecipe());
    const noImage = await cli(['basic.json', '-i', 'missing.png']);
    expect(noImage.code).toBe(1);
    expect(noImage.stderr).toContain('missing.png');

    const noRecipe = await cli(['missing.json', '-i', 'main shot.png']);
    expect(noRecipe.code).toBe(1);
    expect(noRecipe.stderr).toContain('missing.json');

    const notImage = await cli(['basic.json', '-i', 'basic.json']);
    expect(notImage.code).toBe(1);
    expect(notImage.stderr).toMatch(/not an image/);

    const noPhone = await cli(['basic.json', '-i', 'main shot.png', '-s', 'nope.png']);
    expect(noPhone.code).toBe(1);
    expect(noPhone.stderr).toContain('Secondary image');
  });

  it('prints help and exits 0', async () => {
    const result = await cli(['--help']);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Usage:');
  });
});
