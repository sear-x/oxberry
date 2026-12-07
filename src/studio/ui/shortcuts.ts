import { removeBlur } from '../state/actions';
import type { Store } from '../state/store';
import { isTypingTarget } from './dom';

/**
 * Keyboard shortcuts for Milestone 1:
 * V select, B blur, Delete removes the selected blur box, Escape steps back,
 * and holding Space turns any drag into a pan.
 */
export function installShortcuts(store: Store): void {
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const state = store.state;
      if (state.drawerOpen) store.set({ drawerOpen: false });
      else if (isTypingTarget(event.target)) (event.target as HTMLElement).blur();
      else if (state.selectedBlurId) store.set({ selectedBlurId: null });
      else if (state.tool !== 'select') store.set({ tool: 'select' });
      return;
    }

    if (isTypingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;

    switch (event.key) {
      case 'v':
      case 'V':
        store.set({ tool: 'select' });
        break;
      case 'b':
      case 'B':
        store.set({ tool: 'blur' });
        break;
      case 'Delete':
      case 'Backspace': {
        const id = store.state.selectedBlurId;
        if (id) {
          event.preventDefault();
          removeBlur(store, id);
        }
        break;
      }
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
