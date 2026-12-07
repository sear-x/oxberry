import { h, type Child } from '../dom';

export interface Section {
  el: HTMLElement;
  /** Small muted text on the right of the heading (a count, a size). */
  meta: HTMLElement;
}

/** One inspector section: a kicker heading and content, separated from the next by a hairline. */
export function createSection(title: string, children: Child[]): Section {
  const meta = h('span', { class: 'insp-section__meta mono' });
  const el = h('section', { class: 'insp-section', 'aria-label': title }, [
    h('div', { class: 'insp-section__head' }, [h('h2', { class: 'kicker', text: title }), meta]),
    ...children,
  ]);
  return { el, meta };
}

export function createRow(label: string, value: HTMLElement): HTMLElement {
  return h('div', { class: 'insp-row' }, [h('span', { class: 'insp-row__label', text: label }), value]);
}
