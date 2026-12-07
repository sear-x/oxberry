import {
  clamp,
  clampRectToSource,
  layoutPointToSource,
  moveRect,
  rectFromPoints,
  RESIZE_HANDLES,
  resizeRect,
  sourceRectToLayout,
  type Layout,
  type Point,
  type Rect,
  type ResizeHandle,
} from '../../../core';
import { addBlur, setBlurRect } from '../../state/actions';
import { currentLayout, type Store, type StudioState } from '../../state/store';
import { layoutToStage, stageToLayout } from '../../state/viewport';
import { h, trackDrag } from '../dom';

/** Below this on-screen size a box shows corner handles only. */
const COMPACT_PX = 30;

/**
 * The editing overlay for Privacy Blur boxes: outlines and handles drawn as
 * DOM elements above the canvas. It is never part of the exported image; the
 * blur itself is baked into the pixels by the core renderer.
 */
export class BlurOverlay {
  readonly el = h('div', { class: 'blur-layer' });
  private readonly boxes = new Map<string, HTMLElement>();

  constructor(
    private readonly store: Store,
    private readonly stageEl: HTMLElement,
  ) {}

  /** Positions every box for the current view. Called on each stage draw. */
  sync(state: StudioState, layout: Layout | null): void {
    const blurs = layout ? state.recipe.blurs : [];
    const alive = new Set(blurs.map((blur) => blur.id));
    for (const [id, box] of this.boxes) {
      if (!alive.has(id)) {
        box.remove();
        this.boxes.delete(id);
      }
    }
    if (!layout) return;

    for (const blur of blurs) {
      let box = this.boxes.get(blur.id);
      if (!box) {
        box = this.createBox(blur.id);
        this.boxes.set(blur.id, box);
        this.el.append(box);
      }
      const rect = sourceRectToLayout(blur, layout);
      const topLeft = layoutToStage(state.view, rect);
      const width = rect.w * state.view.zoom;
      const height = rect.h * state.view.zoom;
      box.style.left = `${topLeft.x}px`;
      box.style.top = `${topLeft.y}px`;
      box.style.width = `${width}px`;
      box.style.height = `${height}px`;
      box.dataset.selected = String(blur.id === state.selectedBlurId);
      box.dataset.compact = String(width < COMPACT_PX || height < COMPACT_PX);
    }
  }

  /** Starts drawing a new box from a pointerdown on empty stage (Blur tool). */
  beginDraw(start: PointerEvent): void {
    const layout = currentLayout(this.store.state);
    if (!layout) return;
    const origin = this.clampToSource(this.pointerToSource(start, layout), layout);
    let id: string | null = null;

    this.setDragging(true);
    trackDrag(start, this.stageEl, {
      onMove: (_dx, _dy, event) => {
        const live = currentLayout(this.store.state);
        if (!live) return;
        const corner = this.clampToSource(this.pointerToSource(event, live), live);
        const rect = clampRectToSource(rectFromPoints(origin, corner), live.source);
        if (id === null) id = addBlur(this.store, rect);
        else setBlurRect(this.store, id, rect);
      },
      onEnd: (moved) => {
        this.setDragging(false);
        // A plain click on empty space just clears the selection.
        if (!moved) this.store.set({ selectedBlurId: null });
      },
    });
  }

  private createBox(id: string): HTMLElement {
    const box = h('div', { class: 'blur-box', 'data-id': id });

    box.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.store.state.panMode) return; // Let the stage pan.
      event.stopPropagation();
      event.preventDefault();
      this.store.set({ selectedBlurId: id });
      this.dragRect(event, box, id, (start, dx, dy, layout) => moveRect(start, dx, dy, layout.source));
    });

    for (const handle of RESIZE_HANDLES) {
      const grip = h('div', { class: 'blur-handle', 'data-h': handle });
      grip.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || this.store.state.panMode) return;
        event.stopPropagation();
        event.preventDefault();
        this.dragRect(event, grip, id, (start, dx, dy, layout) =>
          resizeRect(start, handle as ResizeHandle, dx, dy, layout.source),
        );
      });
      box.append(grip);
    }
    return box;
  }

  /**
   * Shared move / resize drag. The new rectangle is always computed from the
   * rectangle at drag start plus the total movement, so rounding never drifts.
   */
  private dragRect(
    start: PointerEvent,
    target: HTMLElement,
    id: string,
    compute: (startRect: Rect, dx: number, dy: number, layout: Layout) => Rect,
  ): void {
    const region = this.store.state.recipe.blurs.find((blur) => blur.id === id);
    if (!region) return;
    const startRect: Rect = { x: region.x, y: region.y, w: region.w, h: region.h };

    this.setDragging(true);
    trackDrag(start, target, {
      onMove: (dx, dy) => {
        const state = this.store.state;
        const layout = currentLayout(state);
        if (!layout) return;
        const perSourceX = (layout.image.w / layout.source.width) * state.view.zoom;
        const perSourceY = (layout.image.h / layout.source.height) * state.view.zoom;
        setBlurRect(this.store, id, compute(startRect, dx / perSourceX, dy / perSourceY, layout));
      },
      onEnd: () => this.setDragging(false),
    });
  }

  private setDragging(on: boolean): void {
    this.stageEl.dataset.dragging = String(on);
  }

  private pointerToSource(event: PointerEvent, layout: Layout): Point {
    const bounds = this.stageEl.getBoundingClientRect();
    const inLayout = stageToLayout(this.store.state.view, {
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
    });
    return layoutPointToSource(inLayout, layout);
  }

  private clampToSource(point: Point, layout: Layout): Point {
    return {
      x: clamp(point.x, 0, layout.source.width),
      y: clamp(point.y, 0, layout.source.height),
    };
  }
}
