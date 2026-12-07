import {
  annotationBounds,
  arrowLength,
  blurRadiusForStrength,
  blurSpace,
  clampAnnotationToBounds,
  clampPointToBounds,
  clampRectToSource,
  fitRecipeToSources,
  LIMITS,
  nextAnnotationId,
  nextBlurId,
  primarySpace,
  stripExtension,
  swapRecipeSources,
  type Annotation,
  type AnnotationStyle,
  type Backdrop,
  type BlurRegion,
  type BlurTarget,
  type FrameSettings,
  type LayoutSettings,
  type OutputSettings,
  type OxberryRecipe,
  type Point,
  type Rect,
  type SourceInfo,
} from '../../core';
import { currentLayout, type LoadedImage, type Store, type StudioState } from './store';
import { INITIAL_VIEW } from './viewport';

function sourceInfo(image: LoadedImage): SourceInfo {
  return { name: image.name, width: image.width, height: image.height };
}

/** "frame.padding" for { padding: 12 }: one undo step per setting being dragged. */
function patchKey(group: string, patch: object): string {
  return `${group}.${Object.keys(patch).sort().join('+')}`;
}

function isSecondaryBlur(blur: BlurRegion): boolean {
  return blur.target === 'secondary';
}

/* ---------- Images (not undoable: pixels are not part of a recipe) ---------- */

/**
 * Loads a new main screenshot. Layout, frame, backdrop and output settings are
 * kept (your signature look carries over). Its blur boxes and all pins and
 * arrows are cleared because they belonged to the previous image, and so is
 * the undo history. Blur boxes on the second image stay: that image did not
 * change.
 */
export function loadImage(store: Store, image: LoadedImage, options: { rename: boolean }): void {
  const prev = store.state.recipe;
  store.clearHistory();
  store.set({
    image,
    selection: null,
    view: INITIAL_VIEW,
    estimate: { bytes: null, stale: true },
    recipe: {
      ...prev,
      name: options.rename ? stripExtension(image.name).slice(0, LIMITS.nameLength) : prev.name,
      source: sourceInfo(image),
      blurs: prev.blurs.filter(isSecondaryBlur),
      annotations: [],
    },
  });
}

/**
 * Replaces the second image slot's content. Blur boxes drawn on the previous
 * second image are dropped with it; when there were any, the undo history is
 * cleared too, so Undo can never put an old box back over the wrong pixels.
 */
function setSecondary(store: Store, image: LoadedImage | null): void {
  const { recipe, selection } = store.state;
  const hadBoxes = recipe.blurs.some(isSecondaryBlur);
  if (hadBoxes) store.clearHistory();
  store.set({
    secondaryImage: image,
    selection: hadBoxes && selection?.kind === 'blur' ? null : selection,
    recipe: {
      ...recipe,
      secondary: image ? sourceInfo(image) : null,
      blurs: hadBoxes ? recipe.blurs.filter((blur) => !isSecondaryBlur(blur)) : recipe.blurs,
    },
  });
}

/** Fills the second image slot of a multi-shot layout. */
export function loadSecondary(store: Store, image: LoadedImage): void {
  setSecondary(store, image);
}

export function removeSecondary(store: Store): void {
  setSecondary(store, null);
}

/**
 * Swaps the main and the second screenshot. Blur boxes follow their pixels
 * (see swapRecipeSources). Not undoable, like every image change.
 */
export function swapImages(store: Store): boolean {
  const { image, secondaryImage, recipe } = store.state;
  if (!image || !secondaryImage) return false;
  store.clearHistory();
  store.set({
    image: secondaryImage,
    secondaryImage: image,
    selection: null,
    view: INITIAL_VIEW,
    estimate: { bytes: null, stale: true },
    recipe: fitRecipeToSources(swapRecipeSources(recipe), sourceInfo(secondaryImage), sourceInfo(image)),
  });
  return true;
}

/** True when clearing the shot would throw away blur boxes, pins or arrows. */
export function hasEdits(state: StudioState): boolean {
  return state.recipe.blurs.length > 0 || state.recipe.annotations.length > 0;
}

/**
 * Back to the empty stage: both images, every blur box, pin and arrow, and the
 * undo history are dropped. The look (layout, frame, backdrop, output) stays.
 */
export function clearShot(store: Store): void {
  const prev = store.state.recipe;
  store.clearHistory();
  store.set({
    image: null,
    secondaryImage: null,
    selection: null,
    tool: 'select',
    view: INITIAL_VIEW,
    estimate: { bytes: null, stale: false },
    recipe: { ...prev, secondary: null, blurs: [], annotations: [] },
  });
}

/* ---------- Shot settings ---------- */

export function renameShot(store: Store, name: string): void {
  store.updateRecipe((recipe) => ({ ...recipe, name: name.slice(0, LIMITS.nameLength) }), { key: 'name' });
}

export function setLayout(store: Store, patch: Partial<LayoutSettings>): void {
  store.updateRecipe((recipe) => ({ ...recipe, layout: { ...recipe.layout, ...patch } }), {
    key: patch.kind === undefined ? patchKey('layout', patch) : undefined,
  });
}

export function setFrame(store: Store, patch: Partial<FrameSettings>): void {
  store.updateRecipe((recipe) => ({ ...recipe, frame: { ...recipe.frame, ...patch } }), {
    key: patch.aspect === undefined ? patchKey('frame', patch) : undefined,
  });
}

export function setBackdrop(store: Store, backdrop: Backdrop): void {
  // Dragging inside the colour picker sends a stream of colours: one step.
  store.updateRecipe((recipe) => ({ ...recipe, backdrop }), {
    key: backdrop.kind === 'color' ? 'backdrop.color' : undefined,
  });
}

export function setOutput(store: Store, patch: Partial<OutputSettings>): void {
  store.updateRecipe((recipe) => ({ ...recipe, output: { ...recipe.output, ...patch } }));
}

/* ---------- Privacy blur ---------- */

/**
 * How many pixels of the target image make one pixel of the main screenshot on
 * the canvas. Strength is stored in the target image's own pixels, so this is
 * what keeps a blur on a shrunk-down phone shot as strong on screen as one on
 * the desktop shot.
 */
function strengthFactor(state: StudioState, target: BlurTarget): number {
  const layout = currentLayout(state);
  const space = layout ? blurSpace(layout, target) : null;
  if (!layout || !space) return 1;
  return primarySpace(layout).kx / space.kx;
}

/**
 * Adds a blur box and selects it. `rect` is in pixels of the `target` image.
 * Returns its id, or null when the limit is reached or that image is missing.
 */
export function addBlur(store: Store, rect: Rect, target: BlurTarget = 'primary'): string | null {
  const state = store.state;
  const { recipe, lastBlurStrength } = state;
  const layout = currentLayout(state);
  const space = layout ? blurSpace(layout, target) : null;
  if (!space || recipe.blurs.length >= LIMITS.maxBlurs) return null;

  const id = nextBlurId(recipe.blurs);
  const region: BlurRegion = {
    id,
    ...clampRectToSource(rect, space.source),
    strength: blurRadiusForStrength(lastBlurStrength * strengthFactor(state, target)),
    ...(target === 'secondary' ? { target } : {}),
  };
  store.updateRecipe((current) => ({ ...current, blurs: [...current.blurs, region] }), {
    patch: { selection: { kind: 'blur', id } },
  });
  return id;
}

export function setBlurRect(store: Store, id: string, rect: Rect): void {
  store.updateRecipe(
    (recipe) => ({
      ...recipe,
      blurs: recipe.blurs.map((blur) => (blur.id === id ? { ...blur, ...rect } : blur)),
    }),
    { key: `blur:${id}:rect` },
  );
}

export function setBlurStrength(store: Store, id: string, strength: number): void {
  const state = store.state;
  const value = blurRadiusForStrength(strength);
  const target = state.recipe.blurs.find((blur) => blur.id === id)?.target ?? 'primary';
  // Remembered in main-screenshot pixels, so it carries over to either image.
  const remembered = blurRadiusForStrength(value / strengthFactor(state, target));
  store.updateRecipe(
    (recipe) => ({
      ...recipe,
      blurs: recipe.blurs.map((blur) => (blur.id === id ? { ...blur, strength: value } : blur)),
    }),
    { key: `blur:${id}:strength`, patch: { lastBlurStrength: remembered } },
  );
}

export function removeBlur(store: Store, id: string): void {
  const { selection } = store.state;
  const wasSelected = selection?.kind === 'blur' && selection.id === id;
  store.updateRecipe((recipe) => ({ ...recipe, blurs: recipe.blurs.filter((blur) => blur.id !== id) }), {
    patch: wasSelected ? { selection: null } : undefined,
  });
}

/* ---------- Annotations ---------- */

/** Where pins and arrows may go: the whole composition, in main-screenshot pixels. */
function noteBounds(state: StudioState): Rect | null {
  const layout = currentLayout(state);
  return layout ? annotationBounds(layout) : null;
}

function addAnnotation(store: Store, build: (id: string, style: AnnotationStyle) => Annotation): string | null {
  const state = store.state;
  const bounds = noteBounds(state);
  if (!bounds || state.recipe.annotations.length >= LIMITS.maxAnnotations) return null;
  const id = nextAnnotationId(state.recipe.annotations);
  const note = clampAnnotationToBounds(build(id, state.lastNoteStyle), bounds);
  store.updateRecipe((current) => ({ ...current, annotations: [...current.annotations, note] }), {
    patch: { selection: { kind: 'annotation', id } },
  });
  return id;
}

/** Drops a numbered pin (main-screenshot pixels) and selects it. Returns its id, or null at the limit. */
export function addCallout(store: Store, point: Point): string | null {
  return addAnnotation(store, (id, style) => ({ id, kind: 'callout', x: point.x, y: point.y, ...style }));
}

/** Adds an arrow from tail to head (main-screenshot pixels). Arrows shorter than the minimum are ignored. */
export function addArrow(store: Store, tail: Point, head: Point): string | null {
  const bounds = noteBounds(store.state);
  if (!bounds) return null;
  const from = clampPointToBounds(tail, bounds);
  const to = clampPointToBounds(head, bounds);
  if (arrowLength({ x1: from.x, y1: from.y, x2: to.x, y2: to.y }) < LIMITS.arrowMinLength) return null;
  return addAnnotation(store, (id, style) => ({
    id,
    kind: 'arrow',
    x1: from.x,
    y1: from.y,
    x2: to.x,
    y2: to.y,
    ...style,
  }));
}

/** Replaces one annotation (a move or an endpoint drag). */
export function setAnnotation(store: Store, next: Annotation): void {
  const bounds = noteBounds(store.state);
  if (!bounds) return;
  const note = clampAnnotationToBounds(next, bounds);
  store.updateRecipe(
    (recipe) => ({
      ...recipe,
      annotations: recipe.annotations.map((current) => (current.id === note.id ? note : current)),
    }),
    { key: `note:${note.id}` },
  );
}

export function removeAnnotation(store: Store, id: string): void {
  const { selection } = store.state;
  const wasSelected = selection?.kind === 'annotation' && selection.id === id;
  store.updateRecipe(
    (recipe) => ({ ...recipe, annotations: recipe.annotations.filter((note) => note.id !== id) }),
    { patch: wasSelected ? { selection: null } : undefined },
  );
}

/**
 * Changes the colour and/or size of one pin or arrow, and remembers the choice
 * for the next new one. With no id only the choice for the next one changes,
 * which is not part of the shot and so not an undo step.
 */
export function setNoteStyle(store: Store, id: string | null, patch: Partial<AnnotationStyle>): void {
  const lastNoteStyle = { ...store.state.lastNoteStyle, ...patch };
  if (id === null) {
    store.set({ lastNoteStyle });
    return;
  }
  store.updateRecipe(
    (recipe) => ({
      ...recipe,
      annotations: recipe.annotations.map((note) => (note.id === id ? { ...note, ...patch } : note)),
    }),
    { key: `note:${id}:${patchKey('style', patch)}`, patch: { lastNoteStyle } },
  );
}

/** Deletes whatever is selected. Returns false when nothing was. */
export function removeSelected(store: Store): boolean {
  const { selection } = store.state;
  if (!selection) return false;
  if (selection.kind === 'blur') removeBlur(store, selection.id);
  else removeAnnotation(store, selection.id);
  return true;
}

/* ---------- Whole recipe ---------- */

/**
 * Applies an imported recipe as one undoable step. A recipe carries settings,
 * not pixels, so the loaded images stay; their real sizes replace the recipe's
 * source info and everything is pulled inside the composition.
 */
export function applyRecipe(store: Store, incoming: OxberryRecipe): void {
  const { image, secondaryImage } = store.state;
  const recipe = image
    ? fitRecipeToSources(incoming, sourceInfo(image), secondaryImage ? sourceInfo(secondaryImage) : null)
    : incoming;
  store.updateRecipe(() => recipe, { patch: { selection: null } });
}
