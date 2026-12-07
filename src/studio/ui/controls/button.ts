import { h } from '../dom';
import { icon, type IconName } from '../icons';

export interface ButtonOptions {
  label: string;
  icon?: IconName;
  /** Show only the icon; the label becomes the accessible name and tooltip. */
  iconOnly?: boolean;
  variant?: 'ghost' | 'outline' | 'primary';
  size?: 'normal' | 'small';
  danger?: boolean;
  title?: string;
  kbd?: string;
  onClick(): void;
}

export function createButton(options: ButtonOptions): HTMLButtonElement {
  const classes = ['btn'];
  if (options.variant === 'outline') classes.push('btn--outline');
  if (options.variant === 'primary') classes.push('btn--primary');
  if (options.iconOnly) classes.push('btn--icon');
  if (options.size === 'small') classes.push('btn--small');
  if (options.danger) classes.push('btn--danger');

  const button = h('button', {
    class: classes.join(' '),
    type: 'button',
    title: options.title ?? (options.iconOnly ? options.label : undefined),
    'aria-label': options.iconOnly ? options.label : undefined,
  });
  if (options.icon) button.append(icon(options.icon, options.size === 'small' ? 14 : 16));
  if (!options.iconOnly) button.append(h('span', { class: 'btn__label', text: options.label }));
  if (options.kbd) button.append(h('span', { class: 'kbd', text: options.kbd }));
  button.addEventListener('click', options.onClick);
  return button;
}

export function setButtonLabel(button: HTMLButtonElement, label: string): void {
  const span = button.querySelector('.btn__label');
  if (span) span.textContent = label;
}
