import { formatBytes, formatLabel } from '../../../core';
import { currentLayout, type Store } from '../../state/store';
import { createButton } from '../controls/button';
import { h } from '../dom';

export interface ReadoutHandlers {
  onZoomIn(): void;
  onZoomOut(): void;
  onZoomReset(): void;
  onFit(): void;
}

/** Floating bottom bar: dot-grid toggle, zoom and fit, exact output pixels, measured file size. */
export function createReadoutPill(store: Store, handlers: ReadoutHandlers): HTMLElement {
  const gridToggle = createButton({
    label: 'Toggle dot grid',
    icon: 'grid',
    iconOnly: true,
    size: 'small',
    onClick: () => store.set({ showGrid: !store.state.showGrid }),
  });

  const zoomOut = createButton({
    label: 'Zoom out',
    icon: 'minus',
    iconOnly: true,
    size: 'small',
    onClick: handlers.onZoomOut,
  });
  const zoomIn = createButton({
    label: 'Zoom in',
    icon: 'plus',
    iconOnly: true,
    size: 'small',
    onClick: handlers.onZoomIn,
  });
  const zoomValue = h('button', { class: 'readout__zoom mono', type: 'button', title: 'Reset zoom to 100%' });
  zoomValue.addEventListener('click', handlers.onZoomReset);

  const fit = createButton({
    label: 'Fit the whole shot in view',
    icon: 'fit',
    iconOnly: true,
    size: 'small',
    onClick: handlers.onFit,
  });

  const dims = h('b', { class: 'mono' });
  const size = h('b', { class: 'mono readout__kb' });
  const sizeStat = h('div', { class: 'readout__stat' }, [h('span', { text: 'Est.' }), size]);
  const dimsStat = h('div', { class: 'readout__stat', title: 'Exact size of the exported image' }, [
    h('span', { text: 'Output' }),
    dims,
  ]);

  const divider = () => h('span', { class: 'readout__divider' });
  const el = h('div', { class: 'readout' }, [
    gridToggle,
    divider(),
    zoomOut,
    zoomValue,
    zoomIn,
    fit,
    divider(),
    dimsStat,
    divider(),
    sizeStat,
  ]);

  const update = () => {
    const state = store.state;
    const layout = currentLayout(state);
    const hasImage = layout !== null;

    gridToggle.setAttribute('aria-pressed', String(state.showGrid));
    zoomOut.disabled = !hasImage;
    zoomIn.disabled = !hasImage;
    zoomValue.disabled = !hasImage;
    fit.disabled = !hasImage;
    zoomValue.textContent = hasImage ? `${Math.round(state.view.zoom * 100)}%` : '--';

    dims.textContent = layout ? `${layout.output.width} x ${layout.output.height} px` : '-- x -- px';

    const { bytes, stale } = state.estimate;
    size.textContent = bytes === null ? '-- KB' : `${stale ? '~' : ''}${formatBytes(bytes)}`;
    sizeStat.dataset.stale = String(stale || bytes === null);
    sizeStat.title = `Measured ${formatLabel(state.recipe.output.format)} file size of the current output`;
  };

  store.subscribe(update);
  update();
  return el;
}
