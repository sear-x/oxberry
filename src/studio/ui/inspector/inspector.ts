import type { Store } from '../../state/store';
import { h } from '../dom';
import { createAnnotationSection } from './annotationSection';
import { createBackdropSection } from './backdropSection';
import { createBlurSection } from './blurSection';
import { createFrameSection } from './frameSection';
import { createLayoutSection, type LayoutSectionHandlers } from './layoutSection';
import { createOutputSection } from './outputSection';

export type InspectorHandlers = LayoutSectionHandlers;

/**
 * Right inspector: one quiet column, sections divided by hairlines only. The
 * editing sections scroll; Output stays pinned at the bottom so the export
 * size and format are always in view, however long the sections above grow.
 */
export function createInspector(store: Store, handlers: InspectorHandlers): HTMLElement {
  const sections = h('div', { class: 'inspector__scroll' }, [
    createLayoutSection(store, handlers),
    createFrameSection(store),
    createBackdropSection(store),
    createBlurSection(store),
    createAnnotationSection(store),
  ]);
  const pinned = h('div', { class: 'inspector__pinned' }, [createOutputSection(store)]);
  return h('aside', { class: 'inspector', 'aria-label': 'Inspector' }, [sections, pinned]);
}
