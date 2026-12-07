import type { Store } from '../../state/store';

/**
 * Marks the start and the end of a drag that edits the shot (a box, a pin, an
 * arrow, the divider). While it is on, the stage shows the grabbing cursor,
 * the compositor may take its faster draft path, and the file-size readout
 * waits. Turning it off is what triggers the exact repaint.
 */
export function setInteracting(store: Store, stageEl: HTMLElement, on: boolean): void {
  stageEl.dataset.dragging = String(on);
  store.set({ interacting: on });
}
