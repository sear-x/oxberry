import '@fontsource-variable/plus-jakarta-sans/index.css';
import '@fontsource-variable/jetbrains-mono/index.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/controls.css';
import './styles/shell.css';

import { Exporter } from './io/exporter';
import { isImageFile, pickFile } from './io/files';
import { decodeImage, installImageInput, loadSampleImage, type ImageOrigin } from './io/imageInput';
import { labelFont } from '../core';
import { Compositor } from './render/compositor';
import { clearShot, hasEdits, loadImage, loadSecondary } from './state/actions';
import { Store, type LoadedImage } from './state/store';
import { h } from './ui/dom';
import { createInspector } from './ui/inspector/inspector';
import { createRecipeDrawer } from './ui/recipeDrawer';
import { installShortcuts } from './ui/shortcuts';
import { SECONDARY_SLOT_ATTR } from './ui/stage/secondarySlot';
import { Stage } from './ui/stage/stage';
import { createToaster } from './ui/toast';
import { createTopBar } from './ui/topBar';

function boot(root: HTMLElement): void {
  const store = new Store();
  const compositor = new Compositor();
  const toast = createToaster();
  const exporter = new Exporter(store, compositor, toast);

  const fail = (error: unknown) =>
    toast.show(error instanceof Error ? error.message : 'That image could not be loaded.', 'error');

  /** Shared path for every way the main image can arrive. `rename` follows the file name. */
  const open = async (load: Promise<LoadedImage>, rename: boolean) => {
    try {
      loadImage(store, await load, { rename });
    } catch (error) {
      fail(error);
    }
  };

  /** Shared path for the second image of a multi-shot layout. */
  const openSecondary = async (load: Promise<LoadedImage>) => {
    try {
      loadSecondary(store, await load);
      toast.show('Added as the second image', 'ok');
    } catch (error) {
      fail(error);
    }
  };

  /** True while a multi-shot layout is waiting for its second image. */
  const secondSlotIsEmpty = () => {
    const { image, secondaryImage, recipe } = store.state;
    return image !== null && secondaryImage === null && recipe.layout.kind !== 'single';
  };

  const pickImage = async (): Promise<File | null> => {
    const file = await pickFile('image/*');
    if (file && !isImageFile(file)) {
      toast.show('Choose an image file.', 'error');
      return null;
    }
    return file;
  };

  const chooseImage = async () => {
    const file = await pickImage();
    if (file) await open(decodeImage(file, file.name), true);
  };

  const chooseSecondary = async () => {
    if (!store.state.image) return;
    const file = await pickImage();
    if (file) await openSecondary(decodeImage(file, file.name));
  };

  /**
   * Routes a pasted or dropped image. It replaces the main screenshot, except
   * when it clearly belongs in the second slot: dropped on that slot, or
   * pasted while that slot is the one thing still missing.
   */
  const receiveImage = (blob: Blob, name: string, origin: ImageOrigin) => {
    const forSlot = origin === 'slot' || (origin === 'paste' && secondSlotIsEmpty());
    if (forSlot && store.state.image) {
      void openSecondary(decodeImage(blob, origin === 'paste' ? 'pasted-second-shot.png' : name));
    } else {
      void open(decodeImage(blob, name), origin !== 'paste');
    }
  };

  const stage = new Stage(store, compositor, {
    onChooseImage: () => void chooseImage(),
    onLoadSample: () => void open(loadSampleImage(), true),
    onChooseSecondary: () => void chooseSecondary(),
  });
  const drawer = createRecipeDrawer(store, toast);
  /** Back to the empty stage. Asks first only when there is editing work to lose. */
  const clear = () => {
    const state = store.state;
    if (!state.image) return;
    const question = 'Clear this shot? Its redaction boxes and annotations will be removed. This cannot be undone.';
    if (hasEdits(state) && !window.confirm(question)) return;
    clearShot(store);
    toast.show('Cleared. Your layout, frame and backdrop are kept.', 'ok');
  };

  const topBar = createTopBar(store, {
    onOpen: () => void chooseImage(),
    onClear: clear,
    onFit: () => stage.fit(),
    onCopy: () => void exporter.copyPng(),
    onExport: () => void exporter.exportImage(),
  });
  const inspector = createInspector(store, {
    onChooseImage: () => void chooseImage(),
    onChooseSecondary: () => void chooseSecondary(),
  });

  stage.el.append(toast.el);
  const workspace = h('div', { class: 'workspace' }, [stage.el, inspector, drawer.el]);
  root.append(h('div', { class: 'app' }, [topBar, workspace]));

  // Labels are drawn on the canvas with the UI font. A canvas does not wait
  // for web fonts, so paint again once the font is really there.
  void document.fonts.load(labelFont(16)).then(() => {
    compositor.invalidate();
    stage.redraw();
  });

  installShortcuts(store, { onOpenImage: () => void chooseImage() });
  installImageInput(stage.el, SECONDARY_SLOT_ATTR, {
    onImage: receiveImage,
    onRecipeFile: (file) => void drawer.importFile(file),
    onReject: (message) => toast.show(message, 'error'),
  });
}

const root = document.getElementById('app');
if (root) boot(root);
