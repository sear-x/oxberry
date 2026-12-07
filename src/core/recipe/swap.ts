import { arrowBend } from '../annotations/geometry';
import type { Point } from '../geometry';
import { coverFit, type CoverFit } from '../layout/fitCover';
import type { Annotation, BlurRegion, OxberryRecipe } from './schema';

/** A blur box moved to the other image: its target flips, its pixels stay as they are. */
function flipTarget(blur: BlurRegion): BlurRegion {
  if (blur.target !== 'secondary') return { ...blur, target: 'secondary' };
  const { target: _target, ...rest } = blur;
  return rest;
}

function mapPoint(point: Point, fit: CoverFit): Point {
  return { x: (point.x - fit.offsetX) / fit.scale, y: (point.y - fit.offsetY) / fit.scale };
}

function mapAnnotation(note: Annotation, fit: CoverFit): Annotation {
  switch (note.kind) {
    case 'callout':
    case 'text':
      return { ...note, ...mapPoint(note, fit) };
    case 'spotlight':
      return { ...note, ...mapPoint(note, fit), w: note.w / fit.scale, h: note.h / fit.scale };
    case 'arrow': {
      const tail = mapPoint({ x: note.x1, y: note.y1 }, fit);
      const head = mapPoint({ x: note.x2, y: note.y2 }, fit);
      const bend = arrowBend(note);
      const mid = bend ? mapPoint(bend, fit) : null;
      return { ...note, x1: tail.x, y1: tail.y, x2: head.x, y2: head.y, ...(mid ? { cx: mid.x, cy: mid.y } : {}) };
    }
  }
}

/**
 * Swaps the main and the second screenshot of a recipe: what was second
 * becomes the main one. Returns the recipe unchanged when it has no second
 * screenshot.
 *
 * Every blur box belongs to one image and stays with it, in that image's own
 * pixels, so its target simply flips and it keeps hiding what it hid.
 *
 * Pins and arrows are stored in main-screenshot pixels. In Before / After the
 * two images share one card, so they are re-expressed in the new main
 * screenshot's pixels and stay over the same spot of the card.
 *
 * Follow it with fitRecipeToSources to snap everything to whole pixels.
 */
export function swapRecipeSources(recipe: OxberryRecipe): OxberryRecipe {
  const second = recipe.secondary;
  if (!second) return recipe;
  const first = recipe.source;
  const swapped = {
    ...recipe,
    source: { ...second },
    secondary: { ...first },
    blurs: recipe.blurs.map(flipTarget),
  };
  if (recipe.layout.kind !== 'before-after') return swapped;

  // How the old second image was fitted over the old main card.
  const fit = coverFit(second, first);
  return { ...swapped, annotations: recipe.annotations.map((note) => mapAnnotation(note, fit)) };
}
