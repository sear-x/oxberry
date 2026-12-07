import { layoutForRecipe, type Layout, type Size } from '../../../core';
import type { Compositor } from '../../render/compositor';
import { pickPreviewScale } from '../../render/previewScale';
import type { LoadedImage, Store, StudioState } from '../../state/store';
import {
  fitView,
  panBy,
  recenterForResize,
  sameView,
  ZOOM_STEP,
  zoomAt,
  zoomTo,
  type ViewState,
} from '../../state/viewport';
import { h, trackDrag } from '../dom';
import { AnnotationOverlay } from './annotationOverlay';
import { BlurOverlay } from './blurOverlay';
import { createEmptyState, type EmptyStateHandlers } from './emptyState';
import { createReadoutPill } from './readoutPill';
import { SecondarySlot, slotReserve } from './secondarySlot';
import { SplitHandle } from './splitHandle';
import { createToolDock } from './toolDock';

export interface StageHandlers extends EmptyStateHandlers {
  /** Opens the file picker for the second image of a multi-shot layout. */
  onChooseSecondary(): void;
}

const CHECKER_SIZE = 8;
const CHECKER_LIGHT = '#2a2d34';
const CHECKER_DARK = '#1f2227';

/**
 * The centre stage: a HiDPI canvas that shows the finished composition with
 * pan and zoom, plus the editing overlays (blur boxes, pins and arrows, the
 * Before / After divider, the empty second-image slot), the empty state, the
 * tool dock and the readout pill.
 */
export class Stage {
  readonly el: HTMLElement;
  private readonly canvas = h('canvas', { class: 'stage__canvas' });
  private readonly ctx: CanvasRenderingContext2D;
  private readonly overlay: BlurOverlay;
  private readonly notes: AnnotationOverlay;
  private readonly split: SplitHandle;
  private readonly slot: SecondarySlot;
  private readonly empty: HTMLElement;

  private size: Size = { width: 0, height: 0 };
  private frameRequest = 0;
  /** Image and composition size the current view was computed for. */
  private viewedImage: LoadedImage | null = null;
  private viewedCanvas: Size | null = null;

  constructor(
    private readonly store: Store,
    private readonly compositor: Compositor,
    handlers: StageHandlers,
  ) {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('This browser could not create a 2D canvas.');
    this.ctx = ctx;

    this.el = h('main', { class: 'stage', 'aria-label': 'Stage' });
    this.overlay = new BlurOverlay(store, this.el);
    this.notes = new AnnotationOverlay(store, this.el);
    this.split = new SplitHandle(store, this.el);
    this.slot = new SecondarySlot(handlers.onChooseSecondary);
    this.empty = createEmptyState(handlers);
    const pill = createReadoutPill(store, {
      onZoomIn: () => this.zoomBy(ZOOM_STEP),
      onZoomOut: () => this.zoomBy(1 / ZOOM_STEP),
      onZoomReset: () => this.setView(zoomTo(this.store.state.view, 1, this.size)),
      onFit: () => this.fit(),
    });
    const dock = createToolDock(store);
    const dropHint = h('div', { class: 'stage__drop', text: 'Drop to load' });
    this.el.append(
      this.canvas,
      this.overlay.el,
      this.split.el,
      this.notes.el,
      this.slot.el,
      this.empty,
      dock,
      pill,
      dropHint,
    );

    // The dock and the pill are control surfaces: using them must not pan or draw.
    for (const surface of [dock, pill]) {
      surface.addEventListener('pointerdown', (event) => event.stopPropagation());
      surface.addEventListener('wheel', (event) => event.stopPropagation());
    }

    this.el.addEventListener('pointerdown', (event) => this.onPointerDown(event));
    this.el.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
    this.el.addEventListener('auxclick', (event) => event.preventDefault());

    new ResizeObserver(() => this.onResize()).observe(this.el);
    store.subscribe(() => this.requestDraw());
    this.applyAttributes(store.state);
  }

  /** Re-centres the composition at the largest zoom that shows all of it. */
  fit(): void {
    const { image, secondaryImage, recipe } = this.store.state;
    if (!image) return;
    const layout = layoutForRecipe(recipe, image, secondaryImage);
    this.setView(fitView(this.size, layout.canvas, slotReserve(this.store.state)));
  }

  /** Paints the stage again, e.g. after a font the canvas uses has loaded. */
  redraw(): void {
    this.requestDraw();
  }

  private zoomBy(factor: number): void {
    this.setView(zoomAt(this.store.state.view, factor, { x: this.size.width / 2, y: this.size.height / 2 }));
  }

  private setView(view: ViewState): void {
    if (!sameView(view, this.store.state.view)) this.store.set({ view });
  }

  private requestDraw(): void {
    if (this.frameRequest) return;
    this.frameRequest = requestAnimationFrame(() => {
      this.frameRequest = 0;
      this.draw();
    });
  }

  private onResize(): void {
    const bounds = this.el.getBoundingClientRect();
    this.size = { width: bounds.width, height: bounds.height };
    this.requestDraw();
  }

  private applyAttributes(state: StudioState): void {
    this.el.dataset.tool = state.tool;
    this.el.dataset.pan = String(state.panMode);
    this.el.dataset.grid = String(state.showGrid);
    this.el.dataset.hasImage = String(state.image !== null);
    this.empty.hidden = state.image !== null;
  }

  /**
   * Keeps the view sensible when the image or the composition size changes:
   * a new image is fitted, an untouched (fitted) view re-fits, and a view the
   * user has moved keeps its centre.
   */
  private reconcileView(state: StudioState, layout: Layout): ViewState {
    const before = this.viewedCanvas;
    const sizeChanged =
      !before || before.width !== layout.canvas.width || before.height !== layout.canvas.height;
    const imageChanged = this.viewedImage !== state.image;

    let view = state.view;
    if (imageChanged || state.view.fitted) {
      view = fitView(this.size, layout.canvas, slotReserve(state));
    } else if (sizeChanged && before) {
      view = recenterForResize(state.view, before, layout.canvas);
    }
    this.viewedImage = state.image;
    this.viewedCanvas = layout.canvas;
    return view;
  }

  private draw(): void {
    const state = this.store.state;
    this.applyAttributes(state);
    if (this.size.width === 0 || this.size.height === 0) return;

    const dpr = window.devicePixelRatio || 1;
    const backingW = Math.round(this.size.width * dpr);
    const backingH = Math.round(this.size.height * dpr);
    if (this.canvas.width !== backingW || this.canvas.height !== backingH) {
      this.canvas.width = backingW;
      this.canvas.height = backingH;
    }

    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, backingW, backingH);

    if (!state.image) {
      this.viewedImage = null;
      this.viewedCanvas = null;
      this.syncOverlays(state, null);
      return;
    }

    const view = this.reconcileView(state, layoutForRecipe(state.recipe, state.image, state.secondaryImage));
    if (!sameView(view, state.view)) {
      // Triggers one more frame, which will draw with the stored view.
      this.store.set({ view });
    }

    // Zoomed in past the export scale, the shot is rendered again at screen
    // density so it stays sharp instead of being stretched.
    const previewScale = pickPreviewScale(view.zoom * dpr, state.recipe.output.scale, this.viewedCanvas ?? this.size);
    // While something is dragged the compositor may show a faster preview;
    // the frame drawn on release is the exact one.
    const frame = this.compositor.renderPreview(
      state.recipe,
      state.image,
      state.secondaryImage,
      previewScale,
      state.interacting,
    );
    const layout = frame.layout;

    // Snap to device pixels so the artwork edge stays crisp at any zoom.
    const x = Math.round(view.panX * dpr);
    const y = Math.round(view.panY * dpr);
    const drawW = Math.max(1, Math.round(layout.canvas.width * view.zoom * dpr));
    const drawH = Math.max(1, Math.round(layout.canvas.height * view.zoom * dpr));

    if (state.recipe.backdrop.kind === 'transparent') this.drawChecker(x, y, drawW, drawH, dpr);

    // Device pixels per rendered pixel. Past what the preview can be rendered
    // at, show hard pixels rather than a smeared enlargement.
    const magnification = (view.zoom * dpr) / layout.scale;
    ctx.imageSmoothingEnabled = magnification < 3;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(frame.canvas, x, y, drawW, drawH);

    this.syncOverlays({ ...state, view }, layout);
  }

  private syncOverlays(state: StudioState, layout: Layout | null): void {
    this.overlay.sync(state, layout);
    this.notes.sync(state, layout);
    this.split.sync(state, layout);
    this.slot.sync(state, layout, this.size);
  }

  /** Checkerboard shown behind a transparent backdrop. Preview only, never exported. */
  private drawChecker(x: number, y: number, width: number, height: number, dpr: number): void {
    const ctx = this.ctx;
    const cell = Math.max(2, Math.round(CHECKER_SIZE * dpr));
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    ctx.fillStyle = CHECKER_DARK;
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = CHECKER_LIGHT;
    const left = Math.max(x, 0);
    const top = Math.max(y, 0);
    const right = Math.min(x + width, this.canvas.width);
    const bottom = Math.min(y + height, this.canvas.height);
    const firstCol = Math.floor((left - x) / cell);
    const firstRow = Math.floor((top - y) / cell);
    for (let row = firstRow; y + row * cell < bottom; row++) {
      for (let col = firstCol; x + col * cell < right; col++) {
        if ((row + col) % 2 === 0) ctx.fillRect(x + col * cell, y + row * cell, cell, cell);
      }
    }
    ctx.restore();
  }

  private onPointerDown(event: PointerEvent): void {
    const state = this.store.state;
    if (!state.image) return;
    if (event.target instanceof Element && event.target.closest('button, input, a')) return;

    const wantsPan = event.button === 1 || (event.button === 0 && (state.panMode || state.tool === 'select'));
    if (wantsPan) {
      event.preventDefault();
      this.startPan(event);
    } else if (event.button === 0) {
      event.preventDefault();
      if (state.tool === 'blur') this.overlay.beginDraw(event);
      else if (state.tool === 'callout') this.notes.beginPin(event);
      else if (state.tool === 'arrow') this.notes.beginArrow(event);
      else if (state.tool === 'text') this.notes.beginText(event);
      else if (state.tool === 'spotlight') this.notes.beginSpotlight(event);
    }
  }

  private startPan(start: PointerEvent): void {
    const origin = this.store.state.view;
    this.el.dataset.dragging = 'true';
    trackDrag(start, this.el, {
      onMove: (dx, dy) => this.setView(panBy(origin, dx, dy)),
      onEnd: (moved) => {
        this.el.dataset.dragging = 'false';
        // A click on empty stage with the Select tool clears the selection.
        if (!moved && start.button === 0) this.store.set({ selection: null });
      },
    });
  }

  private onWheel(event: WheelEvent): void {
    if (!this.store.state.image) return;
    event.preventDefault();
    const bounds = this.el.getBoundingClientRect();
    const anchor = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    // Trackpad pinch arrives as ctrl+wheel with small deltas; mouse wheels send ~100 per notch.
    const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 33 : event.deltaY;
    const sensitivity = event.ctrlKey ? 0.01 : 0.0015;
    const factor = Math.exp(-Math.max(-240, Math.min(240, lines)) * sensitivity);
    this.setView(zoomAt(this.store.state.view, factor, anchor));
  }
}
