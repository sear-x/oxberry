import type { Rect } from '../geometry';
import type { Canvas2DLike } from './types';

/** Starts a new path that traces a rounded rectangle. The radius is held to half the shorter side. */
export function roundedRectPath(ctx: Canvas2DLike, rect: Rect, radius: number): void {
  const r = Math.max(0, Math.min(radius, rect.w / 2, rect.h / 2));
  const right = rect.x + rect.w;
  const bottom = rect.y + rect.h;
  ctx.beginPath();
  ctx.moveTo(rect.x + r, rect.y);
  ctx.lineTo(right - r, rect.y);
  ctx.arcTo(right, rect.y, right, rect.y + r, r);
  ctx.lineTo(right, bottom - r);
  ctx.arcTo(right, bottom, right - r, bottom, r);
  ctx.lineTo(rect.x + r, bottom);
  ctx.arcTo(rect.x, bottom, rect.x, bottom - r, r);
  ctx.lineTo(rect.x, rect.y + r);
  ctx.arcTo(rect.x, rect.y, rect.x + r, rect.y, r);
  ctx.closePath();
}

/** Turns shadows off for whatever is drawn next. */
export function clearShadow(ctx: Canvas2DLike): void {
  ctx.shadowColor = 'rgba(0, 0, 0, 0)';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
}
