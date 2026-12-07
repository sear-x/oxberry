import { exportFileName, formatLabel, mimeFor, type OutputFormat } from '../../core';
import type { Compositor } from '../render/compositor';
import { pixelsChanged, type Store } from '../state/store';
import type { Toaster } from '../ui/toast';
import { downloadBlob } from './files';

const MEASURE_DELAY_MS = 250;

/** Copy, Export and the live file-size readout. All three encode the same canvas. */
export class Exporter {
  private measureTimer = 0;
  private measureRun = 0;
  /** A measurement asked for during a drag, held until the drag ends. */
  private measureHeld = false;

  constructor(
    private readonly store: Store,
    private readonly compositor: Compositor,
    private readonly toast: Toaster,
  ) {
    store.subscribe((state, prev) => {
      const released = prev.interacting && !state.interacting && this.measureHeld;
      if (released || pixelsChanged(state, prev) || state.recipe.output.format !== prev.recipe.output.format) {
        this.scheduleMeasure();
      }
    });
  }

  /** Saves the composition to the Downloads folder in the chosen format. */
  async exportImage(): Promise<void> {
    const { recipe, image, secondaryImage } = this.store.state;
    if (!image) return;
    try {
      const blob = await this.compositor.encode(recipe, image, secondaryImage, recipe.output.format);
      const actual = this.actualFormat(blob, recipe.output.format);
      const fileName = exportFileName(recipe.name, actual, recipe.output.scale);
      downloadBlob(blob, fileName);
      if (actual !== recipe.output.format) {
        this.toast.show('This browser cannot write WebP. Saved as PNG instead.', 'error');
      } else {
        this.toast.show(`Saved ${fileName}`, 'ok');
      }
    } catch (error) {
      this.toast.show(this.message(error, 'Export failed.'), 'error');
    }
  }

  /** Copies the composition to the clipboard. Always PNG: clipboards do not reliably accept WebP. */
  async copyPng(): Promise<void> {
    const { recipe, image, secondaryImage } = this.store.state;
    if (!image) return;
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
      this.toast.show('This browser cannot copy images. Use Export instead.', 'error');
      return;
    }
    try {
      // Passing the promise keeps the copy inside the click gesture in Safari.
      const png = this.compositor.encode(recipe, image, secondaryImage, 'png');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      this.toast.show('Copied PNG to clipboard', 'ok');
    } catch (error) {
      this.toast.show(this.message(error, 'Copy failed. Click the page first, then try again.'), 'error');
    }
  }

  private actualFormat(blob: Blob, wanted: OutputFormat): OutputFormat {
    return blob.type === mimeFor(wanted) ? wanted : 'png';
  }

  private message(error: unknown, fallback: string): string {
    return error instanceof Error && error.message ? error.message : fallback;
  }

  /**
   * The size readout is measured, not guessed: shortly after the last change
   * the real output is encoded and its byte length shown. Until then the old
   * number stays on screen, marked stale. Encoding needs the exact render, so
   * it never runs in the middle of a drag: it waits for the release.
   */
  private scheduleMeasure(): void {
    const { image, estimate, interacting } = this.store.state;
    window.clearTimeout(this.measureTimer);
    this.measureRun += 1;
    this.measureHeld = false;
    if (!image) {
      this.store.set({ estimate: { bytes: null, stale: false } });
      return;
    }
    if (!estimate.stale) this.store.set({ estimate: { ...estimate, stale: true } });
    if (interacting) {
      this.measureHeld = true;
      return;
    }
    const run = this.measureRun;
    this.measureTimer = window.setTimeout(() => void this.measure(run), MEASURE_DELAY_MS);
  }

  private async measure(run: number): Promise<void> {
    const { recipe, image, secondaryImage } = this.store.state;
    if (!image) return;
    try {
      const blob = await this.compositor.encode(recipe, image, secondaryImage, recipe.output.format);
      if (run !== this.measureRun) return; // Settings changed while encoding.
      this.store.set({ estimate: { bytes: blob.size, stale: false } });
    } catch {
      if (run === this.measureRun) this.store.set({ estimate: { bytes: null, stale: false } });
    }
  }
}

export function exportButtonLabel(format: OutputFormat): string {
  return `Export ${formatLabel(format)}`;
}
