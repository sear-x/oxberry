import { getBackdropPreset, linearGradientLine, type BackdropPaint } from '../backdrop/presets';
import { BLUR_PASSES, boxBlurRGBA } from '../blur/boxBlur';
import { blurRadiusForStrength, expandWithinSource, intersectWithSource } from '../blur/geometry';
import type { Rect, Size } from '../geometry';
import { boxRectToContent, contentRectToBox, coverCrop, coverFit } from '../layout/fitCover';
import { computeLayout, type Layout } from '../layout/layout';
import type { Backdrop, BlurRegion, OxberryRecipe } from '../recipe/schema';
import { drawAnnotations } from './annotations';
import type { BlurPatch, Canvas2DLike, RenderEnv, RenderSource, ScratchSurface } from './types';

/** Before / After divider, in 1x layout pixels. */
const DIVIDER_WIDTH = 2;
const DIVIDER_COLOR = 'rgba(255, 255, 255, 0.92)';

export interface ShadowParams {
  blur: number;
  offsetY: number;
  color: string;
}

/** Maps the 0-100 shadow setting to real shadow values in output pixels. Null means no shadow. */
export function shadowParams(shadow: number, scale: number): ShadowParams | null {
  if (!(shadow > 0)) return null;
  const t = Math.min(1, shadow / 100);
  return {
    blur: (12 + 68 * t) * scale,
    offsetY: (4 + 28 * t) * scale,
    color: `rgba(0, 0, 0, ${(0.2 + 0.4 * t).toFixed(3)})`,
  };
}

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

export function paintBackdrop(ctx: Canvas2DLike, backdrop: Backdrop, width: number, height: number): void {
  switch (backdrop.kind) {
    case 'transparent':
      return;
    case 'color':
      paint(ctx, { type: 'solid', color: backdrop.hex }, width, height);
      return;
    case 'preset':
      paint(ctx, getBackdropPreset(backdrop.id).paint, width, height);
      return;
  }
}

export function roundedRectPath(ctx: Canvas2DLike, rect: Rect, radius: number): void {
  const r = Math.max(0, Math.min(radius, rect.w / 2, rect.h / 2));
  const right = rect.x + rect.w;
  const bottom = rect.y + rect.h;
  ctx.beginPath();
  ctx.moveTo(rect.x + r, rect.y);
  ctx.lineTo(right - r, rect.y);
  ctx.arcTo(right, rect.y, right, rect.y + r, r);
  ctx.lineTo(right, bottom - r);
  ctx.arcTo(right, bottom, right - r, bottom, r);
  ctx.lineTo(rect.x + r, bottom);
  ctx.arcTo(rect.x, bottom, rect.x, bottom - r, r);
  ctx.lineTo(rect.x, rect.y + r);
  ctx.arcTo(rect.x, rect.y, rect.x + r, rect.y, r);
  ctx.closePath();
}

/** `tag` separates the two source images, which can hold boxes with the same numbers. */
function blurKey(tag: string, box: Rect, radius: number): string {
  return `${tag}:${box.x}:${box.y}:${box.w}:${box.h}:${radius}`;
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

/**
 * Blurs `box` (whole pixels of `source`) and draws the result into `dest` on
 * the card. Patches are cached by box and radius.
 */
function drawBlurBox(
  ctx: Canvas2DLike,
  source: RenderSource,
  tag: string,
  box: Rect,
  radius: number,
  dest: Rect,
  env: RenderEnv,
): void {
  const key = blurKey(tag, box, radius);
  let patch = env.blurCache?.get(key);
  if (!patch) {
    patch = makeBlurPatch(source, box, radius, env);
    env.blurCache?.set(key, patch);
  }
  ctx.drawImage(patch.surface.canvas, patch.offsetX, patch.offsetY, box.w, box.h, dest.x, dest.y, dest.w, dest.h);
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
    drawBlurBox(ctx, source, tag, box, blurRadiusForStrength(region.strength), dest, env);
  }
}

/**
 * The After half of a Before / After card: the second image scaled to cover
 * the card, shown right of the divider. Every main-screenshot blur box is
 * applied to it as well, so a box over the After half hides the After pixels,
 * not just the Before pixels underneath. Boxes that target the second image
 * are in its own pixels and hide the After half only.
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
    const own = isSecondaryBlur(region);
    const box = intersectWithSource(own ? region : boxRectToContent(region, fit), secondary);
    if (!box) continue;
    const onCard = contentRectToBox(box, fit);
    const dest = { x: onCard.x * kx, y: onCard.y * ky, w: onCard.w * kx, h: onCard.h * ky };
    const strength = blurRadiusForStrength(region.strength);
    // A main-screenshot box stays as strong on screen as it is on the Before half.
    const radius = own ? strength : Math.max(1, Math.round(strength / fit.scale));
    drawBlurBox(ctx, secondary, 's', box, radius, dest, env);
  }
  ctx.restore();

  const thickness = DIVIDER_WIDTH * scale;
  ctx.fillStyle = DIVIDER_COLOR;
  ctx.fillRect(splitPx - thickness / 2, 0, thickness, height);
}

/**
 * One screenshot as a rounded card at output resolution. `decorate` draws on
 * top of the screenshot while the rounded clip is still active.
 */
function buildCard(
  source: RenderSource,
  width: number,
  height: number,
  radius: number,
  env: RenderEnv,
  decorate?: (ctx: Canvas2DLike) => void,
): ScratchSurface {
  const card = env.createScratch(width, height, false);
  const ctx = card.ctx;

  ctx.save();
  roundedRectPath(ctx, { x: 0, y: 0, w: width, h: height }, radius);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source.image, 0, 0, source.width, source.height, 0, 0, width, height);
  decorate?.(ctx);
  ctx.restore();
  return card;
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
 * Draws a complete recipe onto `ctx`: backdrop, the screenshot card(s) with
 * their shadow, then annotations. The target canvas must already be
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
  const layout = layoutForRecipe(recipe, source, secondary, scale);
  const { width, height } = layout.output;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  paintBackdrop(ctx, recipe.backdrop, width, height);

  const primaryBlurs = recipe.blurs.filter((region) => !isSecondaryBlur(region));
  const secondaryBlurs = recipe.blurs.filter(isSecondaryBlur);

  const cardW = layout.image.w * scale;
  const cardH = layout.image.h * scale;
  const splitX = layout.splitX;
  const card = buildCard(source, cardW, cardH, layout.radius * scale, env, (cardCtx) => {
    drawCardBlurs(cardCtx, source, 'p', primaryBlurs, cardW, cardH, env);
    if (layout.kind === 'before-after' && secondary && splitX !== null) {
      drawAfterHalf(cardCtx, source, secondary, recipe.blurs, cardW, cardH, splitX, scale, env);
    }
  });

  ctx.save();
  const shadow = shadowParams(recipe.frame.shadow, scale);
  if (shadow) {
    ctx.shadowColor = shadow.color;
    ctx.shadowBlur = shadow.blur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = shadow.offsetY;
  }
  ctx.drawImage(card.canvas, layout.image.x * scale, layout.image.y * scale);
  if (layout.kind === 'desktop-phone' && secondary && layout.secondary) {
    const phoneW = layout.secondary.w * scale;
    const phoneH = layout.secondary.h * scale;
    const phone = buildCard(secondary, phoneW, phoneH, layout.secondaryRadius * scale, env, (cardCtx) =>
      drawCardBlurs(cardCtx, secondary, 's', secondaryBlurs, phoneW, phoneH, env),
    );
    ctx.drawImage(phone.canvas, layout.secondary.x * scale, layout.secondary.y * scale);
  }
  ctx.restore();

  drawAnnotations(ctx, recipe, layout);
  return layout;
}
