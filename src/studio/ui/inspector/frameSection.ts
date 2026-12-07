import { ASPECT_PRESETS, LIMITS, type AspectId } from '../../../core';
import { setFrame } from '../../state/actions';
import type { Store } from '../../state/store';
import { createSegmented } from '../controls/segmented';
import { createSlider } from '../controls/slider';
import { h } from '../dom';
import { createSection } from './section';

export function createFrameSection(store: Store): HTMLElement {
  const frame = store.state.recipe.frame;

  const aspect = createSegmented<AspectId>({
    label: 'Aspect ratio',
    columns: 2,
    value: frame.aspect,
    options: ASPECT_PRESETS.map((preset) => ({ value: preset.id, label: preset.label, title: preset.hint })),
    onChange: (value) => setFrame(store, { aspect: value }),
  });

  const padding = createSlider({
    label: 'Padding',
    unit: 'px',
    min: LIMITS.padding.min,
    max: LIMITS.padding.max,
    value: frame.padding,
    onChange: (value) => setFrame(store, { padding: value }),
    onCommit: () => store.sealHistory(),
  });
  const radius = createSlider({
    label: 'Radius',
    unit: 'px',
    min: LIMITS.radius.min,
    max: LIMITS.radius.max,
    value: frame.radius,
    onChange: (value) => setFrame(store, { radius: value }),
    onCommit: () => store.sealHistory(),
  });
  const shadow = createSlider({
    label: 'Shadow',
    unit: '%',
    min: LIMITS.shadow.min,
    max: LIMITS.shadow.max,
    value: frame.shadow,
    onChange: (value) => setFrame(store, { shadow: value }),
    onCommit: () => store.sealHistory(),
  });

  const section = createSection('Frame', [
    h('div', { class: 'field' }, [aspect.el]),
    padding.el,
    radius.el,
    shadow.el,
  ]);

  store.subscribe((state, prev) => {
    if (state.recipe.frame === prev.recipe.frame) return;
    const next = state.recipe.frame;
    aspect.set(next.aspect);
    padding.set(next.padding);
    radius.set(next.radius);
    shadow.set(next.shadow);
  });

  return section.el;
}
