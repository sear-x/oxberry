import { describe, expect, it } from 'vitest';
import {
  BLUR_PASSES,
  createDefaultRecipe,
  exportFileName,
  formatBytes,
  linearGradientLine,
  recipeFileName,
  renderRecipe,
  sanitizeFileName,
  shadowParams,
  stripExtension,
  type BlurPatch,
  type Canvas2DLike,
  type GradientLike,
  type ImageDataLike,
  type OxberryRecipe,
  type RenderEnv,
  type ScratchSurface,
} from '../../src/core';

interface Call {
  surface: string;
  method: string;
  args: unknown[];
}

/** A canvas context that records every call instead of drawing. */
class RecordingContext implements Canvas2DLike {
  fillStyle: string | object = '#000';
  shadowColor = 'transparent';
  shadowBlur = 0;
  shadowOffsetX = 0;
  shadowOffsetY = 0;
  imageSmoothingEnabled = true;
  imageSmoothingQuality = 'low';

  constructor(
    private readonly name: string,
    private readonly log: Call[],
  ) {}

  private record(method: string, args: unknown[]): void {
    this.log.push({ surface: this.name, method, args });
  }

  save(): void {
    this.record('save', []);
  }
  restore(): void {
    this.record('restore', []);
  }
  setTransform(...args: number[]): void {
    this.record('setTransform', args);
  }
  beginPath(): void {
    this.record('beginPath', []);
  }
  moveTo(...args: number[]): void {
    this.record('moveTo', args);
  }
  lineTo(...args: number[]): void {
    this.record('lineTo', args);
  }
  arcTo(...args: number[]): void {
    this.record('arcTo', args);
  }
  closePath(): void {
    this.record('closePath', []);
  }
  clip(): void {
    this.record('clip', []);
  }
  clearRect(...args: number[]): void {
    this.record('clearRect', args);
  }
  fillRect(...args: number[]): void {
    this.record('fillRect', [...args, this.fillStyle]);
  }
  drawImage(image: object, ...rest: number[]): void {
    this.record('drawImage', [image, ...rest, { shadowBlur: this.shadowBlur, shadowOffsetY: this.shadowOffsetY }]);
  }
  createLinearGradient(...args: number[]): GradientLike {
    this.record('createLinearGradient', args);
    return { addColorStop: () => undefined };
  }
  createRadialGradient(...args: number[]): GradientLike {
    this.record('createRadialGradient', args);
    return { addColorStop: () => undefined };
  }
  getImageData(sx: number, sy: number, sw: number, sh: number): ImageDataLike {
    this.record('getImageData', [sx, sy, sw, sh]);
    return { data: new Uint8ClampedArray(sw * sh * 4), width: sw, height: sh };
  }
  putImageData(_imageData: ImageDataLike, dx: number, dy: number): void {
    this.record('putImageData', [dx, dy]);
  }
}

function setup() {
  const log: Call[] = [];
  const scratches: { width: number; height: number; readback: boolean; surface: ScratchSurface }[] = [];
  const env: RenderEnv = {
    createScratch(width, height, readback) {
      const name = `scratch-${scratches.length}`;
      const surface: ScratchSurface = { canvas: { name }, ctx: new RecordingContext(name, log) };
      scratches.push({ width, height, readback, surface });
      return surface;
    },
  };
  const ctx = new RecordingContext('main', log);
  const image = { name: 'source-image' };
  const source = { image, width: 1000, height: 600 };
  const methods = (surface: string) => log.filter((c) => c.surface === surface).map((c) => c.method);
  return { log, scratches, env, ctx, source, image, methods };
}

function recipeWith(overrides: Partial<OxberryRecipe>): OxberryRecipe {
  return { ...createDefaultRecipe({ name: 'shot', width: 1000, height: 600 }), ...overrides };
}

describe('renderRecipe', () => {
  it('returns the layout it drew with', () => {
    const { ctx, source, env } = setup();
    const layout = renderRecipe(ctx, source, recipeWith({ output: { format: 'png', scale: 2 } }), env);
    expect(layout.canvas).toEqual({ width: 1128, height: 728 });
    expect(layout.output).toEqual({ width: 2256, height: 1456 });
  });

  it('paints in order: reset, clear, backdrop, then the card with its shadow', () => {
    const { ctx, source, env, methods } = setup();
    renderRecipe(ctx, source, recipeWith({ backdrop: { kind: 'color', hex: '#112233' } }), env);
    expect(methods('main')).toEqual(['setTransform', 'clearRect', 'fillRect', 'save', 'drawImage', 'restore']);
  });

  it('fills a colour backdrop over the whole output', () => {
    const { ctx, source, env, log } = setup();
    renderRecipe(ctx, source, recipeWith({ backdrop: { kind: 'color', hex: '#112233' } }), env);
    const fill = log.find((c) => c.surface === 'main' && c.method === 'fillRect');
    expect(fill?.args).toEqual([0, 0, 1128, 728, '#112233']);
  });

  it('paints nothing for a transparent backdrop', () => {
    const { ctx, source, env, methods } = setup();
    renderRecipe(ctx, source, recipeWith({ backdrop: { kind: 'transparent' } }), env);
    expect(methods('main')).not.toContain('fillRect');
    expect(methods('main')).toContain('clearRect');
  });

  it('uses gradients for gradient and mesh presets', () => {
    const linear = setup();
    renderRecipe(linear.ctx, linear.source, recipeWith({ backdrop: { kind: 'preset', id: 'slate' } }), linear.env);
    expect(linear.methods('main')).toContain('createLinearGradient');

    const mesh = setup();
    renderRecipe(mesh.ctx, mesh.source, recipeWith({ backdrop: { kind: 'preset', id: 'mesh' } }), mesh.env);
    expect(mesh.methods('main').filter((m) => m === 'createRadialGradient')).toHaveLength(3);
  });

  it('draws the card at the image position, scaled, with the shadow applied', () => {
    const { ctx, source, env, log, scratches } = setup();
    const recipe = recipeWith({
      frame: { aspect: 'auto', padding: 64, radius: 12, shadow: 50 },
      output: { format: 'png', scale: 2 },
    });
    renderRecipe(ctx, source, recipe, env);

    expect(scratches[0]).toMatchObject({ width: 2000, height: 1200, readback: false });
    const draw = log.find((c) => c.surface === 'main' && c.method === 'drawImage');
    const shadow = shadowParams(50, 2);
    expect(draw?.args).toEqual([
      scratches[0]?.surface.canvas,
      128,
      128,
      { shadowBlur: shadow?.blur, shadowOffsetY: shadow?.offsetY },
    ]);
  });

  it('applies no shadow when shadow is zero', () => {
    const { ctx, source, env, log } = setup();
    renderRecipe(ctx, source, recipeWith({ frame: { aspect: 'auto', padding: 10, radius: 0, shadow: 0 } }), env);
    const draw = log.find((c) => c.surface === 'main' && c.method === 'drawImage');
    expect(draw?.args.at(-1)).toEqual({ shadowBlur: 0, shadowOffsetY: 0 });
  });

  it('clips the card to rounded corners before drawing the screenshot', () => {
    const { ctx, source, env, methods, image, log } = setup();
    renderRecipe(ctx, source, recipeWith({}), env);
    const card = methods('scratch-0');
    expect(card.indexOf('clip')).toBeGreaterThan(card.indexOf('beginPath'));
    expect(card.indexOf('drawImage')).toBeGreaterThan(card.indexOf('clip'));
    expect(card.filter((m) => m === 'arcTo')).toHaveLength(4);
    const draw = log.find((c) => c.surface === 'scratch-0' && c.method === 'drawImage');
    expect(draw?.args.slice(0, 9)).toEqual([image, 0, 0, 1000, 600, 0, 0, 1000, 600]);
  });

  it('blurs each region from source pixels and draws it over the card', () => {
    const { ctx, source, env, log, scratches, image } = setup();
    const recipe = recipeWith({
      blurs: [{ id: 'blur-1', x: 100, y: 200, w: 300, h: 40, strength: 10 }],
      output: { format: 'png', scale: 2 },
    });
    renderRecipe(ctx, source, recipe, env);

    // Patch = box grown by radius * passes on each side.
    const margin = 10 * BLUR_PASSES;
    const patch = scratches[1];
    expect(patch).toMatchObject({ width: 300 + margin * 2, height: 40 + margin * 2, readback: true });

    const patchCalls = log.filter((c) => c.surface === 'scratch-1');
    expect(patchCalls.map((c) => c.method)).toEqual(['drawImage', 'getImageData', 'putImageData']);
    expect(patchCalls[0]?.args.slice(0, 9)).toEqual([image, 70, 170, 360, 100, 0, 0, 360, 100]);

    // Drawn onto the card at 2x, after the screenshot.
    const cardDraws = log.filter((c) => c.surface === 'scratch-0' && c.method === 'drawImage');
    expect(cardDraws).toHaveLength(2);
    expect(cardDraws[1]?.args.slice(0, 9)).toEqual([patch?.surface.canvas, 30, 30, 300, 40, 200, 400, 600, 80]);
  });

  it('clips a blur patch margin at the source edge', () => {
    const { ctx, source, env, log } = setup();
    renderRecipe(ctx, source, recipeWith({ blurs: [{ id: 'b', x: 0, y: 0, w: 50, h: 50, strength: 10 }] }), env);
    const grab = log.find((c) => c.surface === 'scratch-1' && c.method === 'drawImage');
    expect(grab?.args.slice(1, 5)).toEqual([0, 0, 80, 80]);
    const place = log.filter((c) => c.surface === 'scratch-0' && c.method === 'drawImage')[1];
    expect(place?.args.slice(1, 5)).toEqual([0, 0, 50, 50]);
  });

  it('skips regions that lie completely outside the screenshot', () => {
    const { ctx, source, env, scratches } = setup();
    renderRecipe(ctx, source, recipeWith({ blurs: [{ id: 'b', x: 5000, y: 0, w: 50, h: 50, strength: 10 }] }), env);
    expect(scratches).toHaveLength(1);
  });

  it('reuses cached blur patches and makes new ones when a box changes', () => {
    const cache = new Map<string, BlurPatch>();
    const blur = { id: 'b', x: 10, y: 10, w: 50, h: 50, strength: 12 };

    const first = setup();
    renderRecipe(first.ctx, first.source, recipeWith({ blurs: [blur] }), { ...first.env, blurCache: cache });
    expect(first.scratches).toHaveLength(2);
    expect(cache.size).toBe(1);

    const second = setup();
    renderRecipe(second.ctx, second.source, recipeWith({ blurs: [blur] }), { ...second.env, blurCache: cache });
    expect(second.scratches).toHaveLength(1);

    const third = setup();
    renderRecipe(third.ctx, third.source, recipeWith({ blurs: [{ ...blur, strength: 30 }] }), {
      ...third.env,
      blurCache: cache,
    });
    expect(third.scratches).toHaveLength(2);
    expect(cache.size).toBe(2);
  });

  it('makes the same calls for the same input', () => {
    const recipe = recipeWith({
      backdrop: { kind: 'preset', id: 'mesh' },
      blurs: [{ id: 'b', x: 10, y: 10, w: 50, h: 50, strength: 12 }],
    });
    const strip = (log: Call[]) => log.map((c) => [c.surface, c.method, c.args.filter((a) => typeof a === 'number')]);
    const a = setup();
    const b = setup();
    renderRecipe(a.ctx, a.source, recipe, a.env);
    renderRecipe(b.ctx, b.source, recipe, b.env);
    expect(strip(a.log)).toEqual(strip(b.log));
  });
});

describe('shadowParams', () => {
  it('is null at zero and grows with the setting', () => {
    expect(shadowParams(0, 1)).toBeNull();
    const soft = shadowParams(20, 1);
    const deep = shadowParams(100, 1);
    expect(soft && deep && deep.blur > soft.blur && deep.offsetY > soft.offsetY).toBe(true);
  });

  it('scales with the output scale', () => {
    const one = shadowParams(40, 1);
    const two = shadowParams(40, 2);
    expect(two?.blur).toBe((one?.blur ?? 0) * 2);
    expect(two?.offsetY).toBe((one?.offsetY ?? 0) * 2);
    expect(two?.color).toBe(one?.color);
  });
});

describe('linearGradientLine', () => {
  it('runs top to bottom at 180 degrees', () => {
    const line = linearGradientLine(180, 200, 100);
    expect(line.x0).toBeCloseTo(100);
    expect(line.y0).toBeCloseTo(0);
    expect(line.x1).toBeCloseTo(100);
    expect(line.y1).toBeCloseTo(100);
  });

  it('runs left to right at 90 degrees', () => {
    const line = linearGradientLine(90, 200, 100);
    expect(line.x0).toBeCloseTo(0);
    expect(line.y0).toBeCloseTo(50);
    expect(line.x1).toBeCloseTo(200);
    expect(line.y1).toBeCloseTo(50);
  });
});

describe('export helpers', () => {
  it('builds export file names', () => {
    expect(exportFileName('untitled-shot', 'png', 1)).toBe('untitled-shot.png');
    expect(exportFileName('hero', 'webp', 2)).toBe('hero@2x.webp');
    expect(recipeFileName('hero')).toBe('hero.oxberry.json');
  });

  it('makes names safe for Windows', () => {
    expect(sanitizeFileName('C:\\Users\\me\\shot?.png')).toBe('C--Users-me-shot-.png');
    expect(sanitizeFileName('  spaced   out  ')).toBe('spaced out');
    expect(sanitizeFileName('trailing dots...')).toBe('trailing dots');
    expect(sanitizeFileName('   ')).toBe('untitled-shot');
    expect(sanitizeFileName('<>:"/|?*')).toBe('--------');
  });

  it('strips only the last extension', () => {
    expect(stripExtension('shot.final.png')).toBe('shot.final');
    expect(stripExtension('noext')).toBe('noext');
    expect(stripExtension('.hidden')).toBe('.hidden');
  });

  it('formats byte sizes', () => {
    expect(formatBytes(0)).toBe('0.0 KB');
    expect(formatBytes(820)).toBe('0.8 KB');
    expect(formatBytes(131072)).toBe('128 KB');
    expect(formatBytes(1300000)).toBe('1.24 MB');
    expect(formatBytes(-1)).toBe('0 KB');
    expect(formatBytes(Number.NaN)).toBe('0 KB');
  });
});
