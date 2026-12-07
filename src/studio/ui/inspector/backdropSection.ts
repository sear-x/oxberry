import { BACKDROP_PRESETS, LIMITS, normalizeHex, type Backdrop, type BackdropPreset } from '../../../core';
import { backdropGrain, setBackdrop, setBackdropGrain } from '../../state/actions';
import type { Store } from '../../state/store';
import { backdropCss } from '../backdropCss';
import { createSlider } from '../controls/slider';
import { h } from '../dom';
import { createSection } from './section';

const DEFAULT_CUSTOM_HEX = '#1c1e22';

function backdropKey(backdrop: Backdrop): string {
  if (backdrop.kind === 'preset') return `preset:${backdrop.id}`;
  return backdrop.kind;
}

export function createBackdropSection(store: Store): HTMLElement {
  let customHex = DEFAULT_CUSTOM_HEX;

  // Preset swatches plus the transparent checkerboard.
  const swatches: { key: string; button: HTMLButtonElement }[] = [];
  const swatchFor = (preset: BackdropPreset) => {
    const button = h('button', { class: 'swatch', type: 'button', title: preset.label, 'aria-label': preset.label });
    button.style.background = backdropCss(preset.paint);
    button.addEventListener('click', () => setBackdrop(store, { kind: 'preset', id: preset.id }));
    swatches.push({ key: `preset:${preset.id}`, button });
    return button;
  };
  // Rich mesh gradients first, then the quiet ones.
  const studio = h(
    'div',
    { class: 'swatches', role: 'group', 'aria-label': 'Studio backdrops' },
    BACKDROP_PRESETS.filter((preset) => preset.group === 'studio').map(swatchFor),
  );
  const grid = h(
    'div',
    { class: 'swatches', role: 'group', 'aria-label': 'Quiet backdrops' },
    BACKDROP_PRESETS.filter((preset) => preset.group === 'quiet').map(swatchFor),
  );

  const transparent = h('button', {
    class: 'swatch checker',
    type: 'button',
    title: 'Transparent',
    'aria-label': 'Transparent',
  });
  transparent.addEventListener('click', () => setBackdrop(store, { kind: 'transparent' }));
  swatches.push({ key: 'transparent', button: transparent });
  grid.append(transparent);

  // Custom colour: a colour well and an exact hex field.
  const picker = h('input', { type: 'color', 'aria-label': 'Pick a custom backdrop colour' });
  const well = h('span', { class: 'custom-color__well', title: 'Pick a custom colour' }, [picker]);
  const hexInput = h('input', {
    class: 'text-input custom-color__hex mono',
    type: 'text',
    spellcheck: 'false',
    autocomplete: 'off',
    maxlength: 7,
    'aria-label': 'Custom backdrop hex colour',
  });

  picker.addEventListener('input', () => setBackdrop(store, { kind: 'color', hex: picker.value.toLowerCase() }));
  // Clicking the well with a colour already chosen applies it straight away.
  picker.addEventListener('click', () => setBackdrop(store, { kind: 'color', hex: customHex }));

  const commitHex = () => {
    const hex = normalizeHex(hexInput.value);
    if (!hex) {
      hexInput.setAttribute('aria-invalid', 'true');
      return;
    }
    hexInput.removeAttribute('aria-invalid');
    setBackdrop(store, { kind: 'color', hex });
  };
  hexInput.addEventListener('change', commitHex);
  hexInput.addEventListener('focus', () => hexInput.select());
  hexInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      commitHex();
      hexInput.blur();
    }
    if (event.key === 'Escape') {
      hexInput.value = customHex;
      hexInput.removeAttribute('aria-invalid');
      hexInput.blur();
    }
  });
  hexInput.addEventListener('blur', () => {
    if (!normalizeHex(hexInput.value)) {
      hexInput.value = customHex;
      hexInput.removeAttribute('aria-invalid');
    }
  });

  const custom = h('div', { class: 'custom-color' }, [
    h('span', { class: 'custom-color__label', text: 'Custom' }),
    well,
    hexInput,
  ]);

  const grain = createSlider({
    label: 'Grain',
    unit: '%',
    min: LIMITS.grain.min,
    max: LIMITS.grain.max,
    value: backdropGrain(store.state.recipe.backdrop),
    title: 'Subtle film grain over the backdrop. It keeps gradients from banding.',
    onChange: (value) => setBackdropGrain(store, value),
    onCommit: () => store.sealHistory(),
  });

  const update = () => {
    const backdrop = store.state.recipe.backdrop;
    grain.set(backdropGrain(backdrop));
    grain.el.hidden = backdrop.kind === 'transparent';
    if (backdrop.kind === 'color') customHex = backdrop.hex;
    const key = backdropKey(backdrop);
    for (const swatch of swatches) swatch.button.setAttribute('aria-pressed', String(swatch.key === key));
    well.style.background = customHex;
    well.dataset.active = String(backdrop.kind === 'color');
    picker.value = customHex;
    if (document.activeElement !== hexInput) hexInput.value = customHex;
  };

  store.subscribe((state, prev) => {
    if (state.recipe.backdrop !== prev.recipe.backdrop) update();
  });
  update();

  return createSection('Backdrop', [
    h('p', { class: 'swatch-label', text: 'Studio' }),
    studio,
    h('p', { class: 'swatch-label', text: 'Quiet' }),
    grid,
    custom,
    grain.el,
  ]).el;
}
