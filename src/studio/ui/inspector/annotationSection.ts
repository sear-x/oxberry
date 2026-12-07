import {
  calloutNumber,
  LIMITS,
  luminance,
  normalizeHex,
  resolveNoteStyle,
  type Annotation,
  type AnnotationStyle,
} from '../../../core';
import { removeAnnotation, setNoteStyle } from '../../state/actions';
import type { Store, StudioState } from '../../state/store';
import { createButton } from '../controls/button';
import { createSlider } from '../controls/slider';
import { h } from '../dom';
import { icon } from '../icons';
import { createSection } from './section';

/** A short, restrained set that reads on light and dark screenshots alike. */
const COLORS: readonly { hex: string; label: string }[] = [
  { hex: '#4c8dff', label: 'Blue' },
  { hex: '#e5484d', label: 'Red' },
  { hex: '#f5a524', label: 'Amber' },
  { hex: '#ffffff', label: 'White' },
  { hex: '#0e1014', label: 'Ink' },
];

/** Colours this dark need a lighter edge to stay visible on the dark panel. */
const DARK_BELOW = 0.04;

function isDark(hex: string): boolean {
  return luminance(hex) < DARK_BELOW;
}

function selectedNote(state: StudioState): Annotation | null {
  if (state.selection?.kind !== 'annotation') return null;
  const { id } = state.selection;
  return state.recipe.annotations.find((note) => note.id === id) ?? null;
}

function noteName(notes: readonly Annotation[], note: Annotation): string {
  return note.kind === 'callout' ? `Pin ${calloutNumber(notes, note.id) ?? ''}` : 'Arrow';
}

function noteCoords(note: Annotation): string {
  return note.kind === 'callout' ? `${note.x}, ${note.y}` : `${note.x2}, ${note.y2}`;
}

/**
 * Annotations: the list of pins and arrows, and the colour and size of one of
 * them. With a pin or arrow selected the controls change only that one; with
 * nothing selected they set what the next new one will look like. Either way
 * the last choice is what the next new pin or arrow gets.
 */
export function createAnnotationSection(store: Store): HTMLElement {
  const hint = h('p', { class: 'insp-hint' }, [
    'Press',
    h('span', { class: 'kbd', text: 'C' }),
    'to drop a pin,',
    h('span', { class: 'kbd', text: 'A' }),
    'to drag an arrow',
  ]);
  const list = h('div', { class: 'item-list' });

  /** The id the style controls act on: the selected annotation, or null for "the next one". */
  const targetId = () => selectedNote(store.state)?.id ?? null;

  const swatches = COLORS.map((color) => {
    const button = h('button', {
      class: 'dot-swatch',
      type: 'button',
      title: color.label,
      'aria-label': color.label,
    });
    button.style.background = color.hex;
    button.dataset.dark = String(isDark(color.hex));
    button.addEventListener('click', () => {
      setNoteStyle(store, targetId(), { color: color.hex });
      store.sealHistory();
    });
    return { hex: color.hex, button };
  });
  const picker = h('input', { type: 'color', 'aria-label': 'Pick a custom annotation colour' });
  const well = h('span', { class: 'dot-swatch dot-swatch--custom', title: 'Custom colour' }, [picker]);
  picker.addEventListener('input', () => {
    const hex = normalizeHex(picker.value);
    if (hex) setNoteStyle(store, targetId(), { color: hex });
  });
  picker.addEventListener('change', () => store.sealHistory());
  const colors = h('div', { class: 'insp-row' }, [
    h('span', { class: 'insp-row__label', text: 'Colour' }),
    h('div', { class: 'dot-swatches', role: 'group', 'aria-label': 'Annotation colour' }, [
      ...swatches.map((swatch) => swatch.button),
      well,
    ]),
  ]);

  const size = createSlider({
    label: 'Size',
    unit: 'px',
    min: LIMITS.annotationSize.min,
    max: LIMITS.annotationSize.max,
    value: store.state.lastNoteStyle.size,
    title: 'Pin radius in screenshot pixels. An arrow scales from the same value.',
    onChange: (value) => setNoteStyle(store, targetId(), { size: value }),
    onCommit: () => store.sealHistory(),
  });
  const styleTitle = h('p', { class: 'item-detail__title' });
  const style = h('div', { class: 'item-detail' }, [styleTitle, colors, size.el]);

  const section = createSection('Annotations', [hint, list, style]);

  const rows = new Map<string, { row: HTMLElement; name: HTMLElement; coords: HTMLElement; dot: HTMLElement }>();
  let signature = '';

  const rebuild = (notes: readonly Annotation[]) => {
    rows.clear();
    list.replaceChildren();
    for (const note of notes) {
      const dot = h('span', { class: 'item-row__dot' });
      const name = h('span', { class: 'item-row__name' });
      const coords = h('span', { class: 'item-row__dims mono' });
      const main = h('button', { class: 'item-row__main', type: 'button', title: 'Select this annotation' }, [
        icon(note.kind === 'callout' ? 'pin' : 'arrow', 14),
        name,
        dot,
        coords,
      ]);
      main.addEventListener('click', () => store.set({ selection: { kind: 'annotation', id: note.id } }));
      const remove = createButton({
        label: 'Delete this annotation',
        icon: 'close',
        iconOnly: true,
        size: 'small',
        danger: true,
        onClick: () => removeAnnotation(store, note.id),
      });
      const row = h('div', { class: 'item-row' }, [main, remove]);
      rows.set(note.id, { row, name, coords, dot });
      list.append(row);
    }
  };

  const update = () => {
    const state = store.state;
    const notes = state.recipe.annotations;
    const fallback = state.recipe.annotationStyle;
    const selected = selectedNote(state);

    // Rebuild rows only when the set of annotations changes, so dragging one
    // never recreates the element under the pointer.
    const nextSignature = notes.map((note) => `${note.kind}:${note.id}`).join('|');
    if (nextSignature !== signature) {
      signature = nextSignature;
      rebuild(notes);
    }

    for (const note of notes) {
      const entry = rows.get(note.id);
      if (!entry) continue;
      const name = noteName(notes, note);
      const look = resolveNoteStyle(note, fallback);
      entry.name.textContent = name;
      entry.coords.textContent = noteCoords(note);
      entry.dot.style.background = look.color;
      entry.dot.dataset.dark = String(isDark(look.color));
      entry.dot.title = `${name}: ${look.color}, size ${look.size}`;
      entry.row.dataset.selected = String(note.id === selected?.id);
    }

    // The controls are worth their space once there is something to style:
    // an annotation, or a tool that is about to make one.
    const placing = state.tool === 'callout' || state.tool === 'arrow';
    hint.hidden = notes.length > 0;
    list.hidden = notes.length === 0;
    style.hidden = notes.length === 0 && !placing;
    section.meta.textContent = notes.length > 0 ? String(notes.length) : '';

    const shown: AnnotationStyle = selected ? resolveNoteStyle(selected, fallback) : state.lastNoteStyle;
    styleTitle.textContent = selected ? `${noteName(notes, selected)} only` : 'Next pin or arrow';
    let preset = false;
    for (const swatch of swatches) {
      const active = swatch.hex === shown.color;
      preset ||= active;
      swatch.button.setAttribute('aria-pressed', String(active));
    }
    well.dataset.active = String(!preset);
    well.dataset.dark = String(!preset && isDark(shown.color));
    well.style.setProperty('--custom', shown.color);
    picker.value = shown.color;
    size.set(shown.size);
  };

  store.subscribe((state, prev) => {
    if (
      state.recipe.annotations !== prev.recipe.annotations ||
      state.recipe.annotationStyle !== prev.recipe.annotationStyle ||
      state.lastNoteStyle !== prev.lastNoteStyle ||
      state.selection !== prev.selection ||
      state.tool !== prev.tool
    ) {
      update();
    }
  });
  update();

  return section.el;
}
