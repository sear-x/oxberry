import { removeSelected } from '../state/actions';
import type { Store, Tool } from '../state/store';
import { isTypingTarget } from './dom';

export interface ShortcutHandlers {
  /** Opens the file picker for the main screenshot. */
  onOpenImage(): void;
}

const TOOL_KEYS: Readonly<Record<string, Tool>> = {
  v: 'select',
  b: 'blur',
  c: 'callout',
  a: 'arrow',
  t: 'text',
  h: 'spotlight',
};

/**
 * Keyboard shortcuts:
 * V select, B blur, C callout, A arrow, T text, H spotlight, Delete removes the selected item,
 * Ctrl+Z undo, Ctrl+Y or Ctrl+Shift+Z redo, Ctrl+O opens a screenshot, Escape
 * steps back, and holding Space turns any drag into a pan.
 */
export function installShortcuts(store: Store, handlers: ShortcutHandlers): void {
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const state = store.state;
      if (state.drawerOpen) store.set({ drawerOpen: false });
      else if (isTypingTarget(event.target)) (event.target as HTMLElement).blur();
      else if (state.selection) store.set({ selection: null });
      else if (state.tool !== 'select') store.set({ tool: 'select' });
      return;
    }

    // Inside a text field the keys belong to the field, including its own
    // Ctrl+Z, so typing a name or editing the recipe JSON undoes text as usual.
    if (isTypingTarget(event.target)) return;

    if (event.ctrlKey || event.metaKey) {
      if (event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        store.undo();
      } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
        event.preventDefault();
        store.redo();
      } else if (key === 'o' && !event.shiftKey) {
        event.preventDefault(); // Not the browser's own "open file".
        handlers.onOpenImage();
      }
      return;
    }
    if (event.altKey) return;

    const tool = TOOL_KEYS[event.key.toLowerCase()];
    if (tool) {
      store.set({ tool });
      return;
    }

    switch (event.key) {
      case 'Delete':
      case 'Backspace':
        if (removeSelected(store)) event.preventDefault();
        break;
      case ' ':
        // Stops the page scrolling and stops Space re-pressing a focused button.
        event.preventDefault();
        if (!event.repeat) store.set({ panMode: true });
        break;
    }
  });

  window.addEventListener('keyup', (event) => {
    if (event.key === ' ' && store.state.panMode) {
      event.preventDefault();
      store.set({ panMode: false });
    }
  });

  window.addEventListener('blur', () => store.set({ panMode: false }));
}
