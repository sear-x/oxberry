import { getBackdropPreset, linearGradientLine, type BackdropPaint } from '../backdrop/presets';
import { BLUR_PASSES, boxBlurRGBA } from '../blur/boxBlur';
import { blurRadiusForStrength, expandWithinSource, intersectWithSource } from '../blur/geometry';
import type { Rect } from '../geometry';
import { computeLayout, type Layout } from '../layout/layout';
import type { Backdrop, BlurRegion, OutputScale, OxberryRecipe } from '../recipe/schema';
import type { BlurPatch, Canvas2DLike, RenderEnv, RenderSource, ScratchSurface } from './types';

export interface ShadowParams {
  blur: number;
  offsetY: number;
  color: string;
}

/** Maps the 0-100 shadow setting to real shadow values in output pixels. Null means no shadow. */
export function shadowParams(shadow: number, scale: OutputScale): ShadowParams | null {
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

function blurKey(box: Rect, radius: number): string {
  return `${box.x}:${box.y}:${box.w}:${box.h}:${radius}`;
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

function drawBlurRegion(
  ctx: Canvas2DLike,
  source: RenderSource,
  region: BlurRegion,
  pixelsPerSourceX: number,
  pixelsPerSourceY: number,
  env: RenderEnv,
): void {
  const box = intersectWithSource(region, source);
  if (!box) return;
  const radius = blurRadiusForStrength(region.strength);
  const key = blurKey(box, radius);

  let patch = env.blurCache?.get(key);
  if (!patch) {
    patch = makeBlurPatch(source, box, radius, env);
    env.blurCache?.set(key, patch);
  }

  ctx.drawImage(
    patch.surface.canvas,
    patch.offsetX,
    patch.offsetY,
    box.w,
    box.h,
    box.x * pixelsPerSourceX,
    box.y * pixelsPerSourceY,
    box.w * pixelsPerSourceX,
    box.h * pixelsPerSourceY,
  );
}

/** The screenshot with rounded corners and blur boxes applied, at output resolution. */
function buildCard(source: RenderSource, recipe: OxberryRecipe, layout: Layout, env: RenderEnv): ScratchSurface {
  const width = layout.image.w * layout.scale;
  const height = layout.image.h * layout.scale;
  const card = env.createScratch(width, height, false);
  const ctx = card.ctx;

  ctx.save();
  roundedRectPath(ctx, { x: 0, y: 0, w: width, h: height }, layout.radius * layout.scale);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source.image, 0, 0, source.width, source.height, 0, 0, width, height);
  for (const region of recipe.blurs) {
    drawBlurRegion(ctx, source, region, width / source.width, height / source.height, env);
  }
  ctx.restore();
  return card;
}

/**
 * Draws a complete recipe onto `ctx`: backdrop, then the screenshot card with
 * its shadow. The target canvas must already be `layout.output` pixels in size
 * (call computeLayout first to size it). Returns the layout that was used.
 *
 * The same inputs always produce the same pixels on a given canvas backend.
 */
export function renderRecipe(
  ctx: Canvas2DLike,
  source: RenderSource,
  recipe: OxberryRecipe,
  env: RenderEnv,
): Layout {
  const layout = computeLayout(source, recipe.frame, recipe.output.scale);
  const { width, height } = layout.output;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  paintBackdrop(ctx, recipe.backdrop, width, height);

  const card = buildCard(source, recipe, layout, env);

  ctx.save();
  const shadow = shadowParams(recipe.frame.shadow, layout.scale);
  if (shadow) {
    ctx.shadowColor = shadow.color;
    ctx.shadowBlur = shadow.blur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = shadow.offsetY;
  }
  ctx.drawImage(card.canvas, layout.image.x * layout.scale, layout.image.y * layout.scale);
  ctx.restore();

  return layout;
}
