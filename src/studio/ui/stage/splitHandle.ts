import { clamp, LIMITS, type Layout } from '../../../core';
import { setLayout } from '../../state/actions';
import { currentLayout, type Store, type StudioState } from '../../state/store';
import { layoutToStage } from '../../state/viewport';
import { h, trackDrag } from '../dom';
import { setInteracting } from './interaction';

/**
 * The Before / After divider as something you can grab on the stage: a line
 * down the card with a round knob. Dragging it changes the same split setting
 * as the Divider slider, and one drag is one undo step. It is an editing aid
 * only; the divider in the exported image is painted by the core renderer.
 */
export class SplitHandle {
  readonly el: HTMLElement;

  constructor(
    private readonly store: Store,
    private readonly stageEl: HTMLElement,
  ) {
    this.el = h(
      'div',
      {
        class: 'split-handle',
        role: 'slider',
        'aria-label': 'Before / After divider',
        'aria-orientation': 'horizontal',
        'aria-valuemin': LIMITS.split.min,
        'aria-valuemax': LIMITS.split.max,
        title: 'Drag to move the divider',
      },
      [h('span', { class: 'split-handle__knob' }, [h('i'), h('i')])],
    );
    this.el.hidden = true;
    this.el.addEventListener('pointerdown', (event) => this.onPointerDown(event));
  }

  /** Positions the handle over the divider for the current view. Called on each stage draw. */
  sync(state: StudioState, layout: Layout | null): void {
    if (!layout || layout.kind !== 'before-after' || layout.splitX === null) {
      this.el.hidden = true;
      return;
    }
    this.el.hidden = false;
    const top = layoutToStage(state.view, { x: layout.image.x + layout.splitX, y: layout.image.y });
    this.el.style.left = `${top.x}px`;
    this.el.style.top = `${top.y}px`;
    this.el.style.height = `${layout.image.h * state.view.zoom}px`;
    this.el.setAttribute('aria-valuenow', String(Math.round(state.recipe.layout.split)));
  }

  private onPointerDown(start: PointerEvent): void {
    if (start.button !== 0 || this.store.state.panMode) return; // Let the stage pan.
    start.stopPropagation();
    start.preventDefault();
    const startSplit = this.store.state.recipe.layout.split;

    this.store.beginGesture();
    setInteracting(this.store, this.stageEl, true);
    this.el.dataset.active = 'true';
    trackDrag(start, this.el, {
      onMove: (dx) => {
        const state = this.store.state;
        const layout = currentLayout(state);
        if (!layout) return;
        const cardWidth = layout.image.w * state.view.zoom;
        const split = clamp(Math.round(startSplit + (dx / cardWidth) * 100), LIMITS.split.min, LIMITS.split.max);
        if (split !== state.recipe.layout.split) setLayout(this.store, { split });
      },
      onEnd: () => {
        setInteracting(this.store, this.stageEl, false);
        this.el.dataset.active = 'false';
        this.store.endGesture();
      },
    });
  }
}
