import { clamp, type Rect } from '../geometry';
import type { Layout } from '../layout/layout';
import { DEFAULT_SPOTLIGHT_DIM, LIMITS, type OxberryRecipe, type SpotlightAnnotation } from '../recipe/schema';
import { roundedRectPath } from './paths';
import type { Canvas2DLike, RenderEnv } from './types';

const DIM_COLOR = '8, 9, 12';
/** Corner radius of a spotlight, as a share of its shorter side, and its ceiling in main-screenshot pixels. */
const HOLE_RADIUS = { share: 0.16, max: 14 } as const;

export interface CardShape {
  /** In layout units. */
  rect: Rect;
  radius: number;
}

/**
 * The outline of every screenshot card in the composition: the whole window
 * for an opaque frame (bar or bezel included), the screenshot alone inside a
 * glass rim. This is the area a spotlight dims.
 */
export function cardShapes(layout: Layout): CardShape[] {
  const shapes: CardShape[] = [];
  const main = layout.chrome;
  shapes.push(
    main.kind === 'glass'
      ? { rect: layout.image, radius: main.innerRadius }
      : { rect: layout.window, radius: main.outerRadius },
  );
  if (layout.kind === 'desktop-phone' && layout.secondary && layout.secondaryWindow && layout.secondaryChrome) {
    const phone = layout.secondaryChrome;
    shapes.push(
      phone.kind === 'glass'
        ? { rect: layout.secondary, radius: phone.innerRadius }
        : { rect: layout.secondaryWindow, radius: phone.outerRadius },
    );
  }
  return shapes;
}

/** The spotlight darkness of a recipe as a 0-1 opacity. */
export function spotlightOpacity(recipe: OxberryRecipe): number {
  const dim = recipe.annotationStyle.dim ?? DEFAULT_SPOTLIGHT_DIM;
  return clamp(dim, LIMITS.spotlightDim.min, LIMITS.spotlightDim.max) / 100;
}

/**
 * Dims every screenshot card except inside the spotlight regions, so the eye
 * goes straight to them. The dim layer is built on its own surface: the cards
 * are filled, the spotlights are cut out of it (overlapping ones simply
 * merge), and the result is laid over the composition. The backdrop is left
 * alone. Does nothing when the recipe has no spotlight.
 */
export function drawSpotlights(ctx: Canvas2DLike, recipe: OxberryRecipe, layout: Layout, env: RenderEnv): void {
  const spots = recipe.annotations.filter((note): note is SpotlightAnnotation => note.kind === 'spotlight');
  if (spots.length === 0) return;

  const scale = layout.scale;
  const layer = env.createScratch(layout.output.width, layout.output.height, false);
  const dim = layer.ctx;

  dim.fillStyle = `rgba(${DIM_COLOR}, ${spotlightOpacity(recipe).toFixed(3)})`;
  for (const shape of cardShapes(layout)) {
    roundedRectPath(
      dim,
      { x: shape.rect.x * scale, y: shape.rect.y * scale, w: shape.rect.w * scale, h: shape.rect.h * scale },
      shape.radius * scale,
    );
    dim.fill();
  }

  // Output pixels per pixel of the main screenshot.
  const kx = (layout.image.w / layout.source.width) * scale;
  const ky = (layout.image.h / layout.source.height) * scale;
  dim.globalCompositeOperation = 'destination-out';
  dim.fillStyle = '#000000';
  for (const spot of spots) {
    const hole: Rect = {
      x: layout.image.x * scale + spot.x * kx,
      y: layout.image.y * scale + spot.y * ky,
      w: spot.w * kx,
      h: spot.h * ky,
    };
    const radius = Math.min(Math.min(hole.w, hole.h) * HOLE_RADIUS.share, HOLE_RADIUS.max * Math.min(kx, ky));
    roundedRectPath(dim, hole, radius);
    dim.fill();
  }
  dim.globalCompositeOperation = 'source-over';

  ctx.drawImage(layer.canvas, 0, 0);
}
