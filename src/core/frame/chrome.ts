import { clamp, type Size } from '../geometry';
import type { FrameSettings, FrameStyle, LayoutKind } from '../recipe/schema';

/**
 * What is drawn around one screenshot card.
 *
 * - `none`: a plain rounded card.
 * - `macos` / `windows` / `browser`: an opaque window with a bar above the screenshot.
 * - `glass`: a frosted rim all round the screenshot.
 * - `phone`: a phone bezel all round the screenshot, with a camera pill.
 */
export type ChromeKind = FrameStyle | 'phone';

export interface Chrome {
  kind: ChromeKind;
  /** Space the chrome takes on each side of the screenshot, in layout units. */
  top: number;
  right: number;
  bottom: number;
  left: number;
  /** Corner radius of the screenshot itself, in layout units. */
  innerRadius: number;
  /** Corner radius of the outer edge of the chrome, in layout units. */
  outerRadius: number;
}

/** A tall screenshot is treated as a phone shot from this height-to-width ratio up. */
export const PHONE_SHAPE_RATIO = 1.6;

/**
 * Chrome sizes are shares of the screenshot's own size, so a 2880 px retina
 * grab and a 1280 px one both get a bar of the right proportion.
 */
const METRICS = {
  macosBar: { share: 0.026, min: 28, max: 80 },
  windowsBar: { share: 0.024, min: 28, max: 72 },
  browserBar: { share: 0.034, min: 36, max: 104 },
  /** Share of the shorter screenshot side. */
  glassRim: { share: 0.012, min: 6, max: 28 },
  /** Shares of the screenshot width. */
  phoneBezel: { share: 0.035, min: 6 },
  phoneScreenRadius: 0.13,
} as const;

function share(value: number, metric: { share: number; min: number; max?: number }): number {
  return Math.round(clamp(value * metric.share, metric.min, metric.max ?? Number.MAX_SAFE_INTEGER));
}

function maxRadius(size: Size): number {
  return Math.min(size.width, size.height) / 2;
}

export function isPhoneShaped(size: Size): boolean {
  return size.height >= size.width * PHONE_SHAPE_RATIO;
}

/**
 * Whether the phone bezel setting can show on the main card: only on a single,
 * phone-shaped shot. (In Desktop + Phone it goes on the phone card instead.)
 */
export function mainTakesPhoneBezel(kind: LayoutKind, source: Size): boolean {
  return kind === 'single' && isPhoneShaped(source);
}

function plain(kind: ChromeKind, radius: number): Chrome {
  return { kind, top: 0, right: 0, bottom: 0, left: 0, innerRadius: radius, outerRadius: radius };
}

function phoneChrome(size: Size): Chrome {
  const bezel = share(size.width, METRICS.phoneBezel);
  const inner = Math.min(Math.round(size.width * METRICS.phoneScreenRadius), maxRadius(size));
  return { kind: 'phone', top: bezel, right: bezel, bottom: bezel, left: bezel, innerRadius: inner, outerRadius: inner + bezel };
}

function glassChrome(size: Size, radius: number): Chrome {
  const rim = share(Math.min(size.width, size.height), METRICS.glassRim);
  return { kind: 'glass', top: rim, right: rim, bottom: rim, left: rim, innerRadius: radius, outerRadius: radius + rim };
}

/**
 * Chrome of the main card. `size` is the screenshot as placed, in layout
 * units; `kind` is the layout that is really drawn.
 */
export function mainChrome(frame: FrameSettings, size: Size, kind: LayoutKind): Chrome {
  const radius = clamp(frame.radius, 0, maxRadius(size));
  if (frame.phoneBezel && mainTakesPhoneBezel(kind, size)) return phoneChrome(size);
  switch (frame.style ?? 'none') {
    case 'macos':
      return { ...plain('macos', radius), top: share(size.width, METRICS.macosBar) };
    case 'windows':
      return { ...plain('windows', radius), top: share(size.width, METRICS.windowsBar) };
    case 'browser':
      return { ...plain('browser', radius), top: share(size.width, METRICS.browserBar) };
    case 'glass':
      return glassChrome(size, radius);
    case 'none':
      return plain('none', radius);
  }
}

/**
 * Chrome of the phone card in Desktop + Phone: a bezel when asked for, else
 * the glass rim when the frame is glass, else a plain card. Window bars are
 * for the desktop shot only.
 */
export function phoneCardChrome(frame: FrameSettings, size: Size): Chrome {
  if (frame.phoneBezel) return phoneChrome(size);
  const radius = clamp(frame.radius, 0, maxRadius(size));
  return frame.style === 'glass' ? glassChrome(size, radius) : plain('none', radius);
}

/** Size of the card including its chrome. */
/** True for chrome that is an opaque bar across the top of the window. */
export function isWindowBar(kind: ChromeKind): kind is 'macos' | 'windows' | 'browser' {
  return kind === 'macos' || kind === 'windows' || kind === 'browser';
}

export function chromeOuterSize(size: Size, chrome: Chrome): Size {
  return { width: size.width + chrome.left + chrome.right, height: size.height + chrome.top + chrome.bottom };
}
