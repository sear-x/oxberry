import { clamp, type Layout, type Size } from '../../../core';
import type { StudioState } from '../../state/store';
import { layoutToStage } from '../../state/viewport';
import { h } from '../dom';
import { icon } from '../icons';

/** Marks the element a dropped image is routed to the second slot by. */
export const SECONDARY_SLOT_ATTR = 'data-secondary-slot';

const PHONE_SLOT = { width: 118, height: 208 };
const MARGIN = 14;
/** Keeps the slot clear of the readout pill at the bottom of the stage. */
const BOTTOM_CLEARANCE = 64;
const MIN_AFTER_WIDTH = 118;

/**
 * Stage width to keep free beside the artwork while the phone slot is showing,
 * so a fitted view never hides part of the shot behind it.
 */
export function slotReserve(state: StudioState): number {
  const waiting = state.recipe.layout.kind === 'desktop-phone' && state.secondaryImage === null;
  return waiting ? PHONE_SLOT.width + MARGIN : 0;
}

const LABELS = {
  'desktop-phone': 'Add phone shot',
  'before-after': 'Add After image',
} as const;

/**
 * The empty second-image slot of a multi-shot layout. Until the second image
 * arrives the shot renders (and exports) as a single shot, so this dashed
 * target is only an editing aid showing where the image will go: beside the
 * artwork for Desktop + Phone, over the right part of the card for
 * Before / After. Click it, drop an image on it, or paste.
 */
export class SecondarySlot {
  readonly el: HTMLButtonElement;
  private readonly label = h('span', { class: 'slot__label' });

  constructor(onChoose: () => void) {
    this.el = h('button', { class: 'slot', type: 'button', [SECONDARY_SLOT_ATTR]: '' }, [
      icon('plus', 16),
      this.label,
      h('span', { class: 'slot__hint', text: 'Click, drop or paste' }),
    ]);
    this.el.hidden = true;
    this.el.addEventListener('click', onChoose);
  }

  sync(state: StudioState, layout: Layout | null, stage: Size): void {
    const kind = state.recipe.layout.kind;
    if (!layout || kind === 'single' || state.secondaryImage !== null) {
      this.el.hidden = true;
      return;
    }
    this.el.hidden = false;

    this.el.dataset.kind = kind;
    this.label.textContent = LABELS[kind];
    this.el.title = `${LABELS[kind]}: click to choose a file, drop one here, or paste with Ctrl+V`;

    const { view } = state;
    const cardTopLeft = layoutToStage(view, layout.image);
    const cardW = layout.image.w * view.zoom;
    const cardH = layout.image.h * view.zoom;

    let left: number;
    let top: number;
    let width: number;
    let height: number;
    if (kind === 'desktop-phone') {
      // Beside the artwork, kept on screen even when the shot fills the stage.
      width = PHONE_SLOT.width;
      height = PHONE_SLOT.height;
      const artworkRight = view.panX + layout.canvas.width * view.zoom;
      left = Math.min(artworkRight + MARGIN, stage.width - width - MARGIN);
      top = cardTopLeft.y + (cardH - height) / 2;
    } else {
      // Over the part of the card right of the divider.
      const splitPx = (cardW * state.recipe.layout.split) / 100;
      width = Math.max(MIN_AFTER_WIDTH, cardW - splitPx);
      height = cardH;
      left = cardTopLeft.x + cardW - width;
      top = cardTopLeft.y;
    }

    this.el.style.left = `${Math.max(MARGIN, left)}px`;
    this.el.style.top = `${clamp(top, MARGIN, stage.height - height - BOTTOM_CLEARANCE)}px`;
    this.el.style.width = `${width}px`;
    this.el.style.height = `${Math.min(height, stage.height - MARGIN - BOTTOM_CLEARANCE)}px`;
  }
}
