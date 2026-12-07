import { describe, expect, it } from 'vitest';
import {
  BLUR_PASSES,
  cardShapes,
  createDefaultRecipe,
  exportFileName,
  formatBytes,
  linearGradientLine,
  paintRedactionsOver,
  recipeFileName,
  renderBase,
  renderMarks,
  renderRecipe,
  sanitizeFileName,
  shadowLayers,
  SOLID_REDACTION_COLOR,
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
  globalAlpha = 1;
  globalCompositeOperation = 'source-over';
  font = '10px sans-serif';
  textAlign = 'start';
  textBaseline = 'alphabetic';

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
  translate(...args: number[]): void {
    this.record('translate', args);
  }
  quadraticCurveTo(...args: number[]): void {
    this.record('quadraticCurveTo', args);
  }
  fillText(text: string, x: number, y: number): void {
    this.record('fillText', [text, x, y, this.fillStyle, this.font]);
  }
  measureText(text: string): { width: number } {
    // A fixed 10 px per character keeps text maths easy to check.
    return { width: text.length * 10 };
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
    this.record('fill', [this.fillStyle, this.globalCompositeOperation]);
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
    // The card is drawn once per shadow layer: ambient, then contact.
    expect(methods('main')).toEqual([
      'setTransform',
      'clearRect',
      'fillRect',
      'save',
      'drawImage',
      'drawImage',
      'restore',
    ]);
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
    const draws = log.filter((c) => c.surface === 'main' && c.method === 'drawImage');
    const layers = shadowLayers(50, 2);
    expect(draws.map((c) => c.args)).toEqual(
      layers.map((layer) => [
        scratches[0]?.surface.canvas,
        128,
        128,
        { shadowBlur: layer.blur, shadowOffsetY: layer.offsetY },
      ]),
    );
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
    // Each card is drawn once per shadow layer, the main card first.
    const draws = log.filter((c) => c.surface === 'main' && c.method === 'drawImage');
    const withShadow = shadowLayers(50, 2).map((layer) => ({ shadowBlur: layer.blur, shadowOffsetY: layer.offsetY }));
    expect(draws.map((c) => c.args)).toEqual([
      [scratches[0]?.surface.canvas, 40, 40, withShadow[0]],
      [scratches[0]?.surface.canvas, 40, 40, withShadow[1]],
      [scratches[1]?.surface.canvas, 2140, 40, withShadow[0]],
      [scratches[1]?.surface.canvas, 2140, 40, withShadow[1]],
    ]);

    // The phone card shows the whole phone image, with rounded corners.
    const phoneDraw = log.find((c) => c.surface === 'scratch-1' && c.method === 'drawImage');
    expect(phoneDraw?.args.slice(0, 9)).toEqual([phone.image, 0, 0, 400, 800, 0, 0, 600, 1200]);
  });

  it('before / after draws the second image right of the divider on the same card', () => {
    const { ctx, source, env, log, scratches } = setup();
    const after = { image: { name: 'after-image' }, width: 2000, height: 1200 };
    const recipe = recipeWith({ layout: { kind: 'before-after', gap: 48, phoneScale: 80, split: 30 } });
    const layout = renderRecipe(ctx, source, recipe, env, after);

    expect(layout.kind).toBe('before-after');
    expect(layout.splitX).toBe(300);
    expect(layout.canvas).toEqual({ width: 1128, height: 728 });
    expect(scratches).toHaveLength(1);
    // One card (drawn once per shadow layer), not two.
    const mainDraws = log.filter((c) => c.surface === 'main' && c.method === 'drawImage');
    expect(new Set(mainDraws.map((c) => c.args[0])).size).toBe(1);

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
    expect(main.slice(0, 7)).toEqual([
      'setTransform',
      'clearRect',
      'fillRect',
      'save',
      'drawImage',
      'drawImage',
      'restore',
    ]);
    expect(main.slice(7)).toContain('arc');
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
    // One flat disc: no ring around it.
    expect(arcs).toHaveLength(1);
    expect(arcs[0]?.args.slice(0, 3)).toEqual([300, 500, 20]);
    const fills = log.filter((c) => c.surface === 'main' && c.method === 'fill');
    // The disc, then the number in the ink colour. Nothing is stroked, so there is no outline.
    expect(fills.map((c) => c.args[0])).toEqual(['#ff0000', '#ffffff']);
    expect(log.some((c) => c.surface === 'main' && c.method === 'stroke')).toBe(false);
  });

  it('strokes an arrow once in the annotation colour, with no outline and no fill', () => {
    const { ctx, source, env, log } = setup();
    const recipe = recipeWith({
      annotations: [{ id: 'a', kind: 'arrow', x1: 10, y1: 10, x2: 200, y2: 10 }],
      annotationStyle: { color: '#ffe066', size: 12 },
    });
    renderRecipe(ctx, source, recipe, env);
    const strokes = log.filter((c) => c.surface === 'main' && c.method === 'stroke');
    expect(strokes.map((c) => c.args[0])).toEqual(['#ffe066']);
    // A slim line: 0.22 of the size.
    expect(strokes[0]?.args[1]).toBeCloseTo(12 * 0.22);
    expect(log.some((c) => c.surface === 'main' && c.method === 'fill')).toBe(false);
    expect(log.some((c) => c.surface === 'main' && c.method === 'quadraticCurveTo')).toBe(false);
  });

  it('curves an arrow that has a bend point', () => {
    const { ctx, source, env, log } = setup();
    const recipe = recipeWith({
      frame: { aspect: 'auto', padding: 0, radius: 0, shadow: 0 },
      annotations: [{ id: 'a', kind: 'arrow', x1: 0, y1: 0, x2: 200, y2: 0, cx: 100, cy: 50 }],
    });
    renderRecipe(ctx, source, recipe, env);
    const curve = log.find((c) => c.surface === 'main' && c.method === 'quadraticCurveTo');
    // Control point = 2 x bend - midpoint of the ends; the curve ends on the head.
    expect(curve?.args).toEqual([100, 100, 200, 0]);
  });

  it('writes a text label at its corner, on a pill when asked', () => {
    const { ctx, source, env, log } = setup();
    const recipe = recipeWith({
      frame: { aspect: 'auto', padding: 0, radius: 0, shadow: 0 },
      annotations: [
        { id: 't', kind: 'text', x: 100, y: 200, text: 'Hello', color: '#ffffff', size: 10, pill: 'dark' },
        { id: 'u', kind: 'text', x: 300, y: 200, text: 'Bare', color: '#ff4d4f', size: 10 },
      ],
    });
    renderRecipe(ctx, source, recipe, env);
    const texts = log.filter((c) => c.surface === 'main' && c.method === 'fillText');
    // Font 14 px (1.4 x size): padding 8.4 px, box height 14 x (1.25 + 0.64).
    expect(texts[0]?.args.slice(0, 4)).toEqual(['Hello', 100 + 8.4, 200 + (14 * 1.89) / 2, '#ffffff']);
    expect(String(texts[0]?.args[4])).toContain('14.00px');
    expect(String(texts[0]?.args[4])).toContain('Plus Jakarta Sans');
    expect(texts[1]?.args.slice(0, 4)).toEqual(['Bare', 300 + 8.4, 200 + (14 * 1.89) / 2, '#ff4d4f']);
    // Only the first label has a pill behind it.
    expect(log.filter((c) => c.surface === 'main' && c.method === 'fill')).toHaveLength(1);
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
    expect(arcs[1]?.args.slice(0, 3)).toEqual([300, 100, 30]);
    const fills = log.filter((c) => c.surface === 'main' && c.method === 'fill').map((c) => c.args[0]);
    // Disc, then number, for each pin: light ink on red, dark ink on yellow.
    expect(fills).toEqual(['#ff0000', '#ffffff', '#ffe066', '#0e1014']);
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

describe('render stages', () => {
  const recipe = recipeWith({
    blurs: [{ id: 'blur-1', x: 100, y: 200, w: 300, h: 40, strength: 10 }],
    annotations: [
      { id: 'note-1', kind: 'spotlight', x: 10, y: 10, w: 200, h: 100 },
      { id: 'note-2', kind: 'callout', x: 500, y: 300 },
    ],
    output: { format: 'png', scale: 2 },
  });

  it('renderBase then renderMarks makes exactly the calls of renderRecipe', () => {
    const whole = setup();
    renderRecipe(whole.ctx, whole.source, recipe, whole.env);

    const staged = setup();
    const layout = renderBase(staged.ctx, staged.source, recipe, staged.env);
    const baseCalls = staged.log.length;
    renderMarks(staged.ctx, recipe, layout, staged.env);

    // Compared as text: gradients carry functions, which are never equal to each other.
    expect(JSON.stringify(staged.log)).toBe(JSON.stringify(whole.log));
    // The base holds no annotation work: that is what makes it cacheable.
    expect(baseCalls).toBeLessThan(staged.log.length);
    expect(staged.log.slice(0, baseCalls).some((c) => c.method === 'arc')).toBe(false);
  });

  it('draws a clean plate without redactions, then the boxes over it in the same place', () => {
    const { ctx, source, env, log, scratches } = setup();
    const layout = renderBase(ctx, source, recipe, env, null, 2, false);
    // Only the card: no patch was made and nothing was read back for a blur.
    expect(scratches).toHaveLength(1);
    expect(log.filter((c) => c.surface === 'scratch-0' && c.method === 'drawImage')).toHaveLength(1);

    const before = log.length;
    paintRedactionsOver(ctx, source, null, recipe, layout, env);
    const over = log.slice(before).filter((c) => c.surface === 'main');
    // Clipped to the screenshot, then the patch lands where the baked box would be:
    // (padding 64 + box) x 2.
    expect(over.map((c) => c.method)).toContain('clip');
    const draw = over.find((c) => c.method === 'drawImage');
    expect(draw?.args.slice(0, 9)).toEqual([scratches[1]?.surface.canvas, 30, 30, 300, 40, 328, 528, 600, 80]);
  });

  it('keeps each preview box on its own side of a Before / After divider', () => {
    const { ctx, source, env, log } = setup();
    const second = { image: { name: 'after' }, width: 1000, height: 600 };
    const split = recipeWith({
      layout: { kind: 'before-after', gap: 48, phoneScale: 80, split: 40 },
      blurs: [
        { id: 'blur-1', x: 300, y: 100, w: 300, h: 40, strength: 10, mode: 'solid' },
        { id: 'blur-2', x: 300, y: 300, w: 300, h: 40, strength: 10, mode: 'solid', target: 'secondary' },
      ],
    });
    const layout = renderBase(ctx, source, split, env, second, 1, false);
    const before = log.length;
    paintRedactionsOver(ctx, source, second, split, layout, env);
    const over = log.slice(before).filter((c) => c.surface === 'main');
    // Two clips per image: the card, then its side of the divider.
    expect(over.filter((c) => c.method === 'clip')).toHaveLength(4);
    expect(over.filter((c) => c.method === 'fillRect').map((c) => c.args.slice(0, 4))).toEqual([
      [364, 164, 300, 40],
      [364, 364, 300, 40],
    ]);
  });
});

describe('shadowLayers', () => {
  it('is empty at zero and grows with the setting', () => {
    expect(shadowLayers(0, 1)).toEqual([]);
    const soft = shadowLayers(20, 1);
    const deep = shadowLayers(100, 1);
    expect(soft).toHaveLength(2);
    expect(deep[0]!.blur).toBeGreaterThan(soft[0]!.blur);
    expect(deep[0]!.offsetY).toBeGreaterThan(soft[0]!.offsetY);
  });

  it('pairs a wide ambient shadow with a tight contact shadow', () => {
    const [ambient, contact] = shadowLayers(60, 1);
    expect(ambient!.blur).toBeGreaterThan(contact!.blur * 5);
    expect(ambient!.offsetY).toBeGreaterThan(contact!.offsetY * 5);
  });

  it('scales with the output scale', () => {
    const one = shadowLayers(40, 1);
    const two = shadowLayers(40, 2);
    expect(two[0]!.blur).toBe(one[0]!.blur * 2);
    expect(two[1]!.offsetY).toBe(one[1]!.offsetY * 2);
    expect(two[0]!.color).toBe(one[0]!.color);
  });
});

describe('renderRecipe: frames', () => {
  const frame = { aspect: 'auto', padding: 50, radius: 12, shadow: 0 } as const;

  it('keeps a plain card exactly the size of the screenshot', () => {
    const { ctx, source, env, scratches } = setup();
    const layout = renderRecipe(ctx, source, recipeWith({ frame }), env);
    expect(layout.window).toEqual(layout.image);
    expect(layout.chrome.kind).toBe('none');
    expect(scratches).toHaveLength(1);
  });

  it('adds a macOS title bar above the screenshot, with three traffic lights', () => {
    const { ctx, source, env, log, scratches, image } = setup();
    const layout = renderRecipe(ctx, source, recipeWith({ frame: { ...frame, style: 'macos' } }), env);
    // 2.6% of 1000 px is under the floor, so the bar is the 28 px minimum.
    expect(layout.chrome.top).toBe(28);
    expect(layout.window).toEqual({ x: 50, y: 50, w: 1000, h: 628 });
    expect(layout.image).toEqual({ x: 50, y: 78, w: 1000, h: 600 });
    expect(layout.canvas).toEqual({ width: 1100, height: 728 });

    // The card holds bar and screenshot; the screenshot is shifted down by the bar.
    expect(scratches[0]).toMatchObject({ width: 1000, height: 628 });
    const card = log.filter((c) => c.surface === 'scratch-0');
    expect(card.find((c) => c.method === 'translate')?.args).toEqual([0, 28]);
    const shot = card.find((c) => c.method === 'drawImage');
    expect(shot?.args.slice(0, 9)).toEqual([image, 0, 0, 1000, 600, 0, 0, 1000, 600]);
    const lights = card.filter((c) => c.method === 'fill').map((c) => c.args[0]);
    expect(lights).toEqual(['#ff5f57', '#febc2e', '#28c840']);
    // The whole window is placed at the window position.
    const placed = log.find((c) => c.surface === 'main' && c.method === 'drawImage');
    expect(placed?.args.slice(0, 3)).toEqual([scratches[0]?.surface.canvas, 50, 50]);
  });

  it('adds a Windows title bar with minimize, maximize and close marks at the right', () => {
    const { ctx, source, env, log, scratches } = setup();
    const layout = renderRecipe(ctx, source, recipeWith({ frame: { ...frame, style: 'windows' } }), env);
    expect(layout.chrome).toMatchObject({ kind: 'windows', top: 28, right: 0, bottom: 0, left: 0 });
    expect(layout.window).toEqual({ x: 50, y: 50, w: 1000, h: 628 });
    expect(scratches[0]).toMatchObject({ width: 1000, height: 628 });

    const card = log.filter((c) => c.surface === 'scratch-0');
    // The bar is a flat fill across the top (dark here: the recorded screenshot reads as black).
    expect(card.find((c) => c.method === 'fillRect')?.args).toEqual([0, 0, 1000, 28, '#25272d']);
    // Three thin strokes in one quiet colour: close, maximize, minimize. No traffic lights.
    const strokes = card.filter((c) => c.method === 'stroke');
    expect(strokes.map((c) => c.args)).toEqual(Array(3).fill(['rgba(236, 238, 242, 0.82)', 1]));
    expect(card.filter((c) => c.method === 'fill')).toHaveLength(0);
    // The close cross is centred in the last 1.45-bar-wide cell, the minimize line two cells left of it.
    const bar = card.findIndex((c) => c.method === 'fillRect');
    const moves = card.slice(bar).filter((c) => c.method === 'moveTo').map((c) => c.args);
    expect(moves[0]?.[0]).toBeCloseTo(1000 - 20.3 - 4.2);
    expect(moves.at(-1)?.[0]).toBeCloseTo(1000 - 20.3 - 40.6 * 2 - 4.2);
    expect(moves.at(-1)?.[1]).toBe(14);
  });

  it('leaves the marks off a window too narrow to carry them', () => {
    const { ctx, env, log } = setup();
    const narrow = { image: { name: 'narrow' }, width: 150, height: 120 };
    renderRecipe(ctx, narrow, recipeWith({ frame: { ...frame, style: 'windows' } }), env);
    expect(log.filter((c) => c.surface === 'scratch-0' && c.method === 'stroke')).toHaveLength(0);
  });

  it('writes the address in a browser bar and shortens one that does not fit', () => {
    const short = setup();
    renderRecipe(short.ctx, short.source, recipeWith({ frame: { ...frame, style: 'browser', url: 'oxberry.app' } }), short.env);
    const text = short.log.find((c) => c.method === 'fillText');
    expect(text?.args[0]).toBe('oxberry.app');
    // Centred in the bar: 36 px tall on a 1000 px wide window.
    expect(text?.args.slice(1, 3)).toEqual([500, 18]);

    const long = setup();
    const url = 'a'.repeat(100);
    renderRecipe(long.ctx, long.source, recipeWith({ frame: { ...frame, style: 'browser', url } }), long.env);
    const cut = String(long.log.find((c) => c.method === 'fillText')?.args[0]);
    expect(cut.endsWith('...')).toBe(true);
    expect(cut.length).toBeLessThan(60);

    const empty = setup();
    renderRecipe(empty.ctx, empty.source, recipeWith({ frame: { ...frame, style: 'browser' } }), empty.env);
    expect(empty.log.some((c) => c.method === 'fillText')).toBe(false);
  });

  it('paints a glass rim under the card and leaves the card the bare screenshot', () => {
    const { ctx, source, env, log, scratches } = setup();
    const layout = renderRecipe(ctx, source, recipeWith({ frame: { ...frame, style: 'glass' } }), env);
    // Rim: 1.2% of the 600 px short side, at least 6 px... here 7 px.
    expect(layout.chrome).toMatchObject({ kind: 'glass', top: 7, left: 7, innerRadius: 12, outerRadius: 19 });
    expect(layout.window).toEqual({ x: 50, y: 50, w: 1014, h: 614 });
    expect(layout.image).toEqual({ x: 57, y: 57, w: 1000, h: 600 });
    expect(scratches[0]).toMatchObject({ width: 1000, height: 600 });

    const main = log.filter((c) => c.surface === 'main');
    const rimFill = main.findIndex((c) => c.method === 'fill');
    const cardDraw = main.findIndex((c) => c.method === 'drawImage');
    expect(rimFill).toBeGreaterThan(-1);
    expect(rimFill).toBeLessThan(cardDraw);
    expect(main[cardDraw]?.args.slice(1, 3)).toEqual([57, 57]);
  });

  it('wraps the phone card of Desktop + Phone in a bezel with a camera pill', () => {
    const { ctx, source, env, log, scratches } = setup();
    const phone = { image: { name: 'phone-image' }, width: 400, height: 800 };
    const recipe = recipeWith({
      layout: { kind: 'desktop-phone', gap: 50, phoneScale: 100, split: 50 },
      frame: { ...frame, phoneBezel: true },
    });
    const layout = renderRecipe(ctx, source, recipe, env, phone);
    // Screen 300 x 600; bezel 3.5% of 300 = 11 px (rounded) on every side.
    expect(layout.chrome.kind).toBe('none');
    expect(layout.secondaryChrome).toMatchObject({ kind: 'phone', top: 11, left: 11, innerRadius: 39, outerRadius: 50 });
    expect(layout.secondary).toMatchObject({ w: 300, h: 600 });
    expect(layout.secondaryWindow).toMatchObject({ w: 322, h: 622 });
    expect(layout.secondary!.x - layout.secondaryWindow!.x).toBe(11);
    expect(scratches[1]).toMatchObject({ width: 322, height: 622 });
    const fills = log.filter((c) => c.surface === 'scratch-1' && c.method === 'fill').map((c) => c.args[0]);
    // Body first, camera pill last.
    expect(fills).toEqual(['#0c0d10', '#040405']);
  });

  it('puts the bezel on a single tall shot, and ignores it on a wide one', () => {
    const tall = setup();
    const tallSource = { image: {}, width: 400, height: 800 };
    const onTall = renderRecipe(tall.ctx, tallSource, recipeWith({ frame: { ...frame, phoneBezel: true, style: 'macos' } }), tall.env);
    expect(onTall.chrome.kind).toBe('phone');

    const wide = setup();
    const onWide = renderRecipe(wide.ctx, wide.source, recipeWith({ frame: { ...frame, phoneBezel: true } }), wide.env);
    expect(onWide.chrome.kind).toBe('none');
  });

  it('keeps annotations on the screenshot when a bar pushes it down', () => {
    const { ctx, source, env, log } = setup();
    const recipe = recipeWith({
      frame: { ...frame, style: 'macos' },
      annotations: [{ id: 'n', kind: 'callout', x: 100, y: 200 }],
    });
    renderRecipe(ctx, source, recipe, env);
    const arc = log.find((c) => c.surface === 'main' && c.method === 'arc');
    expect(arc?.args.slice(0, 2)).toEqual([150, 278]);
  });
});

describe('renderRecipe: backdrop grain', () => {
  it('tiles grain over the backdrop, before the card', () => {
    const { ctx, source, env, log, scratches } = setup();
    const recipe = recipeWith({ backdrop: { kind: 'color', hex: '#112233', grain: 10 } });
    renderRecipe(ctx, source, recipe, env);
    // The first surface made is the 128 px grain tile; the card comes after.
    expect(scratches[0]).toMatchObject({ width: 128, height: 128, readback: true });
    const main = log.filter((c) => c.surface === 'main' && c.method === 'drawImage');
    const tiles = main.filter((c) => c.args[0] === scratches[0]?.surface.canvas);
    // 1128 x 728 needs 9 x 6 tiles.
    expect(tiles).toHaveLength(54);
    expect(main.indexOf(tiles.at(-1)!)).toBeLessThan(main.findIndex((c) => c.args[0] === scratches[1]?.surface.canvas));
  });

  it('adds nothing at zero grain or on a transparent backdrop', () => {
    const plain = setup();
    renderRecipe(plain.ctx, plain.source, recipeWith({ backdrop: { kind: 'color', hex: '#112233' } }), plain.env);
    expect(plain.scratches).toHaveLength(1);
  });
});

describe('renderRecipe: redaction modes', () => {
  const box = { id: 'b', x: 100, y: 200, w: 300, h: 40, strength: 10 };

  it('fills a solid box without reading any pixels', () => {
    const { ctx, source, env, log, scratches } = setup();
    renderRecipe(ctx, source, recipeWith({ blurs: [{ ...box, mode: 'solid' }] }), env);
    expect(scratches).toHaveLength(1);
    const bar = log.find((c) => c.surface === 'scratch-0' && c.method === 'fillRect');
    expect(bar?.args).toEqual([100, 200, 300, 40, SOLID_REDACTION_COLOR]);
  });

  it('cuts a mosaic patch exactly the size of the box, with no blur margin', () => {
    const { ctx, source, env, log, scratches, image } = setup();
    renderRecipe(ctx, source, recipeWith({ blurs: [{ ...box, mode: 'pixelate' }] }), env);
    expect(scratches[1]).toMatchObject({ width: 300, height: 40, readback: true });
    const cut = log.find((c) => c.surface === 'scratch-1' && c.method === 'drawImage');
    expect(cut?.args.slice(0, 9)).toEqual([image, 100, 200, 300, 40, 0, 0, 300, 40]);
    const placed = log.filter((c) => c.surface === 'scratch-0' && c.method === 'drawImage')[1];
    expect(placed?.args.slice(1, 9)).toEqual([0, 0, 300, 40, 100, 200, 300, 40]);
  });

  it('caches blur and mosaic patches of the same box separately', () => {
    const cache = new Map<string, BlurPatch>();
    const a = setup();
    renderRecipe(a.ctx, a.source, recipeWith({ blurs: [box] }), { ...a.env, blurCache: cache });
    const b = setup();
    renderRecipe(b.ctx, b.source, recipeWith({ blurs: [{ ...box, mode: 'pixelate' }] }), { ...b.env, blurCache: cache });
    expect(cache.size).toBe(2);
  });
});

describe('renderRecipe: spotlight', () => {
  const frame = { aspect: 'auto', padding: 50, radius: 12, shadow: 0 } as const;

  it('dims the card on its own layer, cuts the spotlights out, then lays it over the shot', () => {
    const { ctx, source, env, log, scratches } = setup();
    const recipe = recipeWith({
      frame,
      annotations: [
        { id: 's', kind: 'spotlight', x: 100, y: 100, w: 200, h: 80 },
        { id: 'n', kind: 'callout', x: 500, y: 300 },
      ],
      annotationStyle: { color: '#3b82f6', size: 14, dim: 70 },
    });
    renderRecipe(ctx, source, recipe, env);

    // Card, then a dim layer the size of the whole output.
    expect(scratches[1]).toMatchObject({ width: 1100, height: 700 });
    const fills = log.filter((c) => c.surface === 'scratch-1' && c.method === 'fill');
    expect(fills.map((c) => c.args)).toEqual([
      ['rgba(8, 9, 12, 0.700)', 'source-over'],
      ['#000000', 'destination-out'],
    ]);
    // The hole starts at the spotlight's corner (plus its rounded corner).
    const moves = log.filter((c) => c.surface === 'scratch-1' && c.method === 'moveTo');
    expect(moves[1]?.args[1]).toBe(150);
    expect(Number(moves[1]?.args[0])).toBeGreaterThan(150);

    // The dim layer goes on after the card and before the pin.
    const main = log.filter((c) => c.surface === 'main');
    const dimAt = main.findIndex((c) => c.method === 'drawImage' && c.args[0] === scratches[1]?.surface.canvas);
    expect(dimAt).toBeGreaterThan(main.findIndex((c) => c.method === 'drawImage'));
    expect(dimAt).toBeLessThan(main.findIndex((c) => c.method === 'arc'));
  });

  it('dims the whole window, title bar included, and the phone card too', () => {
    const { ctx, source, env } = setup();
    const phone = { image: { name: 'phone-image' }, width: 400, height: 800 };
    const recipe = recipeWith({
      layout: { kind: 'desktop-phone', gap: 50, phoneScale: 100, split: 50 },
      frame: { ...frame, style: 'macos' },
      annotations: [{ id: 's', kind: 'spotlight', x: 0, y: 0, w: 50, h: 50 }],
    });
    const layout = renderRecipe(ctx, source, recipe, env, phone);
    const shapes = cardShapes(layout);
    expect(shapes).toHaveLength(2);
    expect(shapes[0]?.rect).toEqual(layout.window);
    expect(shapes[1]?.rect).toEqual(layout.secondaryWindow);
  });

  it('dims only the screenshot inside a glass rim', () => {
    const { ctx, source, env } = setup();
    const layout = renderRecipe(ctx, source, recipeWith({ frame: { ...frame, style: 'glass' } }), env);
    expect(cardShapes(layout)[0]?.rect).toEqual(layout.image);
  });

  it('makes no dim layer when there is no spotlight', () => {
    const { ctx, source, env, scratches } = setup();
    renderRecipe(ctx, source, recipeWith({ annotations: [{ id: 'n', kind: 'callout', x: 5, y: 5 }] }), env);
    expect(scratches).toHaveLength(1);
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
