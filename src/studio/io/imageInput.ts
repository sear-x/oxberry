import sampleUrl from '../assets/sample-shot.svg';
import type { LoadedImage } from '../state/store';
import { isImageFile, isJsonFile } from './files';

/**
 * Largest screenshot side the studio accepts. With maximum padding and 2x
 * output this stays inside the canvas size every major browser supports.
 */
export const MAX_SOURCE_SIDE = 7000;

export const SAMPLE_NAME = 'sample-shot.png';

function checkSize(width: number, height: number): void {
  if (width < 1 || height < 1) throw new Error('That image is empty.');
  if (width > MAX_SOURCE_SIDE || height > MAX_SOURCE_SIDE) {
    throw new Error(`That image is ${width} x ${height} px. The limit is ${MAX_SOURCE_SIDE} px per side.`);
  }
}

/** Decodes through an <img> and rasterises once to a canvas. Used for SVG and as a fallback. */
async function rasterise(url: string, name: string): Promise<LoadedImage> {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  try {
    await img.decode();
  } catch {
    throw new Error('That file could not be read as an image.');
  }
  const width = img.naturalWidth;
  const height = img.naturalHeight;
  checkSize(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser could not create a 2D canvas.');
  ctx.drawImage(img, 0, 0, width, height);
  return { drawable: canvas, width, height, name };
}

/** Decodes a pasted, dropped or picked image entirely in the browser. Nothing is uploaded. */
export async function decodeImage(blob: Blob, name: string): Promise<LoadedImage> {
  if (blob.type !== 'image/svg+xml') {
    try {
      const bitmap = await createImageBitmap(blob);
      checkSize(bitmap.width, bitmap.height);
      return { drawable: bitmap, width: bitmap.width, height: bitmap.height, name };
    } catch (error) {
      if (error instanceof Error && error.message.includes('limit is')) throw error;
      // Fall through to the <img> path, which supports a few more formats.
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    return await rasterise(url, name);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function loadSampleImage(): Promise<LoadedImage> {
  return rasterise(sampleUrl, SAMPLE_NAME);
}

/** How an image arrived. `slot` means it was dropped on the empty second-image slot. */
export type ImageOrigin = 'paste' | 'drop' | 'slot';

export interface ImageInputHandlers {
  onImage(blob: Blob, name: string, origin: ImageOrigin): void;
  onRecipeFile(file: File): void;
  onReject(message: string): void;
}

function hasFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

/**
 * Wires Ctrl+V paste (anywhere) and drag-and-drop (anywhere, highlighted on
 * `dropZone`). A drop on an element carrying `slotAttribute` is reported as
 * meant for the second image.
 */
export function installImageInput(
  dropZone: HTMLElement,
  slotAttribute: string,
  handlers: ImageInputHandlers,
): void {
  window.addEventListener('paste', (event) => {
    const items = Array.from(event.clipboardData?.items ?? []);
    const imageItem = items.find((item) => item.kind === 'file' && item.type.startsWith('image/'));
    const file = imageItem?.getAsFile();
    if (!file) return; // Plain text paste into a field keeps working normally.
    event.preventDefault();
    handlers.onImage(file, 'pasted-shot.png', 'paste');
  });

  let depth = 0;
  const setDropping = (on: boolean) => {
    dropZone.dataset.drop = String(on);
  };

  window.addEventListener('dragenter', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    depth += 1;
    setDropping(true);
  });

  window.addEventListener('dragover', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  });

  window.addEventListener('dragleave', (event) => {
    if (!hasFiles(event)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) setDropping(false);
  });

  window.addEventListener('drop', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    depth = 0;
    setDropping(false);
    const file = event.dataTransfer?.files[0];
    if (!file) return;
    if (isJsonFile(file)) handlers.onRecipeFile(file);
    else if (isImageFile(file)) {
      const onSlot = event.target instanceof Element && event.target.closest(`[${slotAttribute}]`) !== null;
      handlers.onImage(file, file.name, onSlot ? 'slot' : 'drop');
    }
    else handlers.onReject('Drop an image or a recipe .json file.');
  });
}
