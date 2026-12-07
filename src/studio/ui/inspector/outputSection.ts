import { exportFileName, type OutputFormat, type OutputScale } from '../../../core';
import { setOutput } from '../../state/actions';
import { currentLayout, type Store } from '../../state/store';
import { createSegmented } from '../controls/segmented';
import { h } from '../dom';
import { createRow, createSection } from './section';

export function createOutputSection(store: Store): HTMLElement {
  const output = store.state.recipe.output;

  const format = createSegmented<OutputFormat>({
    label: 'Format',
    value: output.format,
    options: [
      { value: 'png', label: 'PNG', title: 'Lossless. Best for crisp UI and text' },
      { value: 'webp', label: 'WebP', title: 'Much smaller files, near-lossless quality' },
    ],
    onChange: (value) => setOutput(store, { format: value }),
  });

  const scale = createSegmented<OutputScale>({
    label: 'Scale',
    value: output.scale,
    options: [
      { value: 1, label: '1x', title: 'One screenshot pixel is one output pixel' },
      { value: 2, label: '2x', title: 'Doubles the output size for HiDPI displays' },
    ],
    onChange: (value) => setOutput(store, { scale: value }),
  });

  // Label and switch share one line, which keeps this pinned section short.
  const field = (label: string, control: HTMLElement) =>
    h('div', { class: 'insp-row output-row' }, [h('span', { class: 'insp-row__label', text: label }), control]);

  const size = h('span', { class: 'insp-row__value mono' });
  const file = h('span', { class: 'insp-row__value mono' });
  const readouts = h('div', { class: 'output-readouts' }, [createRow('Size', size), createRow('File', file)]);

  const update = () => {
    const state = store.state;
    const layout = currentLayout(state);
    format.set(state.recipe.output.format);
    scale.set(state.recipe.output.scale);
    size.textContent = layout ? `${layout.output.width} x ${layout.output.height} px` : '-- x -- px';
    const name = exportFileName(state.recipe.name, state.recipe.output.format, state.recipe.output.scale);
    file.textContent = name;
    file.title = name;
  };

  store.subscribe((state, prev) => {
    if (state.recipe !== prev.recipe || state.image !== prev.image) update();
  });
  update();

  return createSection('Output', [field('Format', format.el), field('Scale', scale.el), readouts]).el;
}
