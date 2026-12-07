import { clamp } from '../../../core';
import { h } from '../dom';

export interface SliderOptions {
  label: string;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  value: number;
  title?: string;
  onChange(value: number): void;
  /** Called when a drag of the slider ends (mouse or touch released). */
  onCommit?(): void;
}

export interface Slider {
  el: HTMLElement;
  set(value: number): void;
}

let nextId = 0;

/** A labelled slider with an exact, editable mono readout that never jitters while dragging. */
export function createSlider(options: SliderOptions): Slider {
  const id = `slider-${(nextId += 1)}`;
  const step = options.step ?? 1;
  let current = options.value;

  const range = h('input', {
    class: 'slider',
    type: 'range',
    id,
    min: options.min,
    max: options.max,
    step,
  });
  const number = h('input', {
    class: 'num-input mono',
    type: 'text',
    inputmode: 'numeric',
    spellcheck: 'false',
    autocomplete: 'off',
    'aria-label': `${options.label} value`,
  });

  const el = h('div', { class: 'field', title: options.title }, [
    h('div', { class: 'field__head' }, [
      h('label', { class: 'field__label', for: id, text: options.label }),
      h('span', { class: 'field__value mono' }, [number, options.unit ? h('span', { text: options.unit }) : null]),
    ]),
    range,
  ]);

  const show = (value: number) => {
    current = value;
    range.value = String(value);
    if (document.activeElement !== number) number.value = String(value);
    const span = options.max - options.min;
    range.style.setProperty('--fill', `${span > 0 ? ((value - options.min) / span) * 100 : 0}%`);
  };

  range.addEventListener('input', () => {
    const value = Number(range.value);
    show(value);
    options.onChange(value);
  });

  range.addEventListener('change', () => options.onCommit?.());

  const commit = () => {
    const parsed = Number(number.value.trim());
    if (number.value.trim() === '' || !Number.isFinite(parsed)) {
      number.value = String(current);
      return;
    }
    const value = clamp(Math.round(parsed / step) * step, options.min, options.max);
    number.value = String(value);
    if (value !== current) {
      show(value);
      options.onChange(value);
    }
  };

  number.addEventListener('change', commit);
  number.addEventListener('blur', commit);
  number.addEventListener('focus', () => number.select());
  number.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') number.blur();
    if (event.key === 'Escape') {
      number.value = String(current);
      number.blur();
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const delta = (event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? step * 10 : step);
      const value = clamp(current + delta, options.min, options.max);
      number.value = String(value);
      if (value !== current) {
        show(value);
        options.onChange(value);
      }
    }
  });

  show(options.value);
  return { el, set: show };
}
