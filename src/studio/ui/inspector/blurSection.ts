import { LIMITS, type BlurRegion, type LayoutKind } from '../../../core';
import { removeBlur, setBlurStrength } from '../../state/actions';
import type { Store, StudioState } from '../../state/store';
import { createButton } from '../controls/button';
import { createSlider } from '../controls/slider';
import { h } from '../dom';
import { icon } from '../icons';
import { createSection } from './section';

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
    'and drag over sensitive text',
  ]);
  const list = h('div', { class: 'item-list' });

  // Detail for the selected box: strength and exact position.
  const strength = createSlider({
    label: 'Strength',
    unit: 'px',
    min: LIMITS.blurStrength.min,
    max: LIMITS.blurStrength.max,
    value: store.state.lastBlurStrength,
    title: 'Blur radius, in pixels of the screenshot the box is on',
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
  const note = h('p', {
    class: 'insp-note',
    text: 'Blur is baked into the exported pixels. The original is never saved or uploaded.',
  });
  const detail = h('div', { class: 'item-detail' }, [strength.el, xywh, note]);

  const section = createSection('Privacy Blur', [hint, list, detail]);

  const rows = new Map<string, { row: HTMLElement; dims: HTMLElement }>();
  let signature = '';

  const rebuild = (blurs: readonly BlurRegion[], secondName: string) => {
    rows.clear();
    list.replaceChildren();
    blurs.forEach((blur, index) => {
      const dims = h('span', { class: 'item-row__dims mono' });
      // Says which screenshot the box hides when it is not the main one.
      const where = blur.target === 'secondary' ? h('span', { class: 'item-row__tag', text: secondName }) : null;
      const main = h('button', { class: 'item-row__main', type: 'button', title: 'Select this blur box' }, [
        icon('blur', 14),
        h('span', { class: 'item-row__name' }, [`Blur ${index + 1}`, where]),
        dims,
      ]);
      main.addEventListener('click', () => store.set({ selection: { kind: 'blur', id: blur.id } }));
      const remove = createButton({
        label: `Delete blur ${index + 1}`,
        icon: 'close',
        iconOnly: true,
        size: 'small',
        danger: true,
        onClick: () => removeBlur(store, blur.id),
      });
      const row = h('div', { class: 'item-row' }, [main, remove]);
      rows.set(blur.id, { row, dims });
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

    for (const blur of blurs) {
      const entry = rows.get(blur.id);
      if (!entry) continue;
      entry.dims.textContent = dimsText(blur);
      entry.row.dataset.selected = String(blur.id === selectedId);
    }

    const selected = blurs.find((blur) => blur.id === selectedId) ?? null;
    hint.hidden = blurs.length > 0;
    list.hidden = blurs.length === 0;
    detail.hidden = selected === null;
    section.meta.textContent = blurs.length > 0 ? String(blurs.length) : '';

    if (selected) {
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
