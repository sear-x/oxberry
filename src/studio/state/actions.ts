import {
  blurRadiusForStrength,
  clampRectToSource,
  LIMITS,
  nextBlurId,
  stripExtension,
  type Backdrop,
  type BlurRegion,
  type FrameSettings,
  type OutputSettings,
  type OxberryRecipe,
  type Rect,
} from '../../core';
import type { LoadedImage, Store } from './store';
import { INITIAL_VIEW } from './viewport';

/**
 * Loads a new screenshot. Frame, backdrop and output settings are kept (your
 * signature look carries over); blur boxes are cleared because they belonged
 * to the previous image.
 */
export function loadImage(store: Store, image: LoadedImage, options: { rename: boolean }): void {
  const prev = store.state.recipe;
  store.set({
    image,
    selectedBlurId: null,
    view: INITIAL_VIEW,
    estimate: { bytes: null, stale: true },
    recipe: {
      ...prev,
      name: options.rename ? stripExtension(image.name).slice(0, LIMITS.nameLength) : prev.name,
      source: { name: image.name, width: image.width, height: image.height },
      blurs: [],
    },
  });
}

export function renameShot(store: Store, name: string): void {
  store.updateRecipe((recipe) => ({ ...recipe, name: name.slice(0, LIMITS.nameLength) }));
}

export function setFrame(store: Store, patch: Partial<FrameSettings>): void {
  store.updateRecipe((recipe) => ({ ...recipe, frame: { ...recipe.frame, ...patch } }));
}

export function setBackdrop(store: Store, backdrop: Backdrop): void {
  store.updateRecipe((recipe) => ({ ...recipe, backdrop }));
}

export function setOutput(store: Store, patch: Partial<OutputSettings>): void {
  store.updateRecipe((recipe) => ({ ...recipe, output: { ...recipe.output, ...patch } }));
}

/** Adds a blur box (source pixels) and selects it. Returns its id, or null when the limit is reached. */
export function addBlur(store: Store, rect: Rect): string | null {
  const { recipe, image, lastBlurStrength } = store.state;
  if (!image || recipe.blurs.length >= LIMITS.maxBlurs) return null;
  const id = nextBlurId(recipe.blurs);
  const region: BlurRegion = { id, ...clampRectToSource(rect, image), strength: lastBlurStrength };
  store.set({
    recipe: { ...recipe, blurs: [...recipe.blurs, region] },
    selectedBlurId: id,
  });
  return id;
}

export function setBlurRect(store: Store, id: string, rect: Rect): void {
  store.updateRecipe((recipe) => ({
    ...recipe,
    blurs: recipe.blurs.map((blur) => (blur.id === id ? { ...blur, ...rect } : blur)),
  }));
}

export function setBlurStrength(store: Store, id: string, strength: number): void {
  const value = blurRadiusForStrength(strength);
  const { recipe } = store.state;
  store.set({
    lastBlurStrength: value,
    recipe: {
      ...recipe,
      blurs: recipe.blurs.map((blur) => (blur.id === id ? { ...blur, strength: value } : blur)),
    },
  });
}

export function removeBlur(store: Store, id: string): void {
  const { recipe, selectedBlurId } = store.state;
  store.set({
    recipe: { ...recipe, blurs: recipe.blurs.filter((blur) => blur.id !== id) },
    selectedBlurId: selectedBlurId === id ? null : selectedBlurId,
  });
}

/**
 * Applies an imported recipe. A recipe carries settings, not pixels, so the
 * currently loaded image stays; its real size replaces the recipe's source
 * info and blur boxes are pulled inside it.
 */
export function applyRecipe(store: Store, incoming: OxberryRecipe): void {
  const { image } = store.state;
  const recipe: OxberryRecipe = image
    ? {
        ...incoming,
        source: { name: image.name, width: image.width, height: image.height },
        blurs: incoming.blurs.map((blur) => ({ ...blur, ...clampRectToSource(blur, image) })),
      }
    : incoming;
  store.set({ recipe, selectedBlurId: null });
}
