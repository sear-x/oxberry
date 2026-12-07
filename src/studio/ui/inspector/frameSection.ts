import {
  ASPECT_PRESETS,
  isPhoneShaped,
  LIMITS,
  type AspectId,
  type FrameSettings,
  type FrameStyle,
} from '../../../core';
import { setFrame } from '../../state/actions';
import type { Store, StudioState } from '../../state/store';
import { createSegmented } from '../controls/segmented';
import { createSlider } from '../controls/slider';
import { h } from '../dom';
import { createRow, createSection } from './section';

const STYLES: readonly { value: FrameStyle; label: string; title: string }[] = [
  { value: 'none', label: 'None', title: 'A plain rounded card' },
  { value: 'macos', label: 'macOS', title: 'A macOS window with a title bar and traffic lights' },
  { value: 'windows', label: 'Windows', title: 'A Windows 11 window with minimize, maximize and close' },
  { value: 'browser', label: 'Browser', title: 'A minimal browser window with an address pill' },
  { value: 'glass', label: 'Glass', title: 'A frosted glass rim around the screenshot' },
];

type Bezel = 'off' | 'on';

/** True when there is a phone-shaped card for the bezel to go on. */
function bezelApplies(state: StudioState): boolean {
  if (state.recipe.layout.kind === 'desktop-phone') return true;
  return state.recipe.layout.kind === 'single' && state.image !== null && isPhoneShaped(state.image);
}

/** Leaves a setting out of the recipe when it is at its default, so recipes stay short. */
function without<K extends keyof FrameSettings>(frame: FrameSettings, key: K): FrameSettings {
  const { [key]: _dropped, ...rest } = frame;
  return rest as FrameSettings;
}

export function createFrameSection(store: Store): HTMLElement {
  const frame = store.state.recipe.frame;

  const style = createSegmented<FrameStyle>({
    label: 'Frame style',
    columns: 5,
    value: frame.style ?? 'none',
    options: STYLES,
    onChange: (value) => {
      const current = store.state.recipe.frame;
      if ((current.style ?? 'none') === value) return;
      store.updateRecipe((recipe) => ({
        ...recipe,
        frame: value === 'none' ? without(recipe.frame, 'style') : { ...recipe.frame, style: value },
      }));
    },
  });

  const url = h('input', {
    class: 'text-input frame-url mono',
    type: 'text',
    spellcheck: 'false',
    autocomplete: 'off',
    maxlength: LIMITS.textLength,
    placeholder: 'example.com',
    'aria-label': 'Address shown in the browser bar',
  });
  url.addEventListener('input', () => {
    const text = url.value;
    store.updateRecipe(
      (recipe) => ({ ...recipe, frame: text ? { ...recipe.frame, url: text } : without(recipe.frame, 'url') }),
      { key: 'frame.url' },
    );
  });
  url.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === 'Escape') url.blur();
  });
  url.addEventListener('blur', () => store.sealHistory());
  const urlRow = createRow('Address', url);

  const bezel = createSegmented<Bezel>({
    label: 'Phone bezel',
    value: frame.phoneBezel ? 'on' : 'off',
    options: [
      { value: 'off', label: 'Off' },
      { value: 'on', label: 'On', title: 'Wrap the phone screenshot in a phone bezel' },
    ],
    onChange: (value) => {
      const on = value === 'on';
      if (Boolean(store.state.recipe.frame.phoneBezel) === on) return;
      store.updateRecipe((recipe) => ({
        ...recipe,
        frame: on ? { ...recipe.frame, phoneBezel: true } : without(recipe.frame, 'phoneBezel'),
      }));
    },
  });
  const bezelRow = createRow('Phone bezel', bezel.el);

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
    h('div', { class: 'field' }, [style.el]),
    urlRow,
    bezelRow,
    h('div', { class: 'field' }, [aspect.el]),
    padding.el,
    radius.el,
    shadow.el,
  ]);

  const update = () => {
    const state = store.state;
    const next = state.recipe.frame;
    style.set(next.style ?? 'none');
    urlRow.hidden = next.style !== 'browser';
    if (document.activeElement !== url) url.value = next.url ?? '';
    bezelRow.hidden = !bezelApplies(state);
    bezel.set(next.phoneBezel ? 'on' : 'off');
    aspect.set(next.aspect);
    padding.set(next.padding);
    radius.set(next.radius);
    shadow.set(next.shadow);
  };

  store.subscribe((state, prev) => {
    if (
      state.recipe.frame !== prev.recipe.frame ||
      state.recipe.layout.kind !== prev.recipe.layout.kind ||
      state.image !== prev.image
    ) {
      update();
    }
  });
  update();

  return section.el;
}
