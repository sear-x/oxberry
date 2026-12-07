import { createButton } from '../controls/button';
import { h } from '../dom';
import { icon } from '../icons';

export interface EmptyStateHandlers {
  onChooseImage(): void;
  onLoadSample(): void;
}

/** What the stage shows before any screenshot is loaded. No marketing, just the way in. */
export function createEmptyState(handlers: EmptyStateHandlers): HTMLElement {
  const frame = h('div', { class: 'empty__frame' }, [
    ...(['tl', 'tr', 'bl', 'br'] as const).map((corner) => h('span', { class: 'empty__corner', 'data-c': corner })),
    icon('image', 28),
  ]);

  const prompt = h('p', { class: 'empty__prompt' }, [
    'Paste',
    h('span', { class: 'kbd', text: 'Ctrl+V' }),
    ', drop a screenshot, or load a sample',
  ]);

  const actions = h('div', { class: 'empty__actions' }, [
    createButton({ label: 'Choose Image', icon: 'upload', variant: 'outline', onClick: handlers.onChooseImage }),
    createButton({ label: 'Load Sample', icon: 'layers', variant: 'outline', onClick: handlers.onLoadSample }),
  ]);

  const note = h('p', { class: 'empty__note', text: 'Everything stays on this computer. Nothing is uploaded.' });

  return h('div', { class: 'empty' }, [frame, prompt, actions, note]);
}
