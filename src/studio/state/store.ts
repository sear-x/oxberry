import {
  computeLayout,
  createDefaultRecipe,
  DEFAULT_BLUR_STRENGTH,
  type Layout,
  type OxberryRecipe,
} from '../../core';
import { INITIAL_VIEW, type ViewState } from './viewport';

export type Tool = 'select' | 'blur';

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

export interface StudioState {
  recipe: OxberryRecipe;
  image: LoadedImage | null;
  tool: Tool;
  selectedBlurId: string | null;
  view: ViewState;
  /** Space bar held: dragging pans regardless of the active tool. */
  panMode: boolean;
  showGrid: boolean;
  drawerOpen: boolean;
  estimate: SizeEstimate;
  /** Strength given to the next new blur box (remembers the last one you set). */
  lastBlurStrength: number;
}

export type Listener = (state: StudioState, prev: StudioState) => void;

export function createInitialState(): StudioState {
  return {
    recipe: createDefaultRecipe(),
    image: null,
    tool: 'select',
    selectedBlurId: null,
    view: INITIAL_VIEW,
    panMode: false,
    showGrid: true,
    drawerOpen: false,
    estimate: { bytes: null, stale: false },
    lastBlurStrength: DEFAULT_BLUR_STRENGTH,
  };
}

/**
 * The single source of truth for the studio. Every change goes through `set`
 * or `updateRecipe`, which is where Milestone 2 will hook undo / redo.
 */
export class Store {
  private current: StudioState = createInitialState();
  private readonly listeners = new Set<Listener>();

  get state(): StudioState {
    return this.current;
  }

  set(patch: Partial<StudioState>): void {
    const prev = this.current;
    const keys = Object.keys(patch) as (keyof StudioState)[];
    if (keys.every((key) => Object.is(prev[key], patch[key]))) return;
    this.current = { ...prev, ...patch };
    for (const listener of [...this.listeners]) listener(this.current, prev);
  }

  updateRecipe(change: (recipe: OxberryRecipe) => OxberryRecipe): void {
    this.set({ recipe: change(this.current.recipe) });
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** Layout for the current image and settings, or null before an image is loaded. */
export function currentLayout(state: StudioState): Layout | null {
  if (!state.image) return null;
  return computeLayout(state.image, state.recipe.frame, state.recipe.output.scale);
}

/** True when something that changes the exported pixels differs between two states. */
export function pixelsChanged(a: StudioState, b: StudioState): boolean {
  return (
    a.image !== b.image ||
    a.recipe.frame !== b.recipe.frame ||
    a.recipe.backdrop !== b.recipe.backdrop ||
    a.recipe.blurs !== b.recipe.blurs ||
    a.recipe.output.scale !== b.recipe.output.scale
  );
}
