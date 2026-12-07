import { blurRadiusForStrength, clampRectToSource } from '../blur/geometry';
import type { Point } from '../geometry';
import { boxRectToContent, coverFit, type CoverFit } from '../layout/fitCover';
import type { Annotation, BlurRegion, OxberryRecipe } from './schema';

function withoutTarget(blur: BlurRegion): BlurRegion {
  const { target: _target, ...rest } = blur;
  return rest;
}

function mapPoint(point: Point, fit: CoverFit): Point {
  return { x: (point.x - fit.offsetX) / fit.scale, y: (point.y - fit.offsetY) / fit.scale };
}

function mapAnnotation(note: Annotation, fit: CoverFit): Annotation {
  if (note.kind === 'callout') return { ...note, ...mapPoint(note, fit) };
  const tail = mapPoint({ x: note.x1, y: note.y1 }, fit);
  const head = mapPoint({ x: note.x2, y: note.y2 }, fit);
  return { ...note, x1: tail.x, y1: tail.y, x2: head.x, y2: head.y };
}

/**
 * Swaps the main and the second screenshot of a recipe: what was second
 * becomes the main one. Returns the recipe unchanged when it has no second
 * screenshot.
 *
 * Blur boxes keep hiding what they hid:
 * - Desktop + Phone (and single): each box stays with its own image, so its
 *   target simply flips.
 * - Before / After: a main-screenshot box covers the same spot on both halves.
 *   It is re-expressed in the new main screenshot's pixels so it keeps
 *   covering that spot on both halves; nothing is silently un-blurred. Pins
 *   and arrows are moved the same way so they stay over the same spot.
 *
 * Follow it with fitRecipeToSources to snap everything to whole pixels.
 */
export function swapRecipeSources(recipe: OxberryRecipe): OxberryRecipe {
  const second = recipe.secondary;
  if (!second) return recipe;
  const first = recipe.source;
  const swapped = { ...recipe, source: { ...second }, secondary: { ...first } };

  if (recipe.layout.kind !== 'before-after') {
    return {
      ...swapped,
      blurs: recipe.blurs.map((blur) =>
        blur.target === 'secondary' ? withoutTarget(blur) : { ...blur, target: 'secondary' as const },
      ),
    };
  }

  // How the old second image was fitted over the old main card.
  const fit = coverFit(second, first);
  return {
    ...swapped,
    blurs: recipe.blurs.map((blur) => {
      if (blur.target === 'secondary') return withoutTarget(blur);
      const rect = clampRectToSource(boxRectToContent(blur, fit), second);
      return { ...blur, ...rect, strength: blurRadiusForStrength(blur.strength / fit.scale) };
    }),
    annotations: recipe.annotations.map((note) => mapAnnotation(note, fit)),
  };
}
