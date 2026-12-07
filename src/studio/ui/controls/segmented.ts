import { h } from '../dom';
import { icon, type IconName } from '../icons';

export interface SegmentedOption<T> {
  value: T;
  label: string;
  title?: string;
  icon?: IconName;
  kbd?: string;
}

export interface SegmentedOptions<T> {
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  /** Lay options out in a grid with this many columns instead of one row. */
  columns?: number;
  className?: string;
  onChange(value: T): void;
}

export interface Segmented<T> {
  el: HTMLElement;
  set(value: T): void;
}

export function createSegmented<T extends string | number>(options: SegmentedOptions<T>): Segmented<T> {
  const el = h('div', {
    class: ['segmented', options.className].filter(Boolean).join(' '),
    role: 'group',
    'aria-label': options.label,
    'data-columns': options.columns,
  });

  const buttons = options.options.map((option) => {
    const button = h('button', { class: 'segmented__option', type: 'button', title: option.title });
    if (option.icon) button.append(icon(option.icon));
    button.append(h('span', { text: option.label }));
    if (option.kbd) button.append(h('span', { class: 'kbd', text: option.kbd }));
    button.addEventListener('click', () => options.onChange(option.value));
    el.append(button);
    return { value: option.value, button };
  });

  const set = (value: T) => {
    for (const entry of buttons) entry.button.setAttribute('aria-pressed', String(entry.value === value));
  };
  set(options.value);
  return { el, set };
}
