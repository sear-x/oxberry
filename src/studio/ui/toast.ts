import { h } from './dom';
import { icon } from './icons';

export type ToastTone = 'ok' | 'error';

export interface Toaster {
  el: HTMLElement;
  show(message: string, tone?: ToastTone): void;
}

/** One quiet status line at the top of the stage. Errors stay a little longer. */
export function createToaster(): Toaster {
  const text = h('span');
  const iconSlot = h('span');
  const el = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' }, [iconSlot, text]);
  let timer = 0;

  return {
    el,
    show(message, tone = 'ok') {
      text.textContent = message;
      iconSlot.replaceChildren(icon(tone === 'error' ? 'alert' : 'check', 14));
      el.dataset.tone = tone;
      el.dataset.visible = 'true';
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        el.dataset.visible = 'false';
      }, tone === 'error' ? 5000 : 2200);
    },
  };
}
