import { clampAnnotationToBounds } from '../annotations/geometry';
import { clampRectToSource } from '../blur/geometry';
import { annotationBounds } from '../layout/cardSpace';
import { computeLayout } from '../layout/layout';
import type { BlurRegion, OxberryRecipe, SourceInfo } from './schema';

function info(source: SourceInfo): SourceInfo {
  return { name: source.name, width: source.width, height: source.height };
}

/**
 * Makes a recipe match the images it is about to be rendered with.
 *
 * A recipe carries settings, not pixels, so it can be applied to any
 * screenshot. The real image sizes replace the recipe's own source info, each
 * blur box is pulled inside the image it hides, and pins and arrows are pulled
 * inside the composition. The studio and the headless CLI both call this, so
 * they always agree.
 *
 * A blur box for the second image is left as it is while no second image is
 * given: it is not drawn, and it is still there when the image comes back.
 */
export function fitRecipeToSources(
  recipe: OxberryRecipe,
  primary: SourceInfo,
  secondary: SourceInfo | null,
): OxberryRecipe {
  const fitBlur = (blur: BlurRegion): BlurRegion => {
    if (blur.target !== 'secondary') return { ...blur, ...clampRectToSource(blur, primary) };
    return secondary ? { ...blur, ...clampRectToSource(blur, secondary) } : blur;
  };
  // Positions do not depend on the output scale, so any scale gives the same bounds.
  const layout = computeLayout(primary, recipe.frame, 1, { layout: recipe.layout, secondary });
  const bounds = annotationBounds(layout);

  return {
    ...recipe,
    source: info(primary),
    secondary: secondary ? info(secondary) : null,
    blurs: recipe.blurs.map(fitBlur),
    annotations: recipe.annotations.map((note) => clampAnnotationToBounds(note, bounds)),
  };
}
