import {
  layoutForRecipe,
  mimeFor,
  paintRedactionsOver,
  renderBase,
  renderMarks,
  WEBP_QUALITY,
  type BlurPatch,
  type Layout,
  type OutputFormat,
  type OxberryRecipe,
  type RenderEnv,
  type RenderSource,
} from '../../core';
import type { LoadedImage } from '../state/store';

/** What the base layer (backdrop, cards, redactions) was last drawn from. Compared by identity. */
interface BaseState {
  image: LoadedImage;
  secondary: LoadedImage | null;
  recipe: Pick<OxberryRecipe, 'layout' | 'frame' | 'backdrop' | 'blurs'>;
  scale: number;
  /** True when the base was drawn without redactions, as a clean plate for a drag preview. */
  plate: boolean;
  layout: Layout;
}

/** What was last drawn over the base. Compared by identity. */
interface MarksState {
  blurs: OxberryRecipe['blurs'];
  annotations: OxberryRecipe['annotations'];
  annotationStyle: OxberryRecipe['annotationStyle'];
}

/** One finished composition: the canvas it is on and the layout it was drawn with. */
export interface Frame {
  canvas: HTMLCanvasElement;
  layout: Layout;
}

function context2d(canvas: HTMLCanvasElement, readback: boolean): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: readback });
  if (!ctx) throw new Error('This browser could not create a 2D canvas.');
  return ctx;
}

function toSource(image: LoadedImage): RenderSource {
  return { image: image.drawable, width: image.width, height: image.height };
}

/**
 * A canvas that remembers what it holds, so an unchanged request costs nothing
 * and a small change repaints only what it touches.
 *
 * The picture is kept in two layers. The base (backdrop, grain, cards, shadows
 * and redactions) is the expensive part and lives on its own canvas; the marks
 * (spotlight dim and annotations) are cheap and are drawn over a copy of it.
 * Moving an arrow therefore never repaints the base, and the result is exactly
 * what a single full render gives.
 */
class Surface {
  private readonly baseCanvas = document.createElement('canvas');
  private readonly baseCtx = context2d(this.baseCanvas, false);
  private readonly topCanvas = document.createElement('canvas');
  private readonly topCtx = context2d(this.topCanvas, false);
  private base: BaseState | null = null;
  private marks: MarksState | null = null;
  /** True while the finished picture is on the top canvas, false while it is the base itself. */
  private composed = false;

  /** The canvas holding the finished picture of the last render. */
  get canvas(): HTMLCanvasElement {
    return this.composed ? this.topCanvas : this.baseCanvas;
  }

  /**
   * `draft` asks for speed over exactness while something is being dragged:
   * redaction boxes are then drawn over a clean plate instead of being baked
   * into a fresh base on every move. The next render without `draft` is exact.
   */
  render(
    recipe: OxberryRecipe,
    image: LoadedImage,
    secondary: LoadedImage | null,
    scale: number,
    env: RenderEnv,
    draft: boolean,
  ): Layout {
    const source = toSource(image);
    const second = secondary ? toSource(secondary) : null;
    let base = this.base;
    const sameShot =
      base !== null &&
      base.image === image &&
      base.secondary === secondary &&
      base.recipe.layout === recipe.layout &&
      base.recipe.frame === recipe.frame &&
      base.recipe.backdrop === recipe.backdrop &&
      base.scale === scale;
    // A plate is only worth making once a box really moves during the drag.
    const plate = draft && sameShot && base !== null && (base.plate || base.recipe.blurs !== recipe.blurs);

    let repainted = false;
    if (!base || !sameShot || base.plate !== plate || (!plate && base.recipe.blurs !== recipe.blurs)) {
      const layout = layoutForRecipe(recipe, image, secondary, scale);
      fitCanvas(this.baseCanvas, layout);
      renderBase(this.baseCtx, source, recipe, env, second, scale, !plate);
      base = {
        image,
        secondary,
        recipe: { layout: recipe.layout, frame: recipe.frame, backdrop: recipe.backdrop, blurs: recipe.blurs },
        scale,
        plate,
        layout,
      };
      this.base = base;
      repainted = true;
    }

    const marks = this.marks;
    const stale =
      repainted ||
      !marks ||
      marks.annotations !== recipe.annotations ||
      marks.annotationStyle !== recipe.annotationStyle ||
      (plate && marks.blurs !== recipe.blurs);
    if (stale) {
      const overlaid = recipe.annotations.length > 0 || (plate && recipe.blurs.length > 0);
      if (overlaid) {
        const { layout } = base;
        fitCanvas(this.topCanvas, layout);
        const ctx = this.topCtx;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, layout.output.width, layout.output.height);
        ctx.drawImage(this.baseCanvas, 0, 0);
        if (plate) paintRedactionsOver(ctx, source, second, recipe, layout, env);
        renderMarks(ctx, recipe, layout, env);
      } else if (this.composed) {
        // Nothing to draw over the base: show it directly and let the copy go.
        this.topCanvas.width = 1;
        this.topCanvas.height = 1;
      }
      this.composed = overlaid;
      this.marks = { blurs: recipe.blurs, annotations: recipe.annotations, annotationStyle: recipe.annotationStyle };
    }
    return base.layout;
  }

  /** Forgets what was drawn, so the next request paints again (e.g. once a font has loaded). */
  invalidate(): void {
    this.base = null;
    this.marks = null;
  }

  /** Lets go of the pixels while the surface is not in use. */
  release(): void {
    if (!this.base) return;
    this.invalidate();
    this.composed = false;
    for (const canvas of [this.baseCanvas, this.topCanvas]) {
      canvas.width = 1;
      canvas.height = 1;
    }
  }
}

function fitCanvas(canvas: HTMLCanvasElement, layout: Layout): void {
  if (canvas.width !== layout.output.width) canvas.width = layout.output.width;
  if (canvas.height !== layout.output.height) canvas.height = layout.output.height;
}

/**
 * Owns the finished composition.
 *
 * The export surface holds it at the recipe's output scale: the size readout,
 * Copy and Export all encode that one canvas, so the saved file is exactly
 * what was measured. The stage shows the same surface too, except when it is
 * zoomed in past the export scale; then the same recipe is rendered again at
 * a higher density on the preview surface, so the picture stays sharp instead
 * of being stretched. Both come from the same core renderer and differ only in
 * pixel density.
 */
export class Compositor {
  private readonly exportSurface = new Surface();
  private readonly previewSurface = new Surface();
  private readonly blurCache = new Map<string, BlurPatch>();
  private cachedImage: LoadedImage | null = null;
  private cachedSecondary: LoadedImage | null = null;

  private readonly env: RenderEnv = {
    blurCache: this.blurCache,
    createScratch: (width, height, readback) => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width));
      canvas.height = Math.max(1, Math.round(height));
      return { canvas, ctx: context2d(canvas, readback) };
    },
  };

  /**
   * Renders the recipe at its output scale if anything that affects pixels
   * changed. `draft` trades exactness for speed while something is dragged
   * (see Surface.render); Copy and Export never pass it.
   */
  render(recipe: OxberryRecipe, image: LoadedImage, secondary: LoadedImage | null, draft = false): Frame {
    this.tidyBlurCache(recipe, image, secondary);
    const layout = this.exportSurface.render(recipe, image, secondary, recipe.output.scale, this.env, draft);
    return { canvas: this.exportSurface.canvas, layout };
  }

  /**
   * The composition for the stage at `scale` rendered pixels per layout unit.
   * Cheap to call on every frame: nothing is redrawn unless something changed.
   */
  renderPreview(
    recipe: OxberryRecipe,
    image: LoadedImage,
    secondary: LoadedImage | null,
    scale: number,
    draft = false,
  ): Frame {
    if (scale === recipe.output.scale) {
      this.previewSurface.release();
      return this.render(recipe, image, secondary, draft);
    }
    this.tidyBlurCache(recipe, image, secondary);
    const layout = this.previewSurface.render(recipe, image, secondary, scale, this.env, draft);
    return { canvas: this.previewSurface.canvas, layout };
  }

  /** Makes the next render repaint even if the recipe did not change. */
  invalidate(): void {
    this.exportSurface.invalidate();
    this.previewSurface.invalidate();
  }

  /** Encodes the current composition. The result may be PNG if the browser cannot write WebP. */
  async encode(
    recipe: OxberryRecipe,
    image: LoadedImage,
    secondary: LoadedImage | null,
    format: OutputFormat,
  ): Promise<Blob> {
    const { canvas } = this.render(recipe, image, secondary);
    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('The image could not be encoded.'))),
        mimeFor(format),
        format === 'webp' ? WEBP_QUALITY : undefined,
      );
    });
  }

  /**
   * Blurred patches are cached per box, at source resolution, so both surfaces
   * share them. Drop them when either image changes, and trim the pile that
   * builds up while a box is being dragged. (A box can have two patches:
   * Before / After blurs both images.)
   */
  private tidyBlurCache(recipe: OxberryRecipe, image: LoadedImage, secondary: LoadedImage | null): void {
    const imagesChanged = this.cachedImage !== image || this.cachedSecondary !== secondary;
    if (imagesChanged || this.blurCache.size > recipe.blurs.length * 2 + 12) {
      this.blurCache.clear();
    }
    this.cachedImage = image;
    this.cachedSecondary = secondary;
  }
}
