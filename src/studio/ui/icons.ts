/**
 * Every glyph in the app is an inline SVG drawn on a 16px grid with a 1.5px
 * stroke. No emoji and no Unicode arrow or symbol characters are used anywhere.
 */

const DOT = (cx: number, cy: number) => `<circle cx="${cx}" cy="${cy}" r="0.9" fill="currentColor" stroke="none"/>`;

const ICONS = {
  mark:
    '<rect x="1.75" y="1.75" width="12.5" height="12.5" rx="4"/>' +
    '<circle class="mark-dot" cx="8" cy="8" r="2.4" fill="currentColor" stroke="none"/>',
  select: '<path d="M3.5 2.75l9.25 4.1-3.9 1.5-1.5 3.9z"/>',
  blur: '<path d="M8 2.1c2.4 2.8 4.1 4.9 4.1 7.2a4.1 4.1 0 0 1-8.2 0c0-2.3 1.7-4.4 4.1-7.2z"/>',
  pin: '<circle cx="8" cy="8" r="5.75"/><path d="M6.9 6.6L8.4 5.4v5.2"/>',
  arrow: '<path d="M3.25 12.75l9.5-9.5"/><path d="M6.75 3.25h6v6"/>',
  text: '<path d="M3.25 4.75V3.25h9.5v1.5"/><path d="M8 3.25v9.5"/><path d="M6.25 12.75h3.5"/>',
  spotlight:
    '<rect x="4.75" y="5.25" width="6.5" height="5.5" rx="1.25"/>' +
    '<path d="M2 4V2.75c0-.4.35-.75.75-.75H4"/><path d="M12 2h1.25c.4 0 .75.35.75.75V4"/>' +
    '<path d="M14 12v1.25c0 .4-.35.75-.75.75H12"/><path d="M4 14H2.75c-.4 0-.75-.35-.75-.75V12"/>',
  window: '<rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2"/><path d="M1.75 6h12.5"/>',
  devices:
    '<rect x="1.75" y="3" width="8.5" height="7" rx="1.25"/><path d="M4.25 12.75h3.5"/>' +
    '<rect x="11" y="6" width="3.5" height="7.25" rx="1"/>',
  split:
    '<rect x="1.75" y="3" width="12.5" height="10" rx="2"/><path d="M8 1.5v13"/>',
  fit:
    '<path d="M2.5 6V3.75c0-.7.55-1.25 1.25-1.25H6"/><path d="M10 2.5h2.25c.7 0 1.25.55 1.25 1.25V6"/>' +
    '<path d="M13.5 10v2.25c0 .7-.55 1.25-1.25 1.25H10"/><path d="M6 13.5H3.75c-.7 0-1.25-.55-1.25-1.25V10"/>',
  undo: '<path d="M5.5 3l-3 3 3 3"/><path d="M2.5 6h6.75a3.75 3.75 0 0 1 0 7.5H6.5"/>',
  redo: '<path d="M10.5 3l3 3-3 3"/><path d="M13.5 6H6.75a3.75 3.75 0 0 0 0 7.5H9.5"/>',
  braces:
    '<path d="M6 2.5H5.25c-.83 0-1.5.67-1.5 1.5v2.25c0 .97-.78 1.75-1.75 1.75.97 0 1.75.78 1.75 1.75V12c0 .83.67 1.5 1.5 1.5H6"/>' +
    '<path d="M10 2.5h.75c.83 0 1.5.67 1.5 1.5v2.25c0 .97.78 1.75 1.75 1.75-.97 0-1.75.78-1.75 1.75V12c0 .83-.67 1.5-1.5 1.5H10"/>',
  copy:
    '<rect x="5.5" y="5.5" width="8" height="8" rx="1.75"/>' +
    '<path d="M10.5 5.5V4.25c0-.97-.78-1.75-1.75-1.75h-4.5c-.97 0-1.75.78-1.75 1.75v4.5c0 .97.78 1.75 1.75 1.75H5.5"/>',
  download: '<path d="M8 2.5v8"/><path d="M4.75 7.5L8 10.75l3.25-3.25"/><path d="M2.75 13.5h10.5"/>',
  upload: '<path d="M8 10.75v-8"/><path d="M4.75 5.75L8 2.5l3.25 3.25"/><path d="M2.75 13.5h10.5"/>',
  open:
    '<path d="M2.25 4.5c0-.7.55-1.25 1.25-1.25h2.6l1.5 1.75h4.9c.7 0 1.25.55 1.25 1.25v5.25' +
    'c0 .7-.55 1.25-1.25 1.25h-9c-.7 0-1.25-.55-1.25-1.25z"/>',
  swap:
    '<path d="M2.75 5.5h10.5"/><path d="M10.5 2.75l2.75 2.75-2.75 2.75"/>' +
    '<path d="M13.25 10.5H2.75"/><path d="M5.5 7.75L2.75 10.5l2.75 2.75"/>',
  chevron: '<path d="M4.25 6.25L8 10l3.75-3.75"/>',
  minus: '<path d="M3.75 8h8.5"/>',
  plus: '<path d="M3.75 8h8.5"/><path d="M8 3.75v8.5"/>',
  close: '<path d="M4 4l8 8"/><path d="M12 4l-8 8"/>',
  trash:
    '<path d="M2.75 4.5h10.5"/><path d="M6.25 4.5V3.25c0-.4.35-.75.75-.75h2c.4 0 .75.35.75.75V4.5"/>' +
    '<path d="M4.25 4.5l.55 7.6c.05.8.7 1.4 1.5 1.4h3.4c.8 0 1.45-.6 1.5-1.4l.55-7.6"/>',
  grid: [4, 8, 12].map((y) => [4, 8, 12].map((x) => DOT(x, y)).join('')).join(''),
  image:
    '<rect x="2.25" y="3" width="11.5" height="10" rx="2"/><circle cx="5.9" cy="6.4" r="1"/>' +
    '<path d="M2.6 11.2l3.1-2.9 2.4 2 2.1-1.8 3.2 2.9"/>',
  layers: '<path d="M8 2.5l5.5 2.9L8 8.3 2.5 5.4z"/><path d="M2.5 8.4L8 11.3l5.5-2.9"/><path d="M2.5 11.1L8 14l5.5-2.9"/>',
  check: '<path d="M3.25 8.5l3 3 6.5-7"/>',
  alert: '<circle cx="8" cy="8" r="5.75"/><path d="M8 5v3.5"/><circle cx="8" cy="10.9" r="0.5" fill="currentColor"/>',
} as const;

export type IconName = keyof typeof ICONS;

const SVG_NS = 'http://www.w3.org/2000/svg';

export function icon(name: IconName, size = 16): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  // Static, app-authored markup only. Never user input.
  svg.innerHTML = ICONS[name];
  return svg;
}
