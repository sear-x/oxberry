import {
  layoutForRecipe,
  mimeFor,
  renderRecipe,
  WEBP_QUALITY,
  type BlurPatch,
  type Layout,
  type OutputFormat,
  type OxberryRecipe,
  type RenderEnv,
  type RenderSource,
} from '../../core';
import type { LoadedImage } from '../state/store';

/** Everything that decides the pixels of the last render. Compared by identity. */
interface Rendered {
  image: LoadedImage;
  secondary: LoadedImage | null;
  recipe: Pick<OxberryRecipe, 'layout' | 'frame' | 'backdrop' | 'blurs' | 'annotations' | 'annotationStyle'>;
  scale: number;
  layout: Layout;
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

/** A canvas that remembers what it holds, so an unchanged request costs nothing. */
class Surface {
  readonly canvas = document.createElement('canvas');
  private readonly ctx = context2d(this.canvas, false);
  private last: Rendered | null = null;

  render(
    recipe: OxberryRecipe,
    image: LoadedImage,
    secondary: LoadedImage | null,
    scale: number,
    env: RenderEnv,
  ): Layout {
    const last = this.last;
    if (
      last &&
      last.image === image &&
      last.secondary === secondary &&
      last.recipe.layout === recipe.layout &&
      last.recipe.frame === recipe.frame &&
      last.recipe.backdrop === recipe.backdrop &&
      last.recipe.blurs === recipe.blurs &&
      last.recipe.annotations === recipe.annotations &&
      last.recipe.annotationStyle === recipe.annotationStyle &&
      last.scale === scale
    ) {
      return last.layout;
    }

    const layout = layoutForRecipe(recipe, image, secondary, scale);
    if (this.canvas.width !== layout.output.width) this.canvas.width = layout.output.width;
    if (this.canvas.height !== layout.output.height) this.canvas.height = layout.output.height;

    renderRecipe(this.ctx, toSource(image), recipe, env, secondary ? toSource(secondary) : null, scale);

    this.last = {
      image,
      secondary,
      recipe: {
        layout: recipe.layout,
        frame: recipe.frame,
        backdrop: recipe.backdrop,
        blurs: recipe.blurs,
        annotations: recipe.annotations,
        annotationStyle: recipe.annotationStyle,
      },
      scale,
      layout,
    };
    return layout;
  }

  /** Forgets what was drawn, so the next request paints again (e.g. once a font has loaded). */
  invalidate(): void {
    this.last = null;
  }

  /** Lets go of the pixels while the surface is not in use. */
  release(): void {
    if (!this.last) return;
    this.last = null;
    this.canvas.width = 1;
    this.canvas.height = 1;
  }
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

  /** Renders the recipe at its output scale if anything that affects pixels changed. */
  render(recipe: OxberryRecipe, image: LoadedImage, secondary: LoadedImage | null): Frame {
    this.tidyBlurCache(recipe, image, secondary);
    const layout = this.exportSurface.render(recipe, image, secondary, recipe.output.scale, this.env);
    return { canvas: this.exportSurface.canvas, layout };
  }

  /**
   * The composition for the stage at `scale` rendered pixels per layout unit.
   * Cheap to call on every frame: nothing is redrawn unless something changed.
   */
  renderPreview(recipe: OxberryRecipe, image: LoadedImage, secondary: LoadedImage | null, scale: number): Frame {
    if (scale === recipe.output.scale) {
      this.previewSurface.release();
      return this.render(recipe, image, secondary);
    }
    this.tidyBlurCache(recipe, image, secondary);
    const layout = this.previewSurface.render(recipe, image, secondary, scale, this.env);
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
