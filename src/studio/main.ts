import '@fontsource-variable/plus-jakarta-sans/index.css';
import '@fontsource-variable/jetbrains-mono/index.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/controls.css';
import './styles/shell.css';

import { Exporter } from './io/exporter';
import { isImageFile, pickFile } from './io/files';
import { decodeImage, installImageInput, loadSampleImage } from './io/imageInput';
import { Compositor } from './render/compositor';
import { loadImage } from './state/actions';
import { Store, type LoadedImage } from './state/store';
import { h } from './ui/dom';
import { createInspector } from './ui/inspector/inspector';
import { createRecipeDrawer } from './ui/recipeDrawer';
import { installShortcuts } from './ui/shortcuts';
import { Stage } from './ui/stage/stage';
import { createToaster } from './ui/toast';
import { createTopBar } from './ui/topBar';

function boot(root: HTMLElement): void {
  const store = new Store();
  const compositor = new Compositor();
  const toast = createToaster();
  const exporter = new Exporter(store, compositor, toast);

  /** Shared path for every way an image can arrive. `rename` follows the file name. */
  const open = async (load: Promise<LoadedImage>, rename: boolean) => {
    try {
      loadImage(store, await load, { rename });
    } catch (error) {
      toast.show(error instanceof Error ? error.message : 'That image could not be loaded.', 'error');
    }
  };

  const chooseImage = async () => {
    const file = await pickFile('image/*');
    if (!file) return;
    if (!isImageFile(file)) {
      toast.show('Choose an image file.', 'error');
      return;
    }
    await open(decodeImage(file, file.name), true);
  };

  const stage = new Stage(store, compositor, {
    onChooseImage: () => void chooseImage(),
    onLoadSample: () => void open(loadSampleImage(), true),
  });
  const drawer = createRecipeDrawer(store, toast);
  const topBar = createTopBar(store, {
    onFit: () => stage.fit(),
    onCopy: () => void exporter.copyPng(),
    onExport: () => void exporter.exportImage(),
  });

  stage.el.append(toast.el);
  const workspace = h('div', { class: 'workspace' }, [stage.el, createInspector(store), drawer.el]);
  root.append(h('div', { class: 'app' }, [topBar, workspace]));

  installShortcuts(store);
  installImageInput(stage.el, {
    onImage: (blob, name, fromFile) => void open(decodeImage(blob, name), fromFile),
    onRecipeFile: (file) => void drawer.importFile(file),
    onReject: (message) => toast.show(message, 'error'),
  });
}

const root = document.getElementById('app');
if (root) boot(root);
