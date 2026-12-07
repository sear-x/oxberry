import {
  computeLayout,
  mimeFor,
  renderRecipe,
  WEBP_QUALITY,
  type Backdrop,
  type BlurPatch,
  type BlurRegion,
  type FrameSettings,
  type Layout,
  type OutputFormat,
  type OutputScale,
  type OxberryRecipe,
  type RenderEnv,
} from '../../core';
import type { LoadedImage } from '../state/store';

interface Rendered {
  image: LoadedImage;
  frame: FrameSettings;
  backdrop: Backdrop;
  blurs: BlurRegion[];
  scale: OutputScale;
  layout: Layout;
}

function context2d(canvas: HTMLCanvasElement, readback: boolean): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: readback });
  if (!ctx) throw new Error('This browser could not create a 2D canvas.');
  return ctx;
}

/**
 * Owns the one offscreen canvas that holds the finished composition at full
 * output resolution. The stage preview, the size readout, Copy and Export all
 * read from it, so what you see is exactly what is saved.
 */
export class Compositor {
  readonly canvas = document.createElement('canvas');
  private readonly ctx = context2d(this.canvas, false);
  private readonly blurCache = new Map<string, BlurPatch>();
  private last: Rendered | null = null;

  private readonly env: RenderEnv = {
    blurCache: this.blurCache,
    createScratch: (width, height, readback) => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width));
      canvas.height = Math.max(1, Math.round(height));
      return { canvas, ctx: context2d(canvas, readback) };
    },
  };

  /** Renders the recipe if anything that affects pixels changed. Cheap to call repeatedly. */
  render(recipe: OxberryRecipe, image: LoadedImage): Layout {
    const last = this.last;
    if (
      last &&
      last.image === image &&
      last.frame === recipe.frame &&
      last.backdrop === recipe.backdrop &&
      last.blurs === recipe.blurs &&
      last.scale === recipe.output.scale
    ) {
      return last.layout;
    }

    // Blurred patches are cached per box. Drop them for a new image, and trim
    // the pile that builds up while a box is being dragged.
    if (!last || last.image !== image || this.blurCache.size > recipe.blurs.length + 12) {
      this.blurCache.clear();
    }

    const layout = computeLayout(image, recipe.frame, recipe.output.scale);
    if (this.canvas.width !== layout.output.width) this.canvas.width = layout.output.width;
    if (this.canvas.height !== layout.output.height) this.canvas.height = layout.output.height;

    renderRecipe(this.ctx, { image: image.drawable, width: image.width, height: image.height }, recipe, this.env);

    this.last = {
      image,
      frame: recipe.frame,
      backdrop: recipe.backdrop,
      blurs: recipe.blurs,
      scale: recipe.output.scale,
      layout,
    };
    return layout;
  }

  /** Encodes the current composition. The result may be PNG if the browser cannot write WebP. */
  async encode(recipe: OxberryRecipe, image: LoadedImage, format: OutputFormat): Promise<Blob> {
    this.render(recipe, image);
    return new Promise<Blob>((resolve, reject) => {
      this.canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('The image could not be encoded.'))),
        mimeFor(format),
        format === 'webp' ? WEBP_QUALITY : undefined,
      );
    });
  }
}
