import type { Store } from '../../state/store';
import { h } from '../dom';
import { createBackdropSection } from './backdropSection';
import { createBlurSection } from './blurSection';
import { createFrameSection } from './frameSection';
import { createOutputSection } from './outputSection';

/** Right inspector: one quiet scrollable column, sections divided by hairlines only. */
export function createInspector(store: Store): HTMLElement {
  return h('aside', { class: 'inspector', 'aria-label': 'Inspector' }, [
    createFrameSection(store),
    createBackdropSection(store),
    createBlurSection(store),
    createOutputSection(store),
  ]);
}
