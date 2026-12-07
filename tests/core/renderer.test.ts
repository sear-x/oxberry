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
  strokeStyle: string | object = '#000';
  lineWidth = 1;
  lineCap = 'butt';
  lineJoin = 'miter';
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
  arc(...args: number[]): void {
    this.record('arc', args);
  }
  fill(): void {
    this.record('fill', [this.fillStyle]);
  }
  stroke(): void {
    this.record('stroke', [this.strokeStyle, this.lineWidth]);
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

/** These tests reason in 1x pixels unless a test asks for another scale. */
function recipeWith(overrides: Partial<OxberryRecipe>): OxberryRecipe {
  return {
    ...createDefaultRecipe({ name: 'shot', width: 1000, height: 600 }),
    output: { format: 'png', scale: 1 },
    ...overrides,
  };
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

describe('renderRecipe: multi-shot layouts', () => {
  const phone = { image: { name: 'phone-image' }, width: 400, height: 800 };

  it('renders a multi-shot recipe as a single shot when there is no second image', () => {
    const plain = setup();
    renderRecipe(plain.ctx, plain.source, recipeWith({}), plain.env);
    const half = setup();
    const recipe = recipeWith({ layout: { kind: 'desktop-phone', gap: 48, phoneScale: 80, split: 50 } });
    const layout = renderRecipe(half.ctx, half.source, recipe, half.env);
    expect(layout.kind).toBe('single');
    expect(layout.canvas).toEqual({ width: 1128, height: 728 });
    expect(half.methods('main')).toEqual(plain.methods('main'));
    expect(half.scratches).toHaveLength(1);
  });

  it('desktop + phone draws a second card beside the first, under the same shadow', () => {
    const { ctx, source, env, log, scratches } = setup();
    const recipe = recipeWith({
      layout: { kind: 'desktop-phone', gap: 50, phoneScale: 100, split: 50 },
      frame: { aspect: 'auto', padding: 20, radius: 12, shadow: 50 },
      output: { format: 'png', scale: 2 },
    });
    const layout = renderRecipe(ctx, source, recipe, env, phone);

    // Phone: 600 tall (100% of the main height), 300 wide from its 1:2 shape.
    expect(layout.kind).toBe('desktop-phone');
    expect(layout.secondary).toEqual({ x: 1070, y: 20, w: 300, h: 600 });
    expect(layout.canvas).toEqual({ width: 1390, height: 640 });

    expect(scratches[0]).toMatchObject({ width: 2000, height: 1200 });
    expect(scratches[1]).toMatchObject({ width: 600, height: 1200, readback: false });
    const draws = log.filter((c) => c.surface === 'main' && c.method === 'drawImage');
    expect(draws).toHaveLength(2);
    const shadow = shadowParams(50, 2);
    const withShadow = { shadowBlur: shadow?.blur, shadowOffsetY: shadow?.offsetY };
    expect(draws[0]?.args).toEqual([scratches[0]?.surface.canvas, 40, 40, withShadow]);
    expect(draws[1]?.args).toEqual([scratches[1]?.surface.canvas, 2140, 40, withShadow]);

    // The phone card shows the whole phone image, with rounded corners.
    const phoneDraw = log.find((c) => c.surface === 'scratch-1' && c.method === 'drawImage');
    expect(phoneDraw?.args.slice(0, 9)).toEqual([phone.image, 0, 0, 400, 800, 0, 0, 600, 1200]);
  });

  it('before / after draws the second image right of the divider on the same card', () => {
    const { ctx, source, env, log, scratches, methods } = setup();
    const after = { image: { name: 'after-image' }, width: 2000, height: 1200 };
    const recipe = recipeWith({ layout: { kind: 'before-after', gap: 48, phoneScale: 80, split: 30 } });
    const layout = renderRecipe(ctx, source, recipe, env, after);

    expect(layout.kind).toBe('before-after');
    expect(layout.splitX).toBe(300);
    expect(layout.canvas).toEqual({ width: 1128, height: 728 });
    expect(scratches).toHaveLength(1);
    expect(methods('main').filter((m) => m === 'drawImage')).toHaveLength(1);

    const cardDraws = log.filter((c) => c.surface === 'scratch-0' && c.method === 'drawImage');
    expect(cardDraws).toHaveLength(2);
    // Same shape as the card, twice the pixels: the whole After image is used.
    expect(cardDraws[1]?.args.slice(0, 9)).toEqual([after.image, 0, 0, 2000, 1200, 0, 0, 1000, 600]);

    // The clip for the After half starts at the divider.
    const card = log.filter((c) => c.surface === 'scratch-0');
    const afterDraw = card.indexOf(cardDraws[1]!);
    const clipStart = card.slice(0, afterDraw).map((c) => c.method).lastIndexOf('moveTo');
    expect(card[clipStart]?.args).toEqual([300, 0]);

    // Divider: 2px wide, centred on the split, full height.
    const divider = card.find((c) => c.method === 'fillRect');
    expect(divider?.args.slice(0, 4)).toEqual([299, 0, 2, 600]);
  });

  it('before / after crops a differently shaped second image to cover the card', () => {
    const { ctx, source, env, log } = setup();
    const tall = { image: { name: 'tall' }, width: 1000, height: 1000 };
    const recipe = recipeWith({ layout: { kind: 'before-after', gap: 48, phoneScale: 80, split: 50 } });
    renderRecipe(ctx, source, recipe, env, tall);
    const draw = log.filter((c) => c.surface === 'scratch-0' && c.method === 'drawImage')[1];
    expect(draw?.args.slice(0, 9)).toEqual([tall.image, 0, 200, 1000, 600, 0, 0, 1000, 600]);
  });

  it('before / after does not repeat a main-screenshot blur box on the After half', () => {
    const { ctx, source, env, log, scratches, methods } = setup();
    const after = { image: { name: 'after-image' }, width: 2000, height: 1200 };
    const recipe = recipeWith({
      layout: { kind: 'before-after', gap: 48, phoneScale: 80, split: 50 },
      // The box straddles the divider at x = 500.
      blurs: [{ id: 'b', x: 400, y: 100, w: 200, h: 40, strength: 10 }],
    });
    renderRecipe(ctx, source, recipe, env, after);

    // One patch only, cut from the Before image; nothing is blurred out of the After image.
    expect(scratches).toHaveLength(2);
    const grab = log.find((c) => c.surface === 'scratch-1' && c.method === 'drawImage');
    expect(grab?.args[0]).toBe(source.image);

    // On the card: Before image, its blur, then the After image painted over
    // everything right of the divider, which is what ends the blur at the divider.
    const cardDraws = log.filter((c) => c.surface === 'scratch-0' && c.method === 'drawImage');
    expect(cardDraws).toHaveLength(3);
    expect(cardDraws[1]?.args.slice(5, 9)).toEqual([400, 100, 200, 40]);
    expect(cardDraws[2]?.args[0]).toBe(after.image);
    const card = methods('scratch-0');
    expect(card.lastIndexOf('clip')).toBeLessThan(card.lastIndexOf('drawImage'));
  });
});

describe('renderRecipe: annotations', () => {
  it('draws annotations last, after the card', () => {
    const { ctx, source, env, methods } = setup();
    const recipe = recipeWith({
      backdrop: { kind: 'color', hex: '#112233' },
      annotations: [{ id: 'n', kind: 'callout', x: 100, y: 100 }],
    });
    renderRecipe(ctx, source, recipe, env);
    const main = methods('main');
    expect(main.slice(0, 6)).toEqual(['setTransform', 'clearRect', 'fillRect', 'save', 'drawImage', 'restore']);
    expect(main.slice(6)).toContain('arc');
    expect(main.at(-1)).toBe('restore');
  });

  it('places a pin at its source position, scaled for the output', () => {
    const { ctx, source, env, log } = setup();
    const recipe = recipeWith({
      frame: { aspect: 'auto', padding: 50, radius: 0, shadow: 0 },
      annotations: [{ id: 'n', kind: 'callout', x: 100, y: 200 }],
      annotationStyle: { color: '#ff0000', size: 10 },
      output: { format: 'png', scale: 2 },
    });
    renderRecipe(ctx, source, recipe, env);
    const arcs = log.filter((c) => c.surface === 'main' && c.method === 'arc');
    // Ring, then the disc inside it.
    expect(arcs).toHaveLength(2);
    expect(arcs[0]?.args.slice(0, 3)).toEqual([300, 500, 20]);
    expect(arcs[1]?.args[2]).toBeLessThan(20);
    const fills = log.filter((c) => c.surface === 'main' && c.method === 'fill');
    // Rim, disc, then the number filled in the ink colour. Nothing is stroked.
    expect(fills.map((c) => c.args[0])).toEqual(['#ffffff', '#ff0000', '#ffffff']);
    expect(log.some((c) => c.surface === 'main' && c.method === 'stroke')).toBe(false);
  });

  it('fills an arrow in the annotation colour over a contrasting outline', () => {
    const { ctx, source, env, log } = setup();
    const recipe = recipeWith({
      annotations: [{ id: 'a', kind: 'arrow', x1: 10, y1: 10, x2: 200, y2: 10 }],
      annotationStyle: { color: '#ffe066', size: 12 },
    });
    renderRecipe(ctx, source, recipe, env);
    const strokes = log.filter((c) => c.surface === 'main' && c.method === 'stroke').map((c) => c.args[0]);
    const fills = log.filter((c) => c.surface === 'main' && c.method === 'fill').map((c) => c.args[0]);
    // A light colour gets dark ink: the ink shape and outline first, the colour on top.
    expect(fills).toEqual(['#0e1014', '#ffe066']);
    expect(strokes).toEqual(['#0e1014', '#ffe066']);
  });

  it('draws nothing extra when there are no annotations', () => {
    const { ctx, source, env, methods } = setup();
    renderRecipe(ctx, source, recipeWith({}), env);
    expect(methods('main')).not.toContain('arc');
    expect(methods('main')).not.toContain('stroke');
  });
});

describe('renderRecipe: blur boxes on the second image', () => {
  const phone = { image: { name: 'phone-image' }, width: 400, height: 800 };
  const phoneLayout = { kind: 'desktop-phone', gap: 50, phoneScale: 100, split: 50 } as const;
  const onPhone = { id: 'b', x: 40, y: 100, w: 200, h: 60, strength: 10, target: 'secondary' } as const;

  it('bakes a secondary box into the phone card, in phone pixels', () => {
    const { ctx, source, env, log, scratches } = setup();
    const recipe = recipeWith({ layout: phoneLayout, blurs: [onPhone] });
    renderRecipe(ctx, source, recipe, env, phone);

    // Main card, phone card, then the blurred patch cut from the phone image.
    expect(scratches).toHaveLength(3);
    expect(scratches[2]?.readback).toBe(true);
    const cut = log.find((c) => c.surface === 'scratch-2' && c.method === 'drawImage');
    expect(cut?.args[0]).toBe(phone.image);

    // The main card is left alone; the phone card (300 x 600 for a 400 x 800 image) gets the patch.
    expect(log.filter((c) => c.surface === 'scratch-0' && c.method === 'drawImage')).toHaveLength(1);
    const phoneDraws = log.filter((c) => c.surface === 'scratch-1' && c.method === 'drawImage');
    expect(phoneDraws).toHaveLength(2);
    expect(phoneDraws[1]?.args[0]).toBe(scratches[2]?.surface.canvas);
    expect(phoneDraws[1]?.args.slice(5, 9)).toEqual([30, 75, 150, 45]);
  });

  it('keeps main and phone boxes apart', () => {
    const { ctx, source, env, log, scratches } = setup();
    const onMain = { id: 'a', x: 40, y: 100, w: 200, h: 60, strength: 10 };
    renderRecipe(ctx, source, recipeWith({ layout: phoneLayout, blurs: [onMain, onPhone] }), env, phone);
    // Surfaces in the order they are made: main card, its patch, phone card, its patch.
    const drawn = (surface: string) =>
      log.filter((c) => c.surface === surface && c.method === 'drawImage').map((c) => c.args[0]);
    expect(drawn('scratch-0')).toEqual([source.image, scratches[1]?.surface.canvas]);
    expect(drawn('scratch-1')).toEqual([source.image]);
    expect(drawn('scratch-2')).toEqual([phone.image, scratches[3]?.surface.canvas]);
    expect(drawn('scratch-3')).toEqual([phone.image]);
  });

  it('skips a secondary box when no second image is drawn', () => {
    const { ctx, source, env, scratches } = setup();
    renderRecipe(ctx, source, recipeWith({ layout: phoneLayout, blurs: [onPhone] }), env);
    expect(scratches).toHaveLength(1);
  });

  it('before / after applies a secondary box to the After half only', () => {
    const { ctx, source, env, log, scratches } = setup();
    const after = { image: { name: 'after-image' }, width: 2000, height: 1200 };
    const recipe = recipeWith({
      layout: { kind: 'before-after', gap: 48, phoneScale: 80, split: 50 },
      blurs: [{ id: 'b', x: 1200, y: 200, w: 400, h: 80, strength: 10, target: 'secondary' }],
    });
    renderRecipe(ctx, source, recipe, env, after);
    // One patch, cut from the After image, placed at half size on the 1000 x 600 card.
    expect(scratches).toHaveLength(2);
    const cut = log.find((c) => c.surface === 'scratch-1' && c.method === 'drawImage');
    expect(cut?.args[0]).toBe(after.image);
    const cardDraws = log.filter((c) => c.surface === 'scratch-0' && c.method === 'drawImage');
    expect(cardDraws).toHaveLength(3);
    expect(cardDraws[2]?.args.slice(5, 9)).toEqual([600, 100, 200, 40]);
  });
});

describe('renderRecipe: per-annotation style and render scale', () => {
  it('draws each annotation in its own colour and size, falling back to the shared style', () => {
    const { ctx, source, env, log } = setup();
    const recipe = recipeWith({
      frame: { aspect: 'auto', padding: 0, radius: 0, shadow: 0 },
      annotations: [
        { id: 'a', kind: 'callout', x: 100, y: 100 },
        { id: 'b', kind: 'callout', x: 300, y: 100, color: '#ffe066', size: 30 },
      ],
      annotationStyle: { color: '#ff0000', size: 10 },
    });
    renderRecipe(ctx, source, recipe, env);
    const arcs = log.filter((c) => c.surface === 'main' && c.method === 'arc');
    expect(arcs[0]?.args.slice(0, 3)).toEqual([100, 100, 10]);
    expect(arcs[2]?.args.slice(0, 3)).toEqual([300, 100, 30]);
    const fills = log.filter((c) => c.surface === 'main' && c.method === 'fill').map((c) => c.args[0]);
    // Rim, disc, number for each pin: light ink on red, dark ink on yellow.
    expect(fills).toEqual(['#ffffff', '#ff0000', '#ffffff', '#0e1014', '#ffe066', '#0e1014']);
  });

  it('draws an annotation outside the main screenshot, e.g. on the phone card', () => {
    const { ctx, source, env, log } = setup();
    const recipe = recipeWith({
      frame: { aspect: 'auto', padding: 20, radius: 0, shadow: 0 },
      annotations: [{ id: 'a', kind: 'callout', x: 1200, y: -10 }],
    });
    renderRecipe(ctx, source, recipe, env);
    const arc = log.find((c) => c.surface === 'main' && c.method === 'arc');
    expect(arc?.args.slice(0, 2)).toEqual([1220, 10]);
  });

  it('keeps the arrow outline a hairline', () => {
    const { ctx, source, env, log } = setup();
    const recipe = recipeWith({
      annotations: [{ id: 'a', kind: 'arrow', x1: 10, y1: 10, x2: 200, y2: 10, size: 20 }],
    });
    renderRecipe(ctx, source, recipe, env);
    const [ink, colour] = log.filter((c) => c.surface === 'main' && c.method === 'stroke');
    // Half of each stroke lies outside the edge. The colour stroke covers part
    // of the ink one, so the visible outline is under 1/20 of the size.
    const visible = Number(ink?.args[1]) / 2 - Number(colour?.args[1]) / 2;
    expect(visible).toBeLessThan(20 / 20 + 1e-9);
    expect(visible).toBeGreaterThan(0);
  });

  it('renders the same composition at another pixel density on request', () => {
    const { ctx, source, env, scratches } = setup();
    const recipe = recipeWith({ frame: { aspect: 'auto', padding: 10, radius: 0, shadow: 0 } });
    const layout = renderRecipe(ctx, source, recipe, env, null, 3);
    expect(layout.scale).toBe(3);
    expect(layout.canvas).toEqual({ width: 1020, height: 620 });
    expect(layout.output).toEqual({ width: 3060, height: 1860 });
    expect(scratches[0]).toMatchObject({ width: 3000, height: 1800 });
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
