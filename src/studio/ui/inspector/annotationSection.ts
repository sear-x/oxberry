import {
  calloutNumber,
  DEFAULT_SPOTLIGHT_DIM,
  LIMITS,
  luminance,
  normalizeHex,
  NOTE_PALETTE,
  resolveNoteStyle,
  type Annotation,
  type AnnotationStyle,
} from '../../../core';
import {
  removeAnnotation,
  setNoteStyle,
  setSpotlightDim,
  setTextContent,
  setTextPill,
} from '../../state/actions';
import type { Store, StudioState } from '../../state/store';
import { createButton } from '../controls/button';
import { createSegmented } from '../controls/segmented';
import { createSlider } from '../controls/slider';
import { h } from '../dom';
import { icon, type IconName } from '../icons';
import { createRow, createSection, revealRow } from './section';

/** The shared annotation palette: it reads on light and dark screenshots alike. */
const COLORS: readonly { hex: string; label: string }[] = NOTE_PALETTE.map((entry) => ({
  hex: entry.color,
  label: entry.label,
}));

type PillChoice = 'none' | 'dark' | 'light';

const KIND_ICONS: Record<Annotation['kind'], IconName> = {
  callout: 'pin',
  arrow: 'arrow',
  text: 'text',
  spotlight: 'spotlight',
};

/** Colours this dark need a lighter edge to stay visible on the dark panel. */
const DARK_BELOW = 0.05;

function isDark(hex: string): boolean {
  return luminance(hex) < DARK_BELOW;
}

function selectedNote(state: StudioState): Annotation | null {
  if (state.selection?.kind !== 'annotation') return null;
  const { id } = state.selection;
  return state.recipe.annotations.find((note) => note.id === id) ?? null;
}

function noteName(notes: readonly Annotation[], note: Annotation): string {
  switch (note.kind) {
    case 'callout':
      return `Pin ${calloutNumber(notes, note.id) ?? ''}`;
    case 'arrow':
      return 'Arrow';
    case 'text':
      return 'Text';
    case 'spotlight':
      return 'Spotlight';
  }
}

function noteCoords(note: Annotation): string {
  switch (note.kind) {
    case 'arrow':
      return `${note.x2}, ${note.y2}`;
    case 'spotlight':
      return `${note.w} x ${note.h}`;
    default:
      return `${note.x}, ${note.y}`;
  }
}

/**
 * Annotations: the list of pins, arrows, text labels and spotlights, and the
 * look of one of them. With a pin or arrow selected the controls change only that one; with
 * nothing selected they set what the next new one will look like. Either way
 * the last choice is what the next new pin or arrow gets.
 */
export function createAnnotationSection(store: Store): HTMLElement {
  const hint = h('p', { class: 'insp-hint' }, [
    'Press',
    h('span', { class: 'kbd', text: 'C' }),
    'pin,',
    h('span', { class: 'kbd', text: 'A' }),
    'arrow,',
    h('span', { class: 'kbd', text: 'T' }),
    'text,',
    h('span', { class: 'kbd', text: 'H' }),
    'spotlight',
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
    title: 'Pin radius in screenshot pixels. Arrows and text scale from the same value.',
    onChange: (value) => setNoteStyle(store, targetId(), { size: value }),
    onCommit: () => store.sealHistory(),
  });
  // Text labels: the words and an optional backing.
  const textInput = h('input', {
    class: 'text-input note-text',
    type: 'text',
    spellcheck: 'false',
    autocomplete: 'off',
    maxlength: LIMITS.textLength,
    'aria-label': 'Label text',
  });
  textInput.addEventListener('input', () => {
    const id = targetId();
    if (id) setTextContent(store, id, textInput.value);
  });
  textInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === 'Escape') textInput.blur();
  });
  textInput.addEventListener('blur', () => store.sealHistory());
  const textRow = createRow('Text', textInput);

  const pill = createSegmented<PillChoice>({
    label: 'Label backing',
    value: store.state.lastTextPill ?? 'none',
    options: [
      { value: 'none', label: 'None', title: 'Bare text with a soft shadow' },
      { value: 'dark', label: 'Dark', title: 'A dark rounded backing' },
      { value: 'light', label: 'Light', title: 'A light rounded backing' },
    ],
    onChange: (value) => setTextPill(store, targetId(), value === 'none' ? null : value),
  });
  const pillRow = createRow('Backing', pill.el);

  // Spotlights share one darkness setting.
  const dim = createSlider({
    label: 'Dim',
    unit: '%',
    min: LIMITS.spotlightDim.min,
    max: LIMITS.spotlightDim.max,
    value: store.state.recipe.annotationStyle.dim ?? DEFAULT_SPOTLIGHT_DIM,
    title: 'How dark everything outside the spotlights becomes',
    onChange: (value) => setSpotlightDim(store, value),
    onCommit: () => store.sealHistory(),
  });

  const styleTitle = h('p', { class: 'item-detail__title' });
  const style = h('div', { class: 'item-detail' }, [styleTitle, textRow, pillRow, colors, size.el, dim.el]);

  const section = createSection('Annotations', [hint, list, style], { startCollapsed: true });

  const rows = new Map<string, { row: HTMLElement; name: HTMLElement; coords: HTMLElement; dot: HTMLElement }>();
  let signature = '';
  let revealedId: string | null = null;
  let shownCount = 0;

  const rebuild = (notes: readonly Annotation[]) => {
    rows.clear();
    list.replaceChildren();
    for (const note of notes) {
      const dot = h('span', { class: 'item-row__dot' });
      const name = h('span', { class: 'item-row__name' });
      const coords = h('span', { class: 'item-row__dims mono' });
      const main = h('button', { class: 'item-row__main', type: 'button', title: 'Select this annotation' }, [
        icon(KIND_ICONS[note.kind], 14),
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
      entry.dot.hidden = note.kind === 'spotlight';
      entry.dot.style.background = look.color;
      entry.dot.dataset.dark = String(isDark(look.color));
      entry.dot.title = `${name}: ${look.color}, size ${look.size}`;
      entry.row.dataset.selected = String(note.id === selected?.id);
    }

    // The controls are worth their space once there is something to style:
    // an annotation, or a tool that is about to make one.
    const placing = ['callout', 'arrow', 'text', 'spotlight'].includes(state.tool);
    hint.hidden = notes.length > 0;
    list.hidden = notes.length === 0;
    style.hidden = notes.length === 0 && !placing;
    section.meta.textContent = notes.length > 0 ? String(notes.length) : '';

    // The section starts folded. It opens by itself when an annotation is
    // added or picked, and only then, so folding it by hand sticks while you work.
    const selectedId = selected?.id ?? null;
    if (notes.length > shownCount || (selectedId !== null && selectedId !== revealedId)) section.expand();
    shownCount = notes.length;

    // An annotation picked on the stage may be scrolled out of the bounded list.
    if (selectedId !== revealedId) {
      revealedId = selectedId;
      if (selectedId) revealRow(rows.get(selectedId)?.row);
    }

    // Which controls apply: those of the selected annotation, else of the tool in hand.
    const kind = selected?.kind ?? (state.tool === 'text' || state.tool === 'spotlight' ? state.tool : null);
    const isSpot = kind === 'spotlight';
    const isText = kind === 'text';
    colors.hidden = isSpot;
    size.el.hidden = isSpot;
    dim.el.hidden = !isSpot;
    textRow.hidden = !(selected?.kind === 'text');
    pillRow.hidden = !isText;
    dim.set(fallback.dim ?? DEFAULT_SPOTLIGHT_DIM);
    if (selected?.kind === 'text' && document.activeElement !== textInput) textInput.value = selected.text;
    pill.set(selected?.kind === 'text' ? (selected.pill ?? 'none') : (state.lastTextPill ?? 'none'));

    const shown: AnnotationStyle = selected ? resolveNoteStyle(selected, fallback) : state.lastNoteStyle;
    styleTitle.textContent = selected
      ? isSpot
        ? 'All spotlights'
        : `${noteName(notes, selected)} only`
      : isSpot
        ? 'All spotlights'
        : isText
          ? 'Next label'
          : 'Next pin or arrow';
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
      state.lastTextPill !== prev.lastTextPill ||
      state.selection !== prev.selection ||
      state.tool !== prev.tool
    ) {
      update();
    }
  });
  update();

  return section.el;
}
