export type Child = Node | string | null | undefined | false;

export interface Attrs {
  class?: string;
  text?: string;
  [attribute: string]: string | number | boolean | undefined;
}

/** Tiny element builder: h('button', { class: 'btn', title: 'Fit' }, [icon, 'Fit']). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  children: Child[] = [],
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    if (key === 'class') el.className = String(value);
    else if (key === 'text') el.textContent = String(value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children) {
    if (child) el.append(child);
  }
  return el;
}

/** True when keystrokes belong to a text field and must not trigger shortcuts. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) {
    return !['range', 'checkbox', 'radio', 'button', 'color', 'file'].includes(target.type);
  }
  return false;
}

export interface DragCallbacks {
  /** Total movement since the drag started, in CSS pixels. */
  onMove(dx: number, dy: number, event: PointerEvent): void;
  onEnd?(moved: boolean): void;
}

/** Follows one pointer from pointerdown until release, using pointer capture. */
export function trackDrag(start: PointerEvent, target: HTMLElement, callbacks: DragCallbacks): void {
  const { pointerId, clientX: startX, clientY: startY } = start;
  let moved = false;

  const move = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (!moved && Math.hypot(dx, dy) < 3) return;
    moved = true;
    callbacks.onMove(dx, dy, event);
  };

  const end = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    target.removeEventListener('pointermove', move);
    target.removeEventListener('pointerup', end);
    target.removeEventListener('pointercancel', end);
    if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId);
    callbacks.onEnd?.(moved);
  };

  target.setPointerCapture(pointerId);
  target.addEventListener('pointermove', move);
  target.addEventListener('pointerup', end);
  target.addEventListener('pointercancel', end);
}
