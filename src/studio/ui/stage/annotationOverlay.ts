import {
  annotationBounds,
  arrowLength,
  LIMITS,
  moveAnnotationWithin,
  resolveNoteStyle,
  sourcePointToLayout,
  type Annotation,
  type ArrowAnnotation,
  type Layout,
  type Point,
  type Rect,
} from '../../../core';
import { addArrow, addCallout, setAnnotation } from '../../state/actions';
import { currentLayout, type Store, type StudioState } from '../../state/store';
import { layoutToStage } from '../../state/viewport';
import { h, trackDrag } from '../dom';
import { cssPixelsPerSourcePixel, isInsideBounds, pointerToSource } from './pointer';

/** Smallest on-screen hit target, so tiny pins and thin arrows stay easy to grab. */
const MIN_PIN_PX = 18;
const MIN_ARROW_PX = 14;

type ArrowEnd = 'tail' | 'head';

interface NoteElements {
  kind: Annotation['kind'];
  body: HTMLElement;
  /** Endpoint handles, arrows only. */
  tail?: HTMLElement;
  head?: HTMLElement;
}

/** Returns the dragged annotation, or null to leave it as it is for this move. */
type DragCompute = (start: Annotation, dx: number, dy: number, bounds: Rect) => Annotation | null;

/**
 * The editing overlay for pins and arrows: invisible hit targets, selection
 * outlines and endpoint handles drawn as DOM elements above the canvas. The
 * pins and arrows themselves are painted by the core renderer, so the overlay
 * is never part of the exported image.
 */
export class AnnotationOverlay {
  readonly el = h('div', { class: 'note-layer' });
  private readonly items = new Map<string, NoteElements>();

  constructor(
    private readonly store: Store,
    private readonly stageEl: HTMLElement,
  ) {}

  /** Positions every hit target for the current view. Called on each stage draw. */
  sync(state: StudioState, layout: Layout | null): void {
    const notes = layout ? state.recipe.annotations : [];
    const alive = new Map(notes.map((note) => [note.id, note.kind]));
    for (const [id, item] of this.items) {
      if (alive.get(id) !== item.kind) {
        item.body.remove();
        item.tail?.remove();
        item.head?.remove();
        this.items.delete(id);
      }
    }
    if (!layout) return;

    const per = cssPixelsPerSourcePixel(state.view, layout);
    const perPixel = Math.min(per.x, per.y);
    const toStage = (x: number, y: number): Point =>
      layoutToStage(state.view, sourcePointToLayout({ x, y }, layout));

    for (const note of notes) {
      let item = this.items.get(note.id);
      if (!item) {
        item = note.kind === 'callout' ? this.createPin(note.id) : this.createArrow(note.id);
        this.items.set(note.id, item);
      }
      const selected = state.selection?.kind === 'annotation' && state.selection.id === note.id;
      item.body.dataset.selected = String(selected);
      // Each pin and arrow has its own size, so each hit target does too.
      const sizePx = resolveNoteStyle(note, state.recipe.annotationStyle).size * perPixel;

      if (note.kind === 'callout') {
        const centre = toStage(note.x, note.y);
        const diameter = Math.max(MIN_PIN_PX, sizePx * 2);
        item.body.style.left = `${centre.x - diameter / 2}px`;
        item.body.style.top = `${centre.y - diameter / 2}px`;
        item.body.style.width = `${diameter}px`;
        item.body.style.height = `${diameter}px`;
        // The selection ring follows the pin as painted, not the (possibly larger) hit target.
        item.body.style.setProperty('--pin', `${sizePx * 2}px`);
      } else {
        const tail = toStage(note.x1, note.y1);
        const head = toStage(note.x2, note.y2);
        const thickness = Math.max(MIN_ARROW_PX, sizePx * 1.6);
        item.body.style.left = `${tail.x}px`;
        item.body.style.top = `${tail.y - thickness / 2}px`;
        item.body.style.width = `${Math.hypot(head.x - tail.x, head.y - tail.y)}px`;
        item.body.style.height = `${thickness}px`;
        item.body.style.transform = `rotate(${Math.atan2(head.y - tail.y, head.x - tail.x)}rad)`;
        this.placeHandle(item.tail, tail, selected);
        this.placeHandle(item.head, head, selected);
      }
    }
  }

  /** Callout tool: a click anywhere on the composition drops a pin; keep dragging to position it. */
  beginPin(start: PointerEvent): void {
    const layout = currentLayout(this.store.state);
    if (!layout) return;
    const point = pointerToSource(start, this.stageEl, this.store.state.view, layout);
    if (!isInsideBounds(point, annotationBounds(layout))) {
      this.store.set({ selection: null });
      return;
    }

    // Dropping the pin and nudging it in the same drag is one undo step.
    this.store.beginGesture();
    const id = addCallout(this.store, point);
    const placed = this.store.state.recipe.annotations.find((note) => note.id === id);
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
          if (current?.kind === 'arrow') this.setArrowEnd(current, 'head', head);
        }
      },
      onEnd: () => {
        this.setDragging(false);
        this.store.endGesture();
        if (id === null) this.store.set({ selection: null });
      },
    });
  }

  private createPin(id: string): NoteElements {
    const body = h('div', { class: 'note note--pin', 'data-id': id });
    this.makeDraggable(body, id, moveAnnotationWithin);
    this.el.append(body);
    return { kind: 'callout', body };
  }

  private createArrow(id: string): NoteElements {
    const body = h('div', { class: 'note note--arrow', 'data-id': id });
    this.makeDraggable(body, id, moveAnnotationWithin);

    const handle = (end: ArrowEnd) => {
      const el = h('div', { class: 'note-handle', 'data-end': end });
      this.makeDraggable(el, id, (start, dx, dy) => {
        if (start.kind !== 'arrow') return null;
        const moved: ArrowAnnotation =
          end === 'tail'
            ? { ...start, x1: start.x1 + dx, y1: start.y1 + dy }
            : { ...start, x2: start.x2 + dx, y2: start.y2 + dy };
        // Never let an endpoint drag collapse the arrow to nothing.
        return arrowLength(moved) >= LIMITS.arrowMinLength ? moved : null;
      });
      return el;
    };
    const tail = handle('tail');
    const head = handle('head');
    this.el.append(body, tail, head);
    return { kind: 'arrow', body, tail, head };
  }

  private placeHandle(handle: HTMLElement | undefined, at: Point, visible: boolean): void {
    if (!handle) return;
    handle.hidden = !visible;
    handle.style.left = `${at.x}px`;
    handle.style.top = `${at.y}px`;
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

  private setArrowEnd(arrow: ArrowAnnotation, end: ArrowEnd, point: Point): void {
    const moved: ArrowAnnotation =
      end === 'tail' ? { ...arrow, x1: point.x, y1: point.y } : { ...arrow, x2: point.x, y2: point.y };
    if (arrowLength(moved) >= LIMITS.arrowMinLength) setAnnotation(this.store, moved);
  }

  private find(id: string): Annotation | undefined {
    return this.store.state.recipe.annotations.find((note) => note.id === id);
  }

  private setDragging(on: boolean): void {
    this.stageEl.dataset.dragging = String(on);
  }
}
