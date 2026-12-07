import { LIMITS, type BlurMode, type BlurRegion, type LayoutKind } from '../../../core';
import { removeBlur, setBlurMode, setBlurStrength } from '../../state/actions';
import type { Store, StudioState } from '../../state/store';
import { createButton } from '../controls/button';
import { createSegmented } from '../controls/segmented';
import { createSlider } from '../controls/slider';
import { h } from '../dom';
import { icon } from '../icons';
import { createSection, revealRow } from './section';

const MODES: readonly { value: BlurMode; label: string; title: string; name: string; note: string }[] = [
  {
    value: 'blur',
    label: 'Blur',
    title: 'A soft blur',
    name: 'Blur',
    note: 'Blur is baked into the exported pixels. The original is never saved or uploaded.',
  },
  {
    value: 'pixelate',
    label: 'Pixelate',
    title: 'Mosaic blocks',
    name: 'Pixelate',
    note: 'Mosaic blocks are baked into the exported pixels. Use big blocks, or Solid, for short secrets.',
  },
  {
    value: 'solid',
    label: 'Solid',
    title: 'An opaque bar. Nothing under it can be recovered.',
    name: 'Solid',
    note: 'A solid bar replaces the pixels completely. Nothing under it can be recovered.',
  },
];

function modeOf(blur: BlurRegion): (typeof MODES)[number] {
  return MODES.find((mode) => mode.value === (blur.mode ?? 'blur')) ?? MODES[0]!;
}

/** What the second screenshot is called in each layout, for boxes that hide part of it. */
const SECOND_IMAGE_NAMES: Record<LayoutKind, string> = {
  single: 'Second image',
  'desktop-phone': 'Phone',
  'before-after': 'After',
};

function dimsText(blur: BlurRegion): string {
  return `${Math.round(blur.w)} x ${Math.round(blur.h)}`;
}

function selectedBlurId(state: StudioState): string | null {
  return state.selection?.kind === 'blur' ? state.selection.id : null;
}

export function createBlurSection(store: Store): HTMLElement {
  const hint = h('p', { class: 'insp-hint' }, [
    'Press',
    h('span', { class: 'kbd', text: 'B' }),
    'and drag over sensitive text. Blur, pixelate or black it out.',
  ]);
  const list = h('div', { class: 'item-list' });

  // Detail for the selected box: how it hides, how strongly, and its exact position.
  const mode = createSegmented<BlurMode>({
    label: 'Redaction mode',
    value: store.state.lastBlurMode,
    options: MODES,
    onChange: (value) => {
      const id = selectedBlurId(store.state);
      const current = store.state.recipe.blurs.find((blur) => blur.id === id);
      if (id && current && (current.mode ?? 'blur') !== value) setBlurMode(store, id, value);
    },
  });
  const strength = createSlider({
    label: 'Strength',
    unit: 'px',
    min: LIMITS.blurStrength.min,
    max: LIMITS.blurStrength.max,
    value: store.state.lastBlurStrength,
    title: 'Blur radius, or mosaic block size, in pixels of the screenshot the box is on',
    onChange: (value) => {
      const id = selectedBlurId(store.state);
      if (id) setBlurStrength(store, id, value);
    },
    onCommit: () => store.sealHistory(),
  });
  const cells = (['X', 'Y', 'W', 'H'] as const).map((label) => {
    const value = h('b', { class: 'mono' });
    return { label, value, el: h('div', { class: 'xywh__cell mono' }, [h('span', { text: label }), value]) };
  });
  const xywh = h('div', { class: 'xywh', title: 'Position and size in screenshot pixels' }, cells.map((cell) => cell.el));
  const note = h('p', { class: 'insp-note' });
  const detail = h('div', { class: 'item-detail' }, [h('div', { class: 'field' }, [mode.el]), strength.el, xywh, note]);

  const section = createSection('Privacy Blur', [hint, list, detail], { startCollapsed: true });

  const rows = new Map<string, { row: HTMLElement; dims: HTMLElement; name: HTMLElement }>();
  let signature = '';
  let revealedId: string | null = null;
  let shownCount = 0;

  const rebuild = (blurs: readonly BlurRegion[], secondName: string) => {
    rows.clear();
    list.replaceChildren();
    blurs.forEach((blur, index) => {
      const dims = h('span', { class: 'item-row__dims mono' });
      // Says which screenshot the box hides when it is not the main one.
      const where = blur.target === 'secondary' ? h('span', { class: 'item-row__tag', text: secondName }) : null;
      const name = h('span', { text: `${modeOf(blur).name} ${index + 1}` });
      const main = h('button', { class: 'item-row__main', type: 'button', title: 'Select this redaction box' }, [
        icon('blur', 14),
        h('span', { class: 'item-row__name' }, [name, where]),
        dims,
      ]);
      main.addEventListener('click', () => store.set({ selection: { kind: 'blur', id: blur.id } }));
      const remove = createButton({
        label: `Delete redaction box ${index + 1}`,
        icon: 'close',
        iconOnly: true,
        size: 'small',
        danger: true,
        onClick: () => removeBlur(store, blur.id),
      });
      const row = h('div', { class: 'item-row' }, [main, remove]);
      rows.set(blur.id, { row, dims, name });
      list.append(row);
    });
  };

  const update = () => {
    const state = store.state;
    const blurs = state.recipe.blurs;
    const selectedId = selectedBlurId(state);

    // Rebuild rows only when the set of boxes changes, so dragging a slider
    // or a box never recreates the element under the pointer.
    const secondName = SECOND_IMAGE_NAMES[state.recipe.layout.kind];
    const nextSignature = `${secondName}/${blurs.map((blur) => `${blur.id}:${blur.target ?? ''}`).join('|')}`;
    if (nextSignature !== signature) {
      signature = nextSignature;
      rebuild(blurs, secondName);
    }

    blurs.forEach((blur, index) => {
      const entry = rows.get(blur.id);
      if (!entry) return;
      entry.name.textContent = `${modeOf(blur).name} ${index + 1}`;
      entry.dims.textContent = dimsText(blur);
      entry.row.dataset.selected = String(blur.id === selectedId);
    });

    const selected = blurs.find((blur) => blur.id === selectedId) ?? null;
    hint.hidden = blurs.length > 0;
    list.hidden = blurs.length === 0;
    detail.hidden = selected === null;
    section.meta.textContent = blurs.length > 0 ? String(blurs.length) : '';

    // The section starts folded. It opens by itself when a box is drawn or
    // picked, and only then, so folding it by hand sticks while you work.
    if (blurs.length > shownCount || (selectedId !== null && selectedId !== revealedId)) section.expand();
    shownCount = blurs.length;

    // A box picked on the stage may be scrolled out of the bounded list.
    if (selectedId !== revealedId) {
      revealedId = selectedId;
      if (selectedId) revealRow(rows.get(selectedId)?.row);
    }

    if (selected) {
      const how = modeOf(selected);
      mode.set(how.value);
      note.textContent = how.note;
      strength.el.hidden = how.value === 'solid';
      strength.set(selected.strength);
      const values = [selected.x, selected.y, selected.w, selected.h];
      cells.forEach((cell, index) => {
        cell.value.textContent = String(Math.round(values[index] ?? 0));
      });
    }
  };

  store.subscribe((state, prev) => {
    if (
      state.recipe.blurs !== prev.recipe.blurs ||
      state.recipe.layout.kind !== prev.recipe.layout.kind ||
      state.selection !== prev.selection
    ) {
      update();
    }
  });
  update();

  return section.el;
}
