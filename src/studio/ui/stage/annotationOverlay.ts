import {
  annotationBounds,
  arrowBend,
  arrowLength,
  arrowMidpoint,
  clampRectToBounds,
  LABEL,
  LIMITS,
  measureLabel,
  moveAnnotationWithin,
  rectFromPoints,
  RESIZE_HANDLES,
  resizeRect,
  resolveNoteStyle,
  sourcePointToLayout,
  type Annotation,
  type ArrowAnnotation,
  type Canvas2DLike,
  type Layout,
  type Point,
  type Rect,
  type ResizeHandle,
  type SpotlightAnnotation,
} from '../../../core';
import {
  addArrow,
  addCallout,
  addSpotlight,
  addText,
  removeAnnotation,
  setAnnotation,
  setTextContent,
} from '../../state/actions';
import { currentLayout, type Store, type StudioState } from '../../state/store';
import { layoutToStage } from '../../state/viewport';
import { h, trackDrag } from '../dom';
import { setInteracting } from './interaction';
import { cssPixelsPerSourcePixel, isInsideBounds, pointerToSource } from './pointer';

/** Smallest on-screen hit target, so tiny pins and thin arrows stay easy to grab. */
const MIN_PIN_PX = 18;
const MIN_ARROW_PX = 14;
/** What a new label says until it is typed over. */
const NEW_LABEL_TEXT = 'Label';
/** Backing of the inline text field, matching the label's own. */
const EDITOR_FILL = { dark: 'rgba(17, 18, 22, 0.96)', light: 'rgba(255, 255, 255, 0.97)' } as const;

/** The annotation size whose label is `height` main-screenshot pixels tall. */
function labelSizeForHeight(height: number): number {
  const perSize = LABEL.fontPerSize * (LABEL.lineHeight + LABEL.padY * 2);
  const { min, max } = LIMITS.annotationSize;
  return Math.min(max, Math.max(min, Math.round(height / perSize)));
}

type ArrowHandle = 'tail' | 'head' | 'bend';

interface NoteElements {
  kind: Annotation['kind'];
  body: HTMLElement;
  /** Second half of an arrow's hit target (bend to head). */
  body2?: HTMLElement;
  /** Endpoint and bend handles, arrows only. */
  tail?: HTMLElement;
  head?: HTMLElement;
  bend?: HTMLElement;
}

/** Returns the dragged annotation, or null to leave it as it is for this move. */
type DragCompute = (start: Annotation, dx: number, dy: number, bounds: Rect) => Annotation | null;

/**
 * The editing overlay for pins, arrows, text labels and spotlights: invisible
 * hit targets, selection outlines and handles drawn as DOM elements above the
 * canvas. The annotations themselves are painted by the core renderer, so the
 * overlay is never part of the exported image.
 */
export class AnnotationOverlay {
  readonly el = h('div', { class: 'note-layer' });
  private readonly items = new Map<string, NoteElements>();
  /** Used only to measure text, with the same code that draws it. */
  private readonly measure: Canvas2DLike;
  /** The inline field for typing a label straight on the stage. */
  private readonly editor = h('input', {
    class: 'note-editor',
    type: 'text',
    spellcheck: 'false',
    autocomplete: 'off',
    maxlength: LIMITS.textLength,
    'aria-label': 'Label text',
  });
  private editingId: string | null = null;

  constructor(
    private readonly store: Store,
    private readonly stageEl: HTMLElement,
  ) {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) throw new Error('This browser could not create a 2D canvas.');
    this.measure = ctx as unknown as Canvas2DLike;

    this.editor.hidden = true;
    this.el.append(this.editor);
    this.editor.addEventListener('pointerdown', (event) => event.stopPropagation());
    this.editor.addEventListener('input', () => {
      if (this.editingId) setTextContent(this.store, this.editingId, this.editor.value);
    });
    this.editor.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.editor.blur();
      }
    });
    this.editor.addEventListener('blur', () => this.endEdit());
  }

  /** Positions every hit target for the current view. Called on each stage draw. */
  sync(state: StudioState, layout: Layout | null): void {
    const notes = layout ? state.recipe.annotations : [];
    const alive = new Map(notes.map((note) => [note.id, note.kind]));
    for (const [id, item] of this.items) {
      if (alive.get(id) !== item.kind) {
        for (const el of [item.body, item.body2, item.tail, item.head, item.bend]) el?.remove();
        this.items.delete(id);
      }
    }
    if (this.editingId && alive.get(this.editingId) !== 'text') this.editingId = null;
    if (!layout) {
      this.editor.hidden = true;
      return;
    }

    const per = cssPixelsPerSourcePixel(state.view, layout);
    const perPixel = Math.min(per.x, per.y);
    const toStage = (x: number, y: number): Point =>
      layoutToStage(state.view, sourcePointToLayout({ x, y }, layout));

    let editorPlaced = false;
    for (const note of notes) {
      let item = this.items.get(note.id);
      if (!item) {
        item = this.create(note);
        this.items.set(note.id, item);
      }
      const selected = state.selection?.kind === 'annotation' && state.selection.id === note.id;
      item.body.dataset.selected = String(selected);
      // Each annotation has its own size, so each hit target does too.
      const sizePx = resolveNoteStyle(note, state.recipe.annotationStyle).size * perPixel;

      switch (note.kind) {
        case 'callout': {
          const centre = toStage(note.x, note.y);
          const diameter = Math.max(MIN_PIN_PX, sizePx * 2);
          this.place(item.body, centre.x - diameter / 2, centre.y - diameter / 2, diameter, diameter);
          // The selection ring follows the pin as painted, not the (possibly larger) hit target.
          item.body.style.setProperty('--pin', `${sizePx * 2}px`);
          break;
        }
        case 'arrow': {
          const tail = toStage(note.x1, note.y1);
          const head = toStage(note.x2, note.y2);
          const middle = arrowMidpoint(note);
          const mid = toStage(middle.x, middle.y);
          const thickness = Math.max(MIN_ARROW_PX, sizePx * 0.9);
          this.placeSegment(item.body, tail, mid, thickness);
          if (item.body2) this.placeSegment(item.body2, mid, head, thickness);
          this.placeHandle(item.tail, tail, selected);
          this.placeHandle(item.head, head, selected);
          this.placeHandle(item.bend, mid, selected);
          if (item.bend) item.bend.dataset.bent = String(arrowBend(note) !== null);
          break;
        }
        case 'text': {
          const at = toStage(note.x, note.y);
          const fontPx = sizePx * LABEL.fontPerSize;
          const box = measureLabel(this.measure, note.text || NEW_LABEL_TEXT, fontPx);
          this.place(item.body, at.x, at.y, box.w, box.h);
          item.body.style.borderRadius = `${box.radius}px`;
          if (note.id === this.editingId) {
            editorPlaced = true;
            // Room to keep typing past the current end of the text.
            this.place(this.editor, at.x, at.y, box.w + fontPx * 1.5, box.h);
            this.editor.style.fontSize = `${fontPx}px`;
            this.editor.style.padding = `0 ${box.padX}px`;
            this.editor.style.borderRadius = `${box.radius}px`;
            // The field covers the painted label, so it wears the same colours.
            // Bare text has no backing, so its field has none either.
            const ink = resolveNoteStyle(note, state.recipe.annotationStyle).color;
            this.editor.style.color = ink;
            this.editor.style.background = note.pill ? EDITOR_FILL[note.pill] : 'transparent';
          }
          break;
        }
        case 'spotlight': {
          const topLeft = toStage(note.x, note.y);
          this.place(item.body, topLeft.x, topLeft.y, note.w * per.x, note.h * per.y);
          break;
        }
      }
    }
    this.editor.hidden = !editorPlaced;
  }

  /** Callout tool: a click anywhere on the composition drops a pin; keep dragging to position it. */
  beginPin(start: PointerEvent): void {
    this.dropAndDrag(start, (point) => addCallout(this.store, point));
  }

  /**
   * Text tool. A click drops a label at the remembered size; a drag draws the
   * box the label should fill, which sets its corner and its text size. Either
   * way the label then opens for typing, and placing it and typing its text is
   * one undo step.
   */
  beginText(start: PointerEvent): void {
    const layout = currentLayout(this.store.state);
    if (!layout) return;
    const origin = pointerToSource(start, this.stageEl, this.store.state.view, layout);
    if (!isInsideBounds(origin, annotationBounds(layout))) {
      this.store.set({ selection: null });
      return;
    }
    let id: string | null = null;

    this.store.beginGesture();
    this.setDragging(true);
    trackDrag(start, this.stageEl, {
      onMove: (_dx, _dy, event) => {
        const live = currentLayout(this.store.state);
        if (!live) return;
        const box = rectFromPoints(origin, pointerToSource(event, this.stageEl, this.store.state.view, live));
        const size = labelSizeForHeight(box.h);
        if (id === null) {
          id = addText(this.store, box, NEW_LABEL_TEXT, size);
        } else {
          const current = this.find(id);
          if (current?.kind === 'text') setAnnotation(this.store, { ...current, x: box.x, y: box.y, size });
        }
      },
      onEnd: () => {
        this.setDragging(false);
        const placed = id ?? addText(this.store, origin, NEW_LABEL_TEXT);
        if (!placed) {
          this.store.endGesture();
          return;
        }
        // The release itself would steal focus from the field, so open it afterwards.
        window.setTimeout(() => this.startEdit(placed, true), 0);
      },
    });
  }

  /** Arrow tool: drag from where the arrow starts to what it points at. */
  beginArrow(start: PointerEvent): void {
    const layout = currentLayout(this.store.state);
    if (!layout) return;
    const tail = pointerToSource(start, this.stageEl, this.store.state.view, layout);
    let id: string | null = null;

    this.store.beginGesture();
    this.setDragging(true);
    trackDrag(start, this.stageEl, {
      onMove: (_dx, _dy, event) => {
        const live = currentLayout(this.store.state);
        if (!live) return;
        const head = pointerToSource(event, this.stageEl, this.store.state.view, live);
        if (id === null) {
          // Nothing is added until the drag is long enough to be an arrow.
          id = addArrow(this.store, tail, head);
        } else {
          const current = this.find(id);
          if (current?.kind === 'arrow' && arrowLength({ ...current, x2: head.x, y2: head.y }) >= LIMITS.arrowMinLength) {
            setAnnotation(this.store, { ...current, x2: head.x, y2: head.y });
          }
        }
      },
      onEnd: () => {
        this.setDragging(false);
        this.store.endGesture();
        if (id === null) this.store.set({ selection: null });
      },
    });
  }

  /** Spotlight tool: drag a rectangle over what should stay bright. */
  beginSpotlight(start: PointerEvent): void {
    const layout = currentLayout(this.store.state);
    if (!layout) return;
    const origin = pointerToSource(start, this.stageEl, this.store.state.view, layout);
    let id: string | null = null;

    this.store.beginGesture();
    this.setDragging(true);
    trackDrag(start, this.stageEl, {
      onMove: (_dx, _dy, event) => {
        const live = currentLayout(this.store.state);
        if (!live) return;
        const corner = pointerToSource(event, this.stageEl, this.store.state.view, live);
        const rect = clampRectToBounds(rectFromPoints(origin, corner), annotationBounds(live), LIMITS.spotlightMinSize);
        if (id === null) {
          id = addSpotlight(this.store, rect);
        } else {
          const current = this.find(id);
          if (current?.kind === 'spotlight') setAnnotation(this.store, { ...current, ...rect });
        }
      },
      onEnd: (moved) => {
        this.setDragging(false);
        this.store.endGesture();
        if (!moved) this.store.set({ selection: null });
      },
    });
  }

  /** Drops a point annotation under the pointer and lets the same drag nudge it: one undo step. */
  private dropAndDrag(start: PointerEvent, add: (point: Point) => string | null): void {
    const layout = currentLayout(this.store.state);
    if (!layout) return;
    const point = pointerToSource(start, this.stageEl, this.store.state.view, layout);
    if (!isInsideBounds(point, annotationBounds(layout))) {
      this.store.set({ selection: null });
      return;
    }

    this.store.beginGesture();
    const id = add(point);
    const placed = id ? this.find(id) : undefined;
    if (!placed) {
      this.store.endGesture();
      return;
    }
    this.setDragging(true);
    trackDrag(start, this.stageEl, {
      onMove: (dx, dy) => this.applyDrag(placed, dx, dy, moveAnnotationWithin),
      onEnd: () => {
        this.setDragging(false);
        this.store.endGesture();
      },
    });
  }

  private create(note: Annotation): NoteElements {
    switch (note.kind) {
      case 'callout':
        return this.createSimple(note.id, 'callout', 'note--pin');
      case 'text': {
        const item = this.createSimple(note.id, 'text', 'note--text');
        item.body.title = 'Double-click to edit the text';
        item.body.addEventListener('dblclick', (event) => {
          event.preventDefault();
          this.store.beginGesture();
          this.startEdit(note.id, false);
        });
        return item;
      }
      case 'arrow':
        return this.createArrow(note.id);
      case 'spotlight':
        return this.createSpotlight(note.id);
    }
  }

  private createSimple(id: string, kind: Annotation['kind'], className: string): NoteElements {
    const body = h('div', { class: `note ${className}`, 'data-id': id });
    this.makeDraggable(body, id, moveAnnotationWithin);
    this.el.append(body);
    return { kind, body };
  }

  private createArrow(id: string): NoteElements {
    const segment = () => {
      const el = h('div', { class: 'note note--arrow', 'data-id': id });
      this.makeDraggable(el, id, moveAnnotationWithin);
      return el;
    };
    const body = segment();
    const body2 = segment();

    const handle = (which: ArrowHandle) => {
      const el = h('div', { class: 'note-handle', 'data-end': which });
      this.makeDraggable(el, id, (start, dx, dy) => {
        if (start.kind !== 'arrow') return null;
        if (which === 'bend') {
          const from = arrowMidpoint(start);
          return { ...start, cx: from.x + dx, cy: from.y + dy };
        }
        const moved: ArrowAnnotation =
          which === 'tail'
            ? { ...start, x1: start.x1 + dx, y1: start.y1 + dy }
            : { ...start, x2: start.x2 + dx, y2: start.y2 + dy };
        // Never let an endpoint drag collapse the arrow to nothing.
        return arrowLength(moved) >= LIMITS.arrowMinLength ? moved : null;
      });
      return el;
    };
    const tail = handle('tail');
    const head = handle('head');
    const bend = handle('bend');
    bend.title = 'Drag to curve the arrow. Double-click to straighten it.';
    bend.addEventListener('dblclick', (event) => {
      event.preventDefault();
      const current = this.find(id);
      if (current?.kind !== 'arrow') return;
      const { cx: _cx, cy: _cy, ...straight } = current;
      setAnnotation(this.store, straight);
      this.store.sealHistory();
    });
    this.el.append(body, body2, tail, head, bend);
    return { kind: 'arrow', body, body2, tail, head, bend };
  }

  private createSpotlight(id: string): NoteElements {
    const body = h('div', { class: 'note note--spot', 'data-id': id });
    this.makeDraggable(body, id, moveAnnotationWithin);
    for (const handle of RESIZE_HANDLES) {
      const grip = h('div', { class: 'blur-handle', 'data-h': handle });
      this.makeDraggable(grip, id, (start, dx, dy, bounds) => {
        if (start.kind !== 'spotlight') return null;
        return { ...start, ...resizeWithin(start, handle, dx, dy, bounds) };
      });
      body.append(grip);
    }
    this.el.append(body);
    return { kind: 'spotlight', body };
  }

  private place(el: HTMLElement, left: number, top: number, width: number, height: number): void {
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.width = `${width}px`;
    el.style.height = `${height}px`;
  }

  /** A thin rotated strip from one point to another: half of an arrow's hit target. */
  private placeSegment(el: HTMLElement, from: Point, to: Point, thickness: number): void {
    this.place(el, from.x, from.y - thickness / 2, Math.hypot(to.x - from.x, to.y - from.y), thickness);
    el.style.transform = `rotate(${Math.atan2(to.y - from.y, to.x - from.x)}rad)`;
  }

  private placeHandle(handle: HTMLElement | undefined, at: Point, visible: boolean): void {
    if (!handle) return;
    handle.hidden = !visible;
    handle.style.left = `${at.x}px`;
    handle.style.top = `${at.y}px`;
  }

  /** Opens the inline field over a label. The caller has already begun the undo gesture. */
  private startEdit(id: string, selectAll: boolean): void {
    const note = this.find(id);
    if (note?.kind !== 'text') {
      this.store.endGesture();
      return;
    }
    this.editingId = id;
    this.editor.value = note.text;
    this.editor.hidden = false;
    this.store.set({ selection: { kind: 'annotation', id }, tool: 'select' });
    this.sync(this.store.state, currentLayout(this.store.state));
    this.editor.focus();
    if (selectAll) this.editor.select();
  }

  /** Closes the inline field. A label left empty is removed. */
  private endEdit(): void {
    const id = this.editingId;
    if (!id) return;
    this.editingId = null;
    this.editor.hidden = true;
    const note = this.find(id);
    if (note?.kind === 'text' && note.text.trim() === '') removeAnnotation(this.store, id);
    this.store.endGesture();
  }

  /** Selects the annotation on pointerdown and follows the drag. */
  private makeDraggable(target: HTMLElement, id: string, compute: DragCompute): void {
    target.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.store.state.panMode) return; // Let the stage pan.
      event.stopPropagation();
      event.preventDefault();
      this.store.set({ selection: { kind: 'annotation', id } });
      const startNote = this.find(id);
      if (!startNote) return;

      this.store.beginGesture();
      this.setDragging(true);
      trackDrag(event, target, {
        onMove: (dx, dy) => this.applyDrag(startNote, dx, dy, compute),
        onEnd: () => {
          this.setDragging(false);
          this.store.endGesture();
        },
      });
    });
  }

  /**
   * The new position is always computed from the annotation at drag start plus
   * the total movement, so rounding never drifts.
   */
  private applyDrag(startNote: Annotation, dx: number, dy: number, compute: DragCompute): void {
    const state = this.store.state;
    const layout = currentLayout(state);
    if (!layout) return;
    const per = cssPixelsPerSourcePixel(state.view, layout);
    const next = compute(startNote, dx / per.x, dy / per.y, annotationBounds(layout));
    if (next) setAnnotation(this.store, next);
  }

  private find(id: string): Annotation | undefined {
    return this.store.state.recipe.annotations.find((note) => note.id === id);
  }

  private setDragging(on: boolean): void {
    setInteracting(this.store, this.stageEl, on);
  }
}

/**
 * Resizes a spotlight by one of its eight handles inside `bounds`. The shared
 * resize maths works from the top-left corner of an image, so the rectangle
 * is shifted into the bounds' own space and back.
 */
function resizeWithin(spot: SpotlightAnnotation, handle: ResizeHandle, dx: number, dy: number, bounds: Rect): Rect {
  const local: Rect = { x: spot.x - bounds.x, y: spot.y - bounds.y, w: spot.w, h: spot.h };
  const resized = resizeRect(
    local,
    handle,
    dx,
    dy,
    { width: Math.floor(bounds.w), height: Math.floor(bounds.h) },
    LIMITS.spotlightMinSize,
  );
  return { x: resized.x + bounds.x, y: resized.y + bounds.y, w: resized.w, h: resized.h };
}
