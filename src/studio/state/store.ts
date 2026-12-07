import {
  createDefaultRecipe,
  DEFAULT_ANNOTATION_STYLE,
  DEFAULT_BLUR_STRENGTH,
  fitRecipeToSources,
  History,
  layoutForRecipe,
  type AnnotationStyle,
  type BlurMode,
  type Layout,
  type OxberryRecipe,
  type SourceInfo,
  type TextPill,
} from '../../core';
import { INITIAL_VIEW, type ViewState } from './viewport';

/** Electric Blue from the annotation palette. */
const NEW_NOTE_COLOR = '#3b82f6';

export type Tool = 'select' | 'blur' | 'callout' | 'arrow' | 'text' | 'spotlight';

/** The one item being edited on the stage and in the inspector. */
export interface Selection {
  kind: 'blur' | 'annotation';
  id: string;
}

export interface LoadedImage {
  drawable: CanvasImageSource;
  width: number;
  height: number;
  name: string;
}

export interface SizeEstimate {
  bytes: number | null;
  /** True while the number on screen no longer matches the current settings. */
  stale: boolean;
}

export interface HistoryFlags {
  canUndo: boolean;
  canRedo: boolean;
}

export interface StudioState {
  recipe: OxberryRecipe;
  image: LoadedImage | null;
  /** The second screenshot of a multi-shot layout. */
  secondaryImage: LoadedImage | null;
  tool: Tool;
  selection: Selection | null;
  view: ViewState;
  /** Space bar held: dragging pans regardless of the active tool. */
  panMode: boolean;
  showGrid: boolean;
  /** True while a drag is editing the shot. The stage may then show a faster, slightly rougher preview. */
  interacting: boolean;
  drawerOpen: boolean;
  estimate: SizeEstimate;
  /** Strength given to the next new blur box (remembers the last one you set). */
  lastBlurStrength: number;
  /** How the next new redaction box hides things (remembers the last mode you picked). */
  lastBlurMode: BlurMode;
  /** Colour and size given to the next new pin, arrow or label (remembers the last ones you used). */
  lastNoteStyle: AnnotationStyle;
  /** Backing given to the next new text label, or null for bare text. */
  lastTextPill: TextPill | null;
  /** Whether Undo / Redo have anything to do. Kept in step by the store. */
  history: HistoryFlags;
}

export type Listener = (state: StudioState, prev: StudioState) => void;

export interface RecipeChangeOptions {
  /**
   * Names what is being edited (e.g. "frame.padding"). Quick consecutive
   * changes with the same key become one undo step. Omit it for a change that
   * should always be its own step.
   */
  key?: string;
  /** Other state to change in the same update, e.g. the selection. */
  patch?: Partial<StudioState>;
}

export function createInitialState(): StudioState {
  return {
    recipe: createDefaultRecipe(),
    image: null,
    secondaryImage: null,
    tool: 'select',
    selection: null,
    view: INITIAL_VIEW,
    panMode: false,
    showGrid: true,
    interacting: false,
    drawerOpen: false,
    estimate: { bytes: null, stale: false },
    lastBlurStrength: DEFAULT_BLUR_STRENGTH,
    lastBlurMode: 'blur',
    // New annotations start in the palette's blue; older recipes keep their own default.
    lastNoteStyle: { color: NEW_NOTE_COLOR, size: DEFAULT_ANNOTATION_STYLE.size },
    lastTextPill: null,
    history: { canUndo: false, canRedo: false },
  };
}

function sourceInfo(image: LoadedImage): SourceInfo {
  return { name: image.name, width: image.width, height: image.height };
}

/** True when the selected item still exists in the recipe. */
function selectionExists(selection: Selection | null, recipe: OxberryRecipe): boolean {
  if (!selection) return false;
  const list = selection.kind === 'blur' ? recipe.blurs : recipe.annotations;
  return list.some((item) => item.id === selection.id);
}

/**
 * The single source of truth for the studio.
 *
 * `updateRecipe` is the undoable path: every edit to the shot goes through it
 * and lands in the history. `set` is for everything that is not part of the
 * shot (tool, view, selection) and for image loads, which cannot be undone
 * because pixels are not stored in a recipe.
 */
export class Store {
  private current: StudioState = createInitialState();
  private readonly listeners = new Set<Listener>();
  private readonly history = new History<OxberryRecipe>();

  get state(): StudioState {
    return this.current;
  }

  set(patch: Partial<StudioState>): void {
    const prev = this.current;
    const next = { ...prev, ...patch };
    const { canUndo, canRedo } = this.history;
    if (canUndo !== prev.history.canUndo || canRedo !== prev.history.canRedo) {
      next.history = { canUndo, canRedo };
    } else {
      next.history = prev.history;
    }
    const keys = Object.keys(next) as (keyof StudioState)[];
    if (keys.every((key) => Object.is(prev[key], next[key]))) return;
    this.current = next;
    for (const listener of [...this.listeners]) listener(this.current, prev);
  }

  /** Applies an undoable change to the recipe. */
  updateRecipe(change: (recipe: OxberryRecipe) => OxberryRecipe, options: RecipeChangeOptions = {}): void {
    const before = this.current.recipe;
    const recipe = change(before);
    if (recipe !== before) this.history.commit(before, { key: options.key });
    this.set({ ...options.patch, recipe });
  }

  /** Starts a drag: every recipe change until `endGesture` is one undo step. */
  beginGesture(): void {
    this.history.begin();
  }

  endGesture(): void {
    this.history.end();
    this.set({});
  }

  /** Ends a run of merged changes, e.g. when a slider is released. */
  sealHistory(): void {
    this.history.seal();
  }

  /** Forgets all undo steps. Used when a new main image replaces the shot. */
  clearHistory(): void {
    this.history.clear();
    this.set({});
  }

  undo(): boolean {
    return this.restore(this.history.undo(this.current.recipe));
  }

  redo(): boolean {
    return this.restore(this.history.redo(this.current.recipe));
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Puts back a recipe from the history. Images are not part of the history,
   * so the restored recipe is matched to whatever images are loaded now.
   */
  private restore(snapshot: OxberryRecipe | null): boolean {
    if (!snapshot) return false;
    const { image, secondaryImage, selection } = this.current;
    // Pins and arrows go back exactly where the snapshot had them. One that a
    // later layout change left outside the canvas is not pulled back in here,
    // or Undo would move things the undone step never touched.
    const recipe = image
      ? {
          ...fitRecipeToSources(snapshot, sourceInfo(image), secondaryImage ? sourceInfo(secondaryImage) : null),
          annotations: snapshot.annotations,
        }
      : snapshot;
    this.set({ recipe, selection: selectionExists(selection, recipe) ? selection : null });
    return true;
  }
}

/** Layout for the current images and settings, or null before an image is loaded. */
export function currentLayout(state: StudioState): Layout | null {
  if (!state.image) return null;
  return layoutForRecipe(state.recipe, state.image, state.secondaryImage);
}

/** True when something that changes the exported pixels differs between two states. */
export function pixelsChanged(a: StudioState, b: StudioState): boolean {
  return (
    a.image !== b.image ||
    a.secondaryImage !== b.secondaryImage ||
    a.recipe.layout !== b.recipe.layout ||
    a.recipe.frame !== b.recipe.frame ||
    a.recipe.backdrop !== b.recipe.backdrop ||
    a.recipe.blurs !== b.recipe.blurs ||
    a.recipe.annotations !== b.recipe.annotations ||
    a.recipe.annotationStyle !== b.recipe.annotationStyle ||
    a.recipe.output.scale !== b.recipe.output.scale
  );
}
