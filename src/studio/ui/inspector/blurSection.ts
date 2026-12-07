import { LIMITS, type BlurRegion } from '../../../core';
import { removeBlur, setBlurStrength } from '../../state/actions';
import type { Store } from '../../state/store';
import { createButton } from '../controls/button';
import { createSlider } from '../controls/slider';
import { h } from '../dom';
import { icon } from '../icons';
import { createSection } from './section';

function dimsText(blur: BlurRegion): string {
  return `${Math.round(blur.w)} x ${Math.round(blur.h)}`;
}

export function createBlurSection(store: Store): HTMLElement {
  const hint = h('p', { class: 'insp-hint' }, [
    'Press',
    h('span', { class: 'kbd', text: 'B' }),
    'and drag over sensitive text',
  ]);
  const list = h('div', { class: 'blur-list' });

  // Detail for the selected box: strength and exact position.
  const strength = createSlider({
    label: 'Strength',
    unit: 'px',
    min: LIMITS.blurStrength.min,
    max: LIMITS.blurStrength.max,
    value: store.state.lastBlurStrength,
    title: 'Blur radius in screenshot pixels',
    onChange: (value) => {
      const id = store.state.selectedBlurId;
      if (id) setBlurStrength(store, id, value);
    },
  });
  const cells = (['X', 'Y', 'W', 'H'] as const).map((label) => {
    const value = h('b', { class: 'mono' });
    value.style.fontWeight = '400';
    return { label, value, el: h('div', { class: 'xywh__cell mono' }, [h('span', { text: label }), value]) };
  });
  const xywh = h('div', { class: 'xywh', title: 'Position and size in screenshot pixels' }, cells.map((cell) => cell.el));
  const note = h('p', {
    class: 'blur-note',
    text: 'Blur is baked into the exported pixels. The original is never saved or uploaded.',
  });
  const detail = h('div', { class: 'blur-detail' }, [strength.el, xywh, note]);

  const section = createSection('Privacy Blur', [hint, list, detail]);

  const rows = new Map<string, { row: HTMLElement; dims: HTMLElement }>();
  let signature = '';

  const rebuild = (blurs: readonly BlurRegion[]) => {
    rows.clear();
    list.replaceChildren();
    blurs.forEach((blur, index) => {
      const dims = h('span', { class: 'blur-item__dims mono' });
      const main = h('button', { class: 'blur-item__main', type: 'button', title: 'Select this blur box' }, [
        icon('blur', 14),
        h('span', { class: 'blur-item__name', text: `Blur ${index + 1}` }),
        dims,
      ]);
      main.addEventListener('click', () => store.set({ selectedBlurId: blur.id }));
      const remove = createButton({
        label: `Delete blur ${index + 1}`,
        icon: 'close',
        iconOnly: true,
        size: 'small',
        danger: true,
        onClick: () => removeBlur(store, blur.id),
      });
      const row = h('div', { class: 'blur-item' }, [main, remove]);
      rows.set(blur.id, { row, dims });
      list.append(row);
    });
  };

  const update = () => {
    const { recipe, selectedBlurId } = store.state;
    const blurs = recipe.blurs;

    // Rebuild rows only when the set of boxes changes, so dragging a slider
    // or a box never recreates the element under the pointer.
    const nextSignature = blurs.map((blur) => blur.id).join('|');
    if (nextSignature !== signature) {
      signature = nextSignature;
      rebuild(blurs);
    }

    for (const blur of blurs) {
      const entry = rows.get(blur.id);
      if (!entry) continue;
      entry.dims.textContent = dimsText(blur);
      entry.row.dataset.selected = String(blur.id === selectedBlurId);
    }

    const selected = blurs.find((blur) => blur.id === selectedBlurId) ?? null;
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
    if (state.recipe.blurs !== prev.recipe.blurs || state.selectedBlurId !== prev.selectedBlurId) update();
  });
  update();

  return section.el;
}
