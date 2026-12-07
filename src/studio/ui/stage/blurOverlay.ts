import {
  blurSpace,
  blurTargetAt,
  blurVisibleSpan,
  clamp,
  clampRectToSource,
  layoutPointToSpace,
  moveRect,
  rectFromPoints,
  RESIZE_HANDLES,
  resizeRect,
  spaceRectToLayout,
  type BlurTarget,
  type CardSpace,
  type Layout,
  type Point,
  type Rect,
  type ResizeHandle,
  type Size,
} from '../../../core';
import { addBlur, setBlurRect } from '../../state/actions';
import { currentLayout, type Store, type StudioState } from '../../state/store';
import { layoutToStage } from '../../state/viewport';
import { h, trackDrag } from '../dom';
import { setInteracting } from './interaction';
import { cssPixelsPerSpacePixel, pointerToLayout } from './pointer';

/** Below this on-screen size a box shows corner handles only. */
const COMPACT_PX = 30;
/** Space kept around a clipped box so the handles on its uncut sides stay whole and grabbable. */
const HANDLE_ROOM_PX = 14;

/**
 * The editing overlay for Privacy Blur boxes: outlines and handles drawn as
 * DOM elements above the canvas. It is never part of the exported image; the
 * blur itself is baked into the pixels by the core renderer.
 *
 * A box belongs to one screenshot (the main one, or the second one) and lives
 * in that image's pixels, so every drag is measured in the box's own image.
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
      // A box for the second image has nowhere to be while that image is not shown.
      const space = blurSpace(layout, blur.target);
      box.hidden = space === null;
      if (!space) continue;

      const rect = spaceRectToLayout(blur, space);
      const topLeft = layoutToStage(state.view, rect);
      const width = rect.w * state.view.zoom;
      const height = rect.h * state.view.zoom;
      box.style.left = `${topLeft.x}px`;
      box.style.top = `${topLeft.y}px`;
      box.style.width = `${width}px`;
      box.style.height = `${height}px`;
      box.dataset.selected = String(state.selection?.kind === 'blur' && state.selection.id === blur.id);
      box.dataset.compact = String(width < COMPACT_PX || height < COMPACT_PX);

      // Before / After: an image only shows on its own side of the divider, so
      // the outline stops there too, exactly like the blur painted underneath.
      const span = blurVisibleSpan(layout, blur.target);
      const cutLeft = span ? clamp((span.from - rect.x) * state.view.zoom, 0, width) : 0;
      const cutRight = span ? clamp((rect.x + rect.w - span.to) * state.view.zoom, 0, width) : 0;
      if (cutLeft + cutRight >= width) {
        box.hidden = true;
        continue;
      }
      const side = (cut: number) => (cut > 0 ? `${cut}px` : `-${HANDLE_ROOM_PX}px`);
      box.style.clipPath =
        cutLeft > 0 || cutRight > 0
          ? `inset(-${HANDLE_ROOM_PX}px ${side(cutRight)} -${HANDLE_ROOM_PX}px ${side(cutLeft)})`
          : '';
    }
  }

  /**
   * Starts drawing a new box from a pointerdown on empty stage (Blur tool).
   * The card the drag starts on decides which screenshot the box hides.
   */
  beginDraw(start: PointerEvent): void {
    const layout = currentLayout(this.store.state);
    if (!layout) return;
    const startPoint = pointerToLayout(start, this.stageEl, this.store.state.view);
    const target: BlurTarget = blurTargetAt(layout, startPoint);
    const startSpace = blurSpace(layout, target);
    if (!startSpace) return;
    const origin = this.toImage(startPoint, startSpace);
    let id: string | null = null;

    // Drawing the box and sizing it in the same drag is one undo step.
    this.store.beginGesture();
    this.setDragging(true);
    trackDrag(start, this.stageEl, {
      onMove: (_dx, _dy, event) => {
        const state = this.store.state;
        const live = currentLayout(state);
        const space = live ? blurSpace(live, target) : null;
        if (!space) return;
        const corner = this.toImage(pointerToLayout(event, this.stageEl, state.view), space);
        const rect = clampRectToSource(rectFromPoints(origin, corner), space.source);
        if (id === null) id = addBlur(this.store, rect, target);
        else setBlurRect(this.store, id, rect);
      },
      onEnd: (moved) => {
        this.setDragging(false);
        this.store.endGesture();
        // A plain click on empty space just clears the selection.
        if (!moved) this.store.set({ selection: null });
      },
    });
  }

  private createBox(id: string): HTMLElement {
    const box = h('div', { class: 'blur-box', 'data-id': id });

    box.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.store.state.panMode) return; // Let the stage pan.
      event.stopPropagation();
      event.preventDefault();
      this.store.set({ selection: { kind: 'blur', id } });
      this.dragRect(event, box, id, (start, dx, dy, source) => moveRect(start, dx, dy, source));
    });

    for (const handle of RESIZE_HANDLES) {
      const grip = h('div', { class: 'blur-handle', 'data-h': handle });
      grip.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || this.store.state.panMode) return;
        event.stopPropagation();
        event.preventDefault();
        this.dragRect(event, grip, id, (start, dx, dy, source) =>
          resizeRect(start, handle as ResizeHandle, dx, dy, source),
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
    compute: (startRect: Rect, dx: number, dy: number, source: Size) => Rect,
  ): void {
    const region = this.store.state.recipe.blurs.find((blur) => blur.id === id);
    if (!region) return;
    const startRect: Rect = { x: region.x, y: region.y, w: region.w, h: region.h };

    this.store.beginGesture();
    this.setDragging(true);
    trackDrag(start, target, {
      onMove: (dx, dy) => {
        const state = this.store.state;
        const layout = currentLayout(state);
        const space = layout ? blurSpace(layout, region.target) : null;
        if (!space) return;
        const per = cssPixelsPerSpacePixel(state.view, space);
        setBlurRect(this.store, id, compute(startRect, dx / per.x, dy / per.y, space.source));
      },
      onEnd: () => {
        this.setDragging(false);
        this.store.endGesture();
      },
    });
  }

  private setDragging(on: boolean): void {
    setInteracting(this.store, this.stageEl, on);
  }

  /** A layout point in pixels of the image `space` belongs to, held inside that image. */
  private toImage(point: Point, space: CardSpace): Point {
    const inImage = layoutPointToSpace(point, space);
    return {
      x: clamp(inImage.x, 0, space.source.width),
      y: clamp(inImage.y, 0, space.source.height),
    };
  }
}
