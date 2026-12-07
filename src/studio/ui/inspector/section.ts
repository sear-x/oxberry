import { h, type Child } from '../dom';
import { icon } from '../icons';

export interface Section {
  el: HTMLElement;
  /** Small muted text on the right of the heading (a count, a size). */
  meta: HTMLElement;
  /** Unfolds the section if it is folded. */
  expand(): void;
}

export interface SectionOptions {
  /**
   * Start folded on every visit, whatever was chosen last time. For sections
   * that are empty until something is drawn: they unfold themselves when
   * there is something to show (see `expand`), so a fresh session stays calm.
   */
  startCollapsed?: boolean;
}

const STORAGE_KEY = 'oxberry.inspector.collapsed';

/** Titles of the sections the user has folded away. Remembered between visits. */
function readCollapsed(): Set<string> {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');
    return new Set(Array.isArray(stored) ? stored.filter((entry): entry is string => typeof entry === 'string') : []);
  } catch {
    return new Set(); // Storage blocked or unreadable: everything starts open.
  }
}

function writeCollapsed(titles: Set<string>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...titles]));
  } catch {
    // Storage blocked: the choice simply lasts until the page is closed.
  }
}

/**
 * One inspector section: a heading that folds the section away when clicked,
 * and its content, separated from the next section by a hairline.
 */
export function createSection(title: string, children: Child[], options: SectionOptions = {}): Section {
  const meta = h('span', { class: 'insp-section__meta mono' });
  const toggle = h('button', { class: 'insp-section__toggle', type: 'button' }, [
    icon('chevron', 12),
    h('span', { class: 'kicker', text: title }),
  ]);
  const body = h('div', { class: 'insp-section__body' }, children);
  const el = h('section', { class: 'insp-section', 'aria-label': title }, [
    h('div', { class: 'insp-section__head' }, [h('h2', { class: 'insp-section__title' }, [toggle]), meta]),
    body,
  ]);

  const apply = (collapsed: boolean) => {
    el.dataset.collapsed = String(collapsed);
    body.hidden = collapsed;
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.title = collapsed ? `Show ${title}` : `Hide ${title}`;
  };

  /** Remembers the choice between visits, except for sections that always start folded. */
  const remember = (collapsed: boolean) => {
    if (options.startCollapsed) return;
    const titles = readCollapsed();
    if (collapsed) titles.add(title);
    else titles.delete(title);
    writeCollapsed(titles);
  };

  toggle.addEventListener('click', () => {
    const collapsed = el.dataset.collapsed !== 'true';
    remember(collapsed);
    apply(collapsed);
  });
  apply(options.startCollapsed ?? readCollapsed().has(title));

  return {
    el,
    meta,
    expand: () => {
      if (el.dataset.collapsed === 'true') apply(false);
    },
  };
}

/**
 * Brings a list row into view inside its bounded, scrolling list. Called only
 * when the selection moves, so it never fights the user's own scrolling.
 */
export function revealRow(row: HTMLElement | undefined): void {
  row?.scrollIntoView({ block: 'nearest' });
}

export function createRow(label: string, value: HTMLElement): HTMLElement {
  return h('div', { class: 'insp-row' }, [h('span', { class: 'insp-row__label', text: label }), value]);
}
