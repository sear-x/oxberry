import { DEFAULT_NAME, extensionFor, LIMITS } from '../../core';
import { exportButtonLabel } from '../io/exporter';
import { renameShot } from '../state/actions';
import type { Store, Tool } from '../state/store';
import { createButton, setButtonLabel } from './controls/button';
import { createSegmented } from './controls/segmented';
import { h } from './dom';
import { icon } from './icons';

export interface TopBarHandlers {
  /** Opens the file picker for the main screenshot. */
  onOpen(): void;
  /** Empties the stage to start a new shot. */
  onClear(): void;
  onFit(): void;
  onCopy(): void;
  onExport(): void;
}

/** 44px top bar: mark, open / clear and the shot name, tools in the centre, recipe / copy / export on the right. */
export function createTopBar(store: Store, handlers: TopBarHandlers): HTMLElement {
  // Left: mark and editable shot name with a muted extension.
  const nameInput = h('input', {
    class: 'shot-name__input',
    type: 'text',
    // A text input is about 20 characters wide by default; without this it would
    // hold its grid cell open and leave a gap before the extension.
    size: 1,
    spellcheck: 'false',
    autocomplete: 'off',
    maxlength: LIMITS.nameLength,
    'aria-label': 'Shot name',
  });
  const extension = h('span', { class: 'shot-name__ext' });
  // A hidden copy of the name sets the field's width, so the extension hugs the text.
  const sizer = h('span', { class: 'shot-name__sizer', 'aria-hidden': 'true' });
  const field = h('span', { class: 'shot-name__field' }, [sizer, nameInput]);
  const syncWidth = () => {
    sizer.textContent = nameInput.value;
  };
  nameInput.addEventListener('input', () => {
    syncWidth();
    renameShot(store, nameInput.value);
  });
  nameInput.addEventListener('focus', () => nameInput.select());
  nameInput.addEventListener('blur', () => {
    if (nameInput.value.trim() === '') renameShot(store, DEFAULT_NAME);
  });
  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === 'Escape') nameInput.blur();
  });

  const mark = h('span', { class: 'topbar__mark', title: 'Oxberry' }, [icon('mark', 20)]);
  // Always visible, so a new main screenshot is one click away at any time.
  const open = createButton({
    label: 'Open',
    icon: 'open',
    title: 'Open a screenshot (Ctrl+O)',
    onClick: handlers.onOpen,
  });
  const clear = createButton({
    label: 'Clear the shot and start fresh',
    icon: 'trash',
    iconOnly: true,
    onClick: handlers.onClear,
  });
  const left = h('div', { class: 'topbar__left' }, [
    mark,
    open,
    clear,
    h('span', { class: 'topbar__divider' }),
    h('label', { class: 'shot-name', title: 'Shot name, used for the exported file' }, [field, extension]),
  ]);

  // Centre: tools.
  const tools = createSegmented<Tool>({
    label: 'Tool',
    className: 'segmented--tools',
    value: store.state.tool,
    options: [
      { value: 'select', label: 'Select', icon: 'select', kbd: 'V', title: 'Select and move blur boxes, drag to pan (V)' },
      { value: 'blur', label: 'Blur', icon: 'blur', kbd: 'B', title: 'Drag over sensitive text to blur it (B)' },
      { value: 'callout', label: 'Callout', icon: 'pin', kbd: 'C', title: 'Click to drop a numbered pin (C)' },
      { value: 'arrow', label: 'Arrow', icon: 'arrow', kbd: 'A', title: 'Drag to draw an arrow (A)' },
      { value: 'text', label: 'Text', icon: 'text', kbd: 'T', title: 'Click to drop a text label (T)' },
      {
        value: 'spotlight',
        label: 'Spotlight',
        icon: 'spotlight',
        kbd: 'H',
        title: 'Drag over what matters; everything else is dimmed (H)',
      },
    ],
    onChange: (tool) => store.set({ tool }),
  });
  const fit = createButton({
    label: 'Fit',
    icon: 'fit',
    title: 'Fit the whole shot in view',
    onClick: handlers.onFit,
  });
  const center = h('div', { class: 'topbar__center' }, [tools.el, fit]);

  // Right: history, recipe drawer, copy, export.
  const undo = createButton({
    label: 'Undo',
    icon: 'undo',
    iconOnly: true,
    title: 'Undo (Ctrl+Z)',
    onClick: () => store.undo(),
  });
  const redo = createButton({
    label: 'Redo',
    icon: 'redo',
    iconOnly: true,
    title: 'Redo (Ctrl+Y)',
    onClick: () => store.redo(),
  });

  const recipe = createButton({
    label: 'Recipe JSON',
    icon: 'braces',
    title: 'View, import or export this shot as a recipe',
    onClick: () => store.set({ drawerOpen: !store.state.drawerOpen }),
  });
  const copy = createButton({
    label: 'Copy',
    icon: 'copy',
    title: 'Copy the finished shot to the clipboard as PNG',
    onClick: handlers.onCopy,
  });
  const exportButton = createButton({
    label: exportButtonLabel(store.state.recipe.output.format),
    icon: 'download',
    variant: 'primary',
    title: 'Save the finished shot to your Downloads folder',
    onClick: handlers.onExport,
  });

  const right = h('div', { class: 'topbar__right' }, [
    undo,
    redo,
    h('span', { class: 'topbar__divider' }),
    recipe,
    copy,
    exportButton,
  ]);

  const update = () => {
    const state = store.state;
    const hasImage = state.image !== null;
    if (document.activeElement !== nameInput && nameInput.value !== state.recipe.name) {
      nameInput.value = state.recipe.name;
    }
    syncWidth();
    extension.textContent = `.${extensionFor(state.recipe.output.format)}`;
    tools.set(state.tool);
    undo.disabled = !state.history.canUndo;
    redo.disabled = !state.history.canRedo;
    setButtonLabel(open, hasImage ? 'Replace' : 'Open');
    open.title = hasImage ? 'Replace the main screenshot (Ctrl+O)' : 'Open a screenshot (Ctrl+O)';
    clear.disabled = !hasImage;
    fit.disabled = !hasImage;
    copy.disabled = !hasImage;
    exportButton.disabled = !hasImage;
    setButtonLabel(exportButton, exportButtonLabel(state.recipe.output.format));
    recipe.setAttribute('aria-pressed', String(state.drawerOpen));
  };

  store.subscribe(update);
  update();
  return h('header', { class: 'topbar' }, [left, center, right]);
}
