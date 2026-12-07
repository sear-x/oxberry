import type { TextPill } from '../recipe/schema';
import { clearShadow, roundedRectPath } from './paths';
import type { Canvas2DLike } from './types';

/**
 * The one font the renderer writes with: the studio's UI font. The browser
 * loads it from the app bundle and the CLI registers the same file, so labels
 * are set in the same typeface everywhere.
 */
export const LABEL_FONT_FAMILY = '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';

export function labelFont(sizePx: number, weight = 600): string {
  return `${weight} ${Math.max(1, sizePx).toFixed(2)}px ${LABEL_FONT_FAMILY}`;
}

/** Proportions of a text label, as multiples of its font size. */
export const LABEL = {
  /** Font size as a multiple of the annotation size, so text reads well next to a pin of that size. */
  fontPerSize: 1.4,
  padX: 0.6,
  padY: 0.32,
  lineHeight: 1.25,
  radius: 0.5,
  shadowBlur: 0.55,
  shadowOffset: 0.12,
} as const;

const PILL_FILL: Readonly<Record<TextPill, string>> = {
  dark: 'rgba(17, 18, 22, 0.94)',
  light: 'rgba(255, 255, 255, 0.97)',
};

export interface LabelBox {
  /** Size of the whole label including its padding. */
  w: number;
  h: number;
  padX: number;
  radius: number;
}

/**
 * Size of a label for a font size. The padding is part of the box whether or
 * not a pill is drawn, so turning the pill on never moves the text.
 */
export function measureLabel(ctx: Canvas2DLike, text: string, fontPx: number): LabelBox {
  ctx.font = labelFont(fontPx);
  const padX = fontPx * LABEL.padX;
  const h = fontPx * (LABEL.lineHeight + LABEL.padY * 2);
  return {
    w: ctx.measureText(text).width + padX * 2,
    h,
    padX,
    radius: Math.min(h / 2, fontPx * LABEL.radius),
  };
}

/**
 * Draws one text label with its top-left corner at (x, y). With a pill, the
 * pill carries the soft shadow; without one the letters do, which keeps bare
 * text readable on a busy screenshot.
 */
export function drawLabel(
  ctx: Canvas2DLike,
  text: string,
  x: number,
  y: number,
  fontPx: number,
  color: string,
  pill: TextPill | undefined,
): void {
  if (text.length === 0) return;
  const box = measureLabel(ctx, text, fontPx);
  const shadow = () => {
    ctx.shadowColor = pill ? 'rgba(0, 0, 0, 0.28)' : 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = fontPx * LABEL.shadowBlur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = fontPx * LABEL.shadowOffset;
  };
  if (pill) {
    roundedRectPath(ctx, { x, y, w: box.w, h: box.h }, box.radius);
    shadow();
    ctx.fillStyle = PILL_FILL[pill];
    ctx.fill();
    clearShadow(ctx);
  } else {
    shadow();
  }
  ctx.font = labelFont(fontPx);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, x + box.padX, y + box.h / 2);
  clearShadow(ctx);
}

/** Shortens text with three dots until it fits `maxWidth` at the context's current font. */
export function fitText(ctx: Canvas2DLike, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text.length;
  while (cut > 1 && ctx.measureText(`${text.slice(0, cut)}...`).width > maxWidth) cut -= 1;
  return `${text.slice(0, cut)}...`;
}
