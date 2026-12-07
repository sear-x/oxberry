import type { Store, Tool } from '../../state/store';
import { h } from '../dom';
import { icon, type IconName } from '../icons';

interface ToolEntry {
  value: Tool;
  label: string;
  icon: IconName;
  /** The single key that picks this tool. */
  key: string;
  /** What the tool does, for screen readers. */
  hint: string;
}

const TOOLS: readonly ToolEntry[] = [
  { value: 'select', label: 'Select', icon: 'select', key: 'V', hint: 'Select and move items, drag to pan' },
  { value: 'blur', label: 'Blur', icon: 'blur', key: 'B', hint: 'Drag over sensitive text to hide it' },
  { value: 'callout', label: 'Callout', icon: 'pin', key: 'C', hint: 'Click to drop a numbered pin' },
  { value: 'arrow', label: 'Arrow', icon: 'arrow', key: 'A', hint: 'Drag to draw an arrow' },
  { value: 'text', label: 'Text', icon: 'text', key: 'T', hint: 'Click to drop a text label, or drag to size it' },
  { value: 'spotlight', label: 'Spotlight', icon: 'spotlight', key: 'H', hint: 'Drag over what matters to dim the rest' },
];

/**
 * The floating tool rail on the left edge of the stage. Icon-only, so the top
 * bar stays quiet; each tool shows its name and key in a label beside it on
 * hover or keyboard focus.
 */
export function createToolDock(store: Store): HTMLElement {
  const buttons = TOOLS.map((tool) => {
    const button = h(
      'button',
      {
        class: 'dock__tool',
        type: 'button',
        'aria-label': `${tool.label} (${tool.key}): ${tool.hint}`,
        'aria-keyshortcuts': tool.key,
        'data-tool': tool.value,
      },
      [
        icon(tool.icon, 16),
        h('span', { class: 'dock__tip', 'aria-hidden': 'true' }, [
          h('span', { text: tool.label }),
          h('span', { class: 'kbd', text: tool.key }),
        ]),
      ],
    );
    button.addEventListener('click', () => store.set({ tool: tool.value }));
    return { value: tool.value, button };
  });

  const el = h(
    'div',
    { class: 'dock', role: 'toolbar', 'aria-label': 'Tools', 'aria-orientation': 'vertical' },
    buttons.map((entry) => entry.button),
  );

  const update = () => {
    for (const entry of buttons) entry.button.setAttribute('aria-pressed', String(entry.value === store.state.tool));
  };
  store.subscribe((state, prev) => {
    if (state.tool !== prev.tool) update();
  });
  update();
  return el;
}
