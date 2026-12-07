import { coverCrop, LIMITS, type LayoutKind, type Size } from '../../../core';
import { removeSecondary, setLayout, swapImages } from '../../state/actions';
import { currentLayout, type Store, type StudioState } from '../../state/store';
import { createButton } from '../controls/button';
import { createSegmented } from '../controls/segmented';
import { createSlider } from '../controls/slider';
import { h } from '../dom';
import { icon } from '../icons';
import { createSection } from './section';

export interface LayoutSectionHandlers {
  /** Opens the file picker for the main screenshot. */
  onChooseImage(): void;
  /** Opens the file picker for the second image. */
  onChooseSecondary(): void;
}

interface KindCopy {
  /** Full name, shown under the switch. */
  name: string;
  about: string;
  /** What the second image is called in this layout. */
  slot: string;
}

const COPY: Record<LayoutKind, KindCopy> = {
  single: { name: 'Single', about: 'One screenshot.', slot: '' },
  'desktop-phone': {
    name: 'Desktop + Phone',
    about: 'A phone shot beside the main screenshot.',
    slot: 'Phone shot',
  },
  'before-after': {
    name: 'Before / After',
    about: 'One card split by a divider. The main screenshot is Before.',
    slot: 'After image',
  },
};

/** Below this share of its real size, small text in a screenshot starts to suffer. */
const SOFT_BELOW = 0.5;
/** A crop smaller than this is not worth mentioning. */
const CROP_WORTH_NOTING = 0.01;

/** Plain-words note when the After image has to be cropped to fill the Before card, else null. */
function cropNote(before: Size, after: Size): string | null {
  const crop = coverCrop(after, before);
  const hidden = 1 - (crop.w * crop.h) / (after.width * after.height);
  if (hidden < CROP_WORTH_NOTING) return null;
  const sides = crop.w < after.width - 0.5 ? 'left and right' : 'top and bottom';
  const percent = Math.max(1, Math.round(hidden * 100));
  return `After image cropped about ${percent}% (${sides}) to fill the card.`;
}

/** Plain-words note when the phone shot is shrunk so far that its text will be soft, else null. */
function softNote(state: StudioState): string | null {
  const layout = currentLayout(state);
  if (!layout || layout.kind !== 'desktop-phone' || !layout.secondary || !layout.secondarySource) return null;
  const shown = (layout.secondary.h * layout.scale) / layout.secondarySource.height;
  if (shown >= SOFT_BELOW) return null;
  const canGrow = state.recipe.layout.phoneScale < LIMITS.phoneScale.max;
  const fixes = [canGrow ? 'raise Phone size' : null, layout.scale < 2 ? 'export at 2x' : null].filter(Boolean);
  const advice = fixes.length > 0 ? ` Fix: ${fixes.join(' or ')}.` : '';
  return `Phone shot exported at ${Math.round(shown * 100)}% size; small text may look soft.${advice}`;
}

interface FileRow {
  el: HTMLElement;
  /** Sets the role label, e.g. "Before image". */
  setLabel(text: string): void;
  /** Shows a loaded file: its name (also the tooltip) and pixel size. */
  setFile(name: string, width: number, height: number): void;
}

/**
 * One loaded image as two calm lines: what it is and its pixel size, then the
 * file name with its actions. The name gets the full row width, so it is cut
 * short as late as possible and never competes with the size for space.
 */
function createFileRow(actions: HTMLElement[]): FileRow {
  const label = h('span', { class: 'slot-file__label' });
  const dims = h('span', { class: 'slot-file__dims mono' });
  const name = h('span', { class: 'item-row__name slot-file__name' });
  const el = h('div', { class: 'slot-file' }, [
    h('div', { class: 'slot-file__head' }, [label, dims]),
    h('div', { class: 'item-row', 'data-selected': 'true' }, [
      h('div', { class: 'item-row__main' }, [icon('image', 14), name]),
      ...actions,
    ]),
  ]);
  return {
    el,
    setLabel: (text) => {
      label.textContent = text;
    },
    setFile: (fileName, width, height) => {
      name.textContent = fileName;
      name.title = fileName;
      dims.textContent = `${width} x ${height}`;
    },
  };
}

/** Layout: single shot, Desktop + Phone, or Before / After, plus both image slots. */
export function createLayoutSection(store: Store, handlers: LayoutSectionHandlers): HTMLElement {
  const layout = store.state.recipe.layout;
  const seal = () => store.sealHistory();

  const kind = createSegmented<LayoutKind>({
    label: 'Layout',
    value: layout.kind,
    options: [
      { value: 'single', label: 'Single', icon: 'image', title: 'Single: one screenshot' },
      { value: 'desktop-phone', label: 'Phone', icon: 'devices', title: 'Desktop + Phone: side by side' },
      { value: 'before-after', label: 'Split', icon: 'split', title: 'Before / After: one card, split by a divider' },
    ],
    onChange: (value) => setLayout(store, { kind: value }),
  });
  const aboutName = h('b');
  const aboutText = h('span');
  const about = h('p', { class: 'insp-note layout-about' }, [aboutName, aboutText]);

  // Main screenshot: always one click away from being replaced.
  const replaceMain = createButton({
    label: 'Replace the main screenshot',
    icon: 'open',
    iconOnly: true,
    size: 'small',
    onClick: handlers.onChooseImage,
  });
  const mainFile = createFileRow([replaceMain]);
  mainFile.el.classList.add('layout-slot');

  // Second image: an empty dashed slot, or the loaded file with replace / remove.
  const addLabel = h('span', { class: 'slot-add__label' });
  const add = h('button', { class: 'slot-add', type: 'button' }, [icon('plus', 14), addLabel]);
  add.addEventListener('click', handlers.onChooseSecondary);
  const addHint = h('p', { class: 'insp-hint' }, ['or paste it with', h('span', { class: 'kbd', text: 'Ctrl+V' })]);

  const replace = createButton({
    label: 'Replace the second image',
    icon: 'open',
    iconOnly: true,
    size: 'small',
    onClick: handlers.onChooseSecondary,
  });
  const remove = createButton({
    label: 'Remove the second image',
    icon: 'close',
    iconOnly: true,
    size: 'small',
    danger: true,
    onClick: () => removeSecondary(store),
  });
  const file = createFileRow([replace, remove]);
  const slot = h('div', { class: 'layout-slot' }, [add, addHint, file.el]);

  const gap = createSlider({
    label: 'Gap',
    unit: 'px',
    min: LIMITS.layoutGap.min,
    max: LIMITS.layoutGap.max,
    value: layout.gap,
    title: 'Space between the two screenshots',
    onChange: (value) => setLayout(store, { gap: value }),
    onCommit: seal,
  });
  const phoneScale = createSlider({
    label: 'Phone size',
    unit: '%',
    min: LIMITS.phoneScale.min,
    max: LIMITS.phoneScale.max,
    value: layout.phoneScale,
    title: 'Phone height as a share of the main screenshot height. Above 100% the phone is the taller one.',
    onChange: (value) => setLayout(store, { phoneScale: value }),
    onCommit: seal,
  });
  const split = createSlider({
    label: 'Divider',
    unit: '%',
    min: LIMITS.split.min,
    max: LIMITS.split.max,
    value: layout.split,
    title: 'Where the card is split, from the left edge. You can also drag the divider on the stage.',
    onChange: (value) => setLayout(store, { split: value }),
    onCommit: seal,
  });
  const swap = createButton({
    label: 'Swap Before and After',
    icon: 'swap',
    variant: 'outline',
    title: 'Make the After image the Before image, and the other way round',
    onClick: () => swapImages(store),
  });
  swap.classList.add('layout-swap');
  const softText = h('p', { class: 'insp-note' });
  const cropText = h('p', { class: 'insp-note' });
  const phoneControls = h('div', { class: 'layout-controls' }, [gap.el, phoneScale.el, softText]);
  const splitControls = h('div', { class: 'layout-controls' }, [split.el, swap, cropText]);

  const update = () => {
    const state = store.state;
    const current = state.recipe.layout;
    const copy = COPY[current.kind];
    const multi = current.kind !== 'single';
    const main = state.image;
    const loaded = state.secondaryImage;

    kind.set(current.kind);
    aboutName.textContent = copy.name;
    aboutText.textContent = ` ${copy.about}`;

    mainFile.el.hidden = main === null;
    mainFile.setLabel(current.kind === 'before-after' ? 'Before image' : 'Main screenshot');
    if (main) mainFile.setFile(main.name, main.width, main.height);

    slot.hidden = !multi;
    add.hidden = loaded !== null;
    addHint.hidden = loaded !== null;
    file.el.hidden = loaded === null;
    add.disabled = main === null;
    addLabel.textContent = main === null ? 'Load the main screenshot first' : `Add ${copy.slot.toLowerCase()}`;
    file.setLabel(copy.slot);
    if (loaded) file.setFile(loaded.name, loaded.width, loaded.height);

    phoneControls.hidden = current.kind !== 'desktop-phone';
    splitControls.hidden = current.kind !== 'before-after';
    gap.set(current.gap);
    phoneScale.set(current.phoneScale);
    split.set(current.split);

    const both = main !== null && loaded !== null;
    swap.hidden = !both;
    const crop = both && current.kind === 'before-after' ? cropNote(main, loaded) : null;
    cropText.hidden = crop === null;
    cropText.textContent = crop ?? '';
    const soft = softNote(state);
    softText.hidden = soft === null;
    softText.textContent = soft ?? '';
  };

  store.subscribe((state, prev) => {
    if (
      state.recipe.layout !== prev.recipe.layout ||
      state.recipe.output.scale !== prev.recipe.output.scale ||
      state.secondaryImage !== prev.secondaryImage ||
      state.image !== prev.image
    ) {
      update();
    }
  });
  update();

  return createSection('Layout', [
    h('div', { class: 'field' }, [kind.el]),
    about,
    mainFile.el,
    slot,
    phoneControls,
    splitControls,
  ]).el;
}
