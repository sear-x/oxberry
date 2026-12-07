import { paintGrain } from '../backdrop/grain';
import { getBackdropPreset, linearGradientLine, type BackdropPaint } from '../backdrop/presets';
import { BLUR_PASSES, boxBlurRGBA } from '../blur/boxBlur';
import { pixelateRGBA, pixelBlockForStrength } from '../blur/pixelate';
import { blurRadiusForStrength, expandWithinSource, intersectWithSource } from '../blur/geometry';
import type { Rect, Size } from '../geometry';
import { blurSpace, blurVisibleSpan, spaceRectToLayout } from '../layout/cardSpace';
import { contentRectToBox, coverCrop, coverFit } from '../layout/fitCover';
import { computeLayout, type Layout } from '../layout/layout';
import { BLUR_TARGETS, type Backdrop, type BlurMode, type BlurRegion, type OxberryRecipe } from '../recipe/schema';
import { drawAnnotations } from './annotations';
import { buildCard, drawCardWithShadow, paintGlassRim, shadowLayers } from './frame';
import { roundedRectPath } from './paths';
import { drawSpotlights } from './spotlight';
import type { BlurPatch, Canvas2DLike, RenderEnv, RenderSource } from './types';

/** Before / After divider, in 1x layout pixels. */
const DIVIDER_WIDTH = 2;
const DIVIDER_COLOR = 'rgba(255, 255, 255, 0.92)';

/** Fill of a `solid` redaction box: an opaque bar that nothing can be recovered from. */
export const SOLID_REDACTION_COLOR = '#0b0c0e';

function paint(ctx: Canvas2DLike, def: BackdropPaint, width: number, height: number): void {
  switch (def.type) {
    case 'solid':
      ctx.fillStyle = def.color;
      ctx.fillRect(0, 0, width, height);
      return;
    case 'linear': {
      const line = linearGradientLine(def.angle, width, height);
      const gradient = ctx.createLinearGradient(line.x0, line.y0, line.x1, line.y1);
      for (const stop of def.stops) gradient.addColorStop(stop.at, stop.color);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
      return;
    }
    case 'mesh': {
      ctx.fillStyle = def.base;
      ctx.fillRect(0, 0, width, height);
      const longSide = Math.max(width, height);
      for (const blob of def.blobs) {
        const cx = blob.x * width;
        const cy = blob.y * height;
        const [r, g, b] = blob.rgb;
        const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, blob.r * longSide);
        gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${blob.alpha})`);
        gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
      }
      return;
    }
  }
}

/**
 * Paints the backdrop over the whole canvas, then its film grain. `env` is
 * only needed for grain; without it the backdrop is painted smooth.
 */
export function paintBackdrop(
  ctx: Canvas2DLike,
  backdrop: Backdrop,
  width: number,
  height: number,
  env?: RenderEnv,
): void {
  switch (backdrop.kind) {
    case 'transparent':
      return;
    case 'color':
      paint(ctx, { type: 'solid', color: backdrop.hex }, width, height);
      break;
    case 'preset':
      paint(ctx, getBackdropPreset(backdrop.id).paint, width, height);
      break;
  }
  if (env && backdrop.grain) paintGrain(ctx, backdrop.grain, width, height, env);
}

/** `tag` separates the two source images, which can hold boxes with the same numbers. */
function patchKey(tag: string, mode: BlurMode, box: Rect, amount: number): string {
  return `${tag}:${mode}:${box.x}:${box.y}:${box.w}:${box.h}:${amount}`;
}

/**
 * Blurs one box of the source image at source resolution. The patch includes a
 * margin of real neighbouring pixels so the edges of the box blur correctly.
 */
function makeBlurPatch(source: RenderSource, box: Rect, radius: number, env: RenderEnv): BlurPatch {
  const area = expandWithinSource(box, radius * BLUR_PASSES, source);
  const surface = env.createScratch(area.w, area.h, true);
  surface.ctx.drawImage(source.image, area.x, area.y, area.w, area.h, 0, 0, area.w, area.h);
  const pixels = surface.ctx.getImageData(0, 0, area.w, area.h);
  boxBlurRGBA(pixels.data, area.w, area.h, radius, BLUR_PASSES);
  surface.ctx.putImageData(pixels, 0, 0);
  return { surface, offsetX: box.x - area.x, offsetY: box.y - area.y };
}

/** Turns one box of the source image into mosaic blocks, at source resolution. */
function makePixelPatch(source: RenderSource, box: Rect, block: number, env: RenderEnv): BlurPatch {
  const surface = env.createScratch(box.w, box.h, true);
  surface.ctx.drawImage(source.image, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
  const pixels = surface.ctx.getImageData(0, 0, box.w, box.h);
  pixelateRGBA(pixels.data, box.w, box.h, block);
  surface.ctx.putImageData(pixels, 0, 0);
  return { surface, offsetX: 0, offsetY: 0 };
}

/**
 * Hides `box` (whole pixels of `source`) and draws the result into `dest` on
 * the card, in the region's own mode. Blurred and mosaic patches are cached by
 * box, mode and strength; a solid bar needs no pixels at all.
 */
function drawRedaction(
  ctx: Canvas2DLike,
  source: RenderSource,
  tag: string,
  region: BlurRegion,
  box: Rect,
  dest: Rect,
  env: RenderEnv,
): void {
  const mode = region.mode ?? 'blur';
  if (mode === 'solid') {
    ctx.fillStyle = SOLID_REDACTION_COLOR;
    ctx.fillRect(dest.x, dest.y, dest.w, dest.h);
    return;
  }
  const amount = mode === 'pixelate' ? pixelBlockForStrength(region.strength) : blurRadiusForStrength(region.strength);
  const key = patchKey(tag, mode, box, amount);
  let patch = env.blurCache?.get(key);
  if (!patch) {
    patch = mode === 'pixelate' ? makePixelPatch(source, box, amount, env) : makeBlurPatch(source, box, amount, env);
    env.blurCache?.set(key, patch);
  }
  // Mosaic blocks keep hard edges; a blur is scaled smoothly.
  ctx.imageSmoothingEnabled = mode !== 'pixelate';
  ctx.drawImage(patch.surface.canvas, patch.offsetX, patch.offsetY, box.w, box.h, dest.x, dest.y, dest.w, dest.h);
  ctx.imageSmoothingEnabled = true;
}

function isSecondaryBlur(region: BlurRegion): boolean {
  return region.target === 'secondary';
}

/**
 * Blur boxes belonging to `source`, drawn onto its own card, which is
 * `width` x `height` pixels in size. `tag` names the image in the blur cache.
 */
function drawCardBlurs(
  ctx: Canvas2DLike,
  source: RenderSource,
  tag: string,
  blurs: readonly BlurRegion[],
  width: number,
  height: number,
  env: RenderEnv,
): void {
  const kx = width / source.width;
  const ky = height / source.height;
  for (const region of blurs) {
    const box = intersectWithSource(region, source);
    if (!box) continue;
    const dest = { x: box.x * kx, y: box.y * ky, w: box.w * kx, h: box.h * ky };
    drawRedaction(ctx, source, tag, region, box, dest, env);
  }
}

/**
 * The After half of a Before / After card: the second image scaled to cover
 * the card, shown right of the divider. It is painted over the Before image,
 * so a main-screenshot blur box ends cleanly at the divider. `blurs` are the
 * boxes that target the second image; they are in its own pixels and are
 * clipped to the After half, so they never spill onto the Before side.
 */
function drawAfterHalf(
  ctx: Canvas2DLike,
  primary: RenderSource,
  secondary: RenderSource,
  blurs: readonly BlurRegion[],
  width: number,
  height: number,
  splitX: number,
  scale: number,
  env: RenderEnv,
): void {
  const kx = width / primary.width;
  const ky = height / primary.height;
  const splitPx = Math.round(splitX * kx);
  const crop = coverCrop(secondary, primary);
  const fit = coverFit(secondary, primary);

  ctx.save();
  roundedRectPath(ctx, { x: splitPx, y: 0, w: width - splitPx, h: height }, 0);
  ctx.clip();
  ctx.drawImage(secondary.image, crop.x, crop.y, crop.w, crop.h, 0, 0, width, height);
  for (const region of blurs) {
    const box = intersectWithSource(region, secondary);
    if (!box) continue;
    const onCard = contentRectToBox(box, fit);
    const dest = { x: onCard.x * kx, y: onCard.y * ky, w: onCard.w * kx, h: onCard.h * ky };
    drawRedaction(ctx, secondary, 's', region, box, dest, env);
  }
  ctx.restore();

  const thickness = DIVIDER_WIDTH * scale;
  ctx.fillStyle = DIVIDER_COLOR;
  ctx.fillRect(splitPx - thickness / 2, 0, thickness, height);
}

/**
 * The layout a recipe produces for the given images. Use it to size the target
 * canvas. `scale` defaults to the recipe's output scale; pass another value to
 * render the same composition at a different pixel density (the studio does
 * this to keep a zoomed-in preview sharp).
 */
export function layoutForRecipe(
  recipe: OxberryRecipe,
  source: Size,
  secondary: Size | null = null,
  scale: number = recipe.output.scale,
): Layout {
  return computeLayout(source, recipe.frame, scale, { layout: recipe.layout, secondary });
}

/**
 * The first stage of a render: backdrop and grain, then the screenshot card(s)
 * with their frame, shadow and redactions. Everything except the spotlight dim
 * and the annotations (see renderMarks). The target canvas must already be
 * `layout.output` pixels in size.
 *
 * With `redactions` off the cards are drawn bare. The studio uses that as a
 * clean plate under paintRedactionsOver while a box is being dragged.
 */
export function renderBase(
  ctx: Canvas2DLike,
  source: RenderSource,
  recipe: OxberryRecipe,
  env: RenderEnv,
  secondary: RenderSource | null = null,
  scale: number = recipe.output.scale,
  redactions = true,
): Layout {
  const layout = layoutForRecipe(recipe, source, secondary, scale);
  const { width, height } = layout.output;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  paintBackdrop(ctx, recipe.backdrop, width, height, env);

  const blurs = redactions ? recipe.blurs : [];
  const primaryBlurs = blurs.filter((region) => !isSecondaryBlur(region));
  const secondaryBlurs = blurs.filter(isSecondaryBlur);
  const shadows = shadowLayers(recipe.frame.shadow, scale);

  /** Where a card goes: the screenshot itself inside a glass rim, else the whole window. */
  const place = (kind: string, window: Rect, screen: Rect): Rect => (kind === 'glass' ? screen : window);

  const cardW = layout.image.w * scale;
  const cardH = layout.image.h * scale;
  const splitX = layout.splitX;
  const card = buildCard(source, cardW, cardH, layout.chrome, recipe.frame, scale, env, (cardCtx) => {
    drawCardBlurs(cardCtx, source, 'p', primaryBlurs, cardW, cardH, env);
    if (layout.kind === 'before-after' && secondary && splitX !== null) {
      drawAfterHalf(cardCtx, source, secondary, secondaryBlurs, cardW, cardH, splitX, scale, env);
    }
  });

  ctx.save();
  if (layout.chrome.kind === 'glass') {
    const rim = layout.window;
    paintGlassRim(
      ctx,
      { x: rim.x * scale, y: rim.y * scale, w: rim.w * scale, h: rim.h * scale },
      layout.chrome.outerRadius * scale,
      scale,
    );
  }
  const mainAt = place(layout.chrome.kind, layout.window, layout.image);
  drawCardWithShadow(ctx, card, mainAt.x * scale, mainAt.y * scale, shadows);

  if (
    layout.kind === 'desktop-phone' &&
    secondary &&
    layout.secondary &&
    layout.secondaryWindow &&
    layout.secondaryChrome
  ) {
    const phoneW = layout.secondary.w * scale;
    const phoneH = layout.secondary.h * scale;
    const phone = buildCard(secondary, phoneW, phoneH, layout.secondaryChrome, recipe.frame, scale, env, (cardCtx) =>
      drawCardBlurs(cardCtx, secondary, 's', secondaryBlurs, phoneW, phoneH, env),
    );
    if (layout.secondaryChrome.kind === 'glass') {
      const rim = layout.secondaryWindow;
      paintGlassRim(
        ctx,
        { x: rim.x * scale, y: rim.y * scale, w: rim.w * scale, h: rim.h * scale },
        layout.secondaryChrome.outerRadius * scale,
        scale,
      );
    }
    const phoneAt = place(layout.secondaryChrome.kind, layout.secondaryWindow, layout.secondary);
    drawCardWithShadow(ctx, phone, phoneAt.x * scale, phoneAt.y * scale, shadows);
  }
  ctx.restore();
  return layout;
}

/**
 * The second stage of a render, drawn over a finished base: the spotlight dim,
 * then the annotations. `layout` is the one renderBase returned.
 */
export function renderMarks(ctx: Canvas2DLike, recipe: OxberryRecipe, layout: Layout, env: RenderEnv): void {
  drawSpotlights(ctx, recipe, layout, env);
  drawAnnotations(ctx, recipe, layout);
}

/**
 * Draws every redaction box straight onto a finished composition instead of
 * into its card. A fast stand-in for a full render while a box is being
 * dragged: the boxes land in the same place and are held inside their
 * screenshot (and on their own side of a Before / After divider), but the
 * result is a preview, not the export. Edges can differ from the real render
 * by a fraction of a pixel, and a box under a Before / After divider line is
 * drawn over the line.
 */
export function paintRedactionsOver(
  ctx: Canvas2DLike,
  source: RenderSource,
  secondary: RenderSource | null,
  recipe: OxberryRecipe,
  layout: Layout,
  env: RenderEnv,
): void {
  const scale = layout.scale;
  for (const target of BLUR_TARGETS) {
    const image = target === 'secondary' ? secondary : source;
    const space = blurSpace(layout, target);
    if (!image || !space) continue;
    const regions = recipe.blurs.filter((region) => (region.target ?? 'primary') === target);
    if (regions.length === 0) continue;

    // A phone-card box is held inside the phone; every other box inside the main screenshot.
    const phone = target === 'secondary' && layout.kind === 'desktop-phone' ? layout.secondary : null;
    const card = phone ?? layout.image;
    const radius = phone ? layout.secondaryRadius : layout.radius;
    const span = blurVisibleSpan(layout, target);

    ctx.save();
    roundedRectPath(ctx, { x: card.x * scale, y: card.y * scale, w: card.w * scale, h: card.h * scale }, radius * scale);
    ctx.clip();
    if (span) {
      roundedRectPath(ctx, { x: span.from * scale, y: card.y * scale, w: (span.to - span.from) * scale, h: card.h * scale }, 0);
      ctx.clip();
    }
    for (const region of regions) {
      const box = intersectWithSource(region, image);
      if (!box) continue;
      const at = spaceRectToLayout(box, space);
      const dest = { x: at.x * scale, y: at.y * scale, w: at.w * scale, h: at.h * scale };
      drawRedaction(ctx, image, target === 'secondary' ? 's' : 'p', region, box, dest, env);
    }
    ctx.restore();
  }
}

/**
 * Draws a complete recipe onto `ctx`: backdrop and grain, the screenshot
 * card(s) with their frame and shadow, the spotlight dim, then annotations
 * (renderBase, then renderMarks). The target canvas must already be
 * `layout.output` pixels in size (call layoutForRecipe first to size it).
 * Returns the layout that was used.
 *
 * `secondary` is the second screenshot of a multi-shot layout. Without it the
 * recipe renders as a single shot, whatever its layout says, and blur boxes
 * that target the second screenshot are skipped.
 *
 * `scale` overrides the recipe's output scale (see layoutForRecipe).
 *
 * The same inputs always produce the same pixels on a given canvas backend.
 */
export function renderRecipe(
  ctx: Canvas2DLike,
  source: RenderSource,
  recipe: OxberryRecipe,
  env: RenderEnv,
  secondary: RenderSource | null = null,
  scale: number = recipe.output.scale,
): Layout {
  const layout = renderBase(ctx, source, recipe, env, secondary, scale);
  renderMarks(ctx, recipe, layout, env);
  return layout;
}
