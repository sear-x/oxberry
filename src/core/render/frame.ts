import { isWindowBar, type Chrome } from '../frame/chrome';
import type { Rect } from '../geometry';
import type { FrameSettings } from '../recipe/schema';
import { clearShadow, roundedRectPath } from './paths';
import { fitText, labelFont } from './text';
import type { Canvas2DLike, RenderEnv, RenderSource, ScratchSurface } from './types';

const FULL_CIRCLE = Math.PI * 2;

export interface ShadowLayer {
  blur: number;
  offsetY: number;
  color: string;
}

/**
 * Maps the 0-100 shadow setting to two real shadows in output pixels: a wide,
 * soft ambient one that lifts the card off the backdrop, then a tight contact
 * one that grounds its edges. An empty list means no shadow.
 */
export function shadowLayers(shadow: number, scale: number): ShadowLayer[] {
  if (!(shadow > 0)) return [];
  const t = Math.min(1, shadow / 100);
  return [
    {
      blur: (24 + 96 * t) * scale,
      offsetY: (10 + 38 * t) * scale,
      color: `rgba(0, 0, 0, ${(0.14 + 0.3 * t).toFixed(3)})`,
    },
    {
      blur: (3 + 9 * t) * scale,
      offsetY: (1 + 3 * t) * scale,
      color: `rgba(0, 0, 0, ${(0.14 + 0.16 * t).toFixed(3)})`,
    },
  ];
}

/** Draws a finished card once per shadow layer, or once plainly when there is no shadow. */
export function drawCardWithShadow(
  ctx: Canvas2DLike,
  card: ScratchSurface,
  x: number,
  y: number,
  layers: readonly ShadowLayer[],
): void {
  if (layers.length === 0) {
    ctx.drawImage(card.canvas, x, y);
    return;
  }
  for (const layer of layers) {
    ctx.shadowColor = layer.color;
    ctx.shadowBlur = layer.blur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = layer.offsetY;
    ctx.drawImage(card.canvas, x, y);
  }
  clearShadow(ctx);
}

interface BarTheme {
  bar: string;
  hairline: string;
  dot: string;
  field: string;
  text: string;
  /** The minimize, maximize and close marks of a Windows title bar. */
  glyph: string;
}

const BAR_THEMES: Readonly<Record<'dark' | 'light', BarTheme>> = {
  dark: {
    bar: '#25272d',
    hairline: 'rgba(0, 0, 0, 0.32)',
    dot: 'rgba(255, 255, 255, 0.17)',
    field: 'rgba(255, 255, 255, 0.07)',
    text: 'rgba(236, 238, 242, 0.74)',
    glyph: 'rgba(236, 238, 242, 0.82)',
  },
  light: {
    bar: '#f0f1f3',
    hairline: 'rgba(0, 0, 0, 0.1)',
    dot: 'rgba(0, 0, 0, 0.15)',
    field: 'rgba(0, 0, 0, 0.06)',
    text: 'rgba(22, 24, 30, 0.66)',
    glyph: 'rgba(22, 24, 30, 0.78)',
  },
};

const TRAFFIC_LIGHTS = ['#ff5f57', '#febc2e', '#28c840'] as const;

/** Proportions of a window bar, as multiples of its height. */
const BAR = {
  dotRadius: 0.17,
  dotFirst: 0.62,
  dotSpacing: 0.56,
  fieldHeight: 0.6,
  /** Widest the address pill may be, as a share of the window width. */
  fieldShare: 0.5,
  fieldFont: 0.3,
  fieldPad: 0.5,
} as const;

/**
 * Proportions of the Windows 11 caption buttons, as multiples of the bar
 * height: three wide cells at the right edge, each with a small thin glyph.
 */
const CAPTION = {
  cellWidth: 1.45,
  glyph: 0.3,
  stroke: 0.034,
} as const;

/** Proportions of a phone bezel, as multiples of the screen width. */
const PHONE = {
  cameraWidth: 0.3,
  cameraHeight: 0.085,
  cameraTop: 0.035,
  body: '#0c0d10',
  edge: 'rgba(255, 255, 255, 0.24)',
  camera: '#040405',
} as const;

/**
 * Picks a dark or a light window bar to suit the screenshot, by averaging its
 * top strip. A dark app gets a dark bar and a light page a light one, so the
 * bar reads as part of the same window.
 */
function barThemeFor(source: RenderSource, env: RenderEnv): BarTheme {
  const probe = env.createScratch(4, 4, true);
  const strip = Math.max(1, Math.round(source.height * 0.04));
  probe.ctx.drawImage(source.image, 0, 0, source.width, strip, 0, 0, 4, 4);
  const { data } = probe.ctx.getImageData(0, 0, 4, 4);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum += 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
  }
  return sum / (data.length / 4) / 255 < 0.45 ? BAR_THEMES.dark : BAR_THEMES.light;
}

function dots(ctx: Canvas2DLike, barH: number, colours: readonly string[]): number {
  colours.forEach((colour, index) => {
    ctx.beginPath();
    ctx.arc(barH * (BAR.dotFirst + BAR.dotSpacing * index), barH / 2, barH * BAR.dotRadius, 0, FULL_CIRCLE);
    ctx.fillStyle = colour;
    ctx.fill();
  });
  // Where the dots end, so the address pill can keep clear of them.
  return barH * (BAR.dotFirst + BAR.dotSpacing * (colours.length - 1) + BAR.dotRadius + 0.5);
}

/**
 * The three caption marks of a Windows 11 window, right-aligned: a minimize
 * line, a maximize square and a close cross. Thin strokes in one quiet colour,
 * with no button backgrounds, the way an idle window shows them.
 */
function captionGlyphs(ctx: Canvas2DLike, theme: BarTheme, width: number, barH: number, scale: number): void {
  const cell = barH * CAPTION.cellWidth;
  if (width < cell * 4) return; // Too narrow a window to carry them cleanly.
  const half = (barH * CAPTION.glyph) / 2;
  const cy = barH / 2;
  const centre = (fromRight: number) => width - cell * (fromRight + 0.5);

  ctx.lineWidth = Math.max(scale, barH * CAPTION.stroke);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.strokeStyle = theme.glyph;

  const close = centre(0);
  ctx.beginPath();
  ctx.moveTo(close - half, cy - half);
  ctx.lineTo(close + half, cy + half);
  ctx.moveTo(close + half, cy - half);
  ctx.lineTo(close - half, cy + half);
  ctx.stroke();

  const maximize = centre(1);
  roundedRectPath(ctx, { x: maximize - half, y: cy - half, w: half * 2, h: half * 2 }, half * 0.3);
  ctx.stroke();

  const minimize = centre(2);
  ctx.beginPath();
  ctx.moveTo(minimize - half, cy);
  ctx.lineTo(minimize + half, cy);
  ctx.stroke();
}

/** The bar across the top of a macOS, Windows or browser window, `width` x `barH` pixels at the card's origin. */
function paintBar(
  ctx: Canvas2DLike,
  kind: 'macos' | 'windows' | 'browser',
  theme: BarTheme,
  width: number,
  barH: number,
  scale: number,
  url: string,
): void {
  ctx.fillStyle = theme.bar;
  ctx.fillRect(0, 0, width, barH);

  if (kind === 'macos') {
    dots(ctx, barH, TRAFFIC_LIGHTS);
  } else if (kind === 'windows') {
    captionGlyphs(ctx, theme, width, barH, scale);
  } else {
    const clear = dots(ctx, barH, [theme.dot, theme.dot, theme.dot]);
    const fieldW = Math.min(width * BAR.fieldShare, width - clear * 2);
    const fieldH = barH * BAR.fieldHeight;
    if (fieldW > fieldH * 2) {
      const field: Rect = { x: (width - fieldW) / 2, y: (barH - fieldH) / 2, w: fieldW, h: fieldH };
      roundedRectPath(ctx, field, fieldH / 2);
      ctx.fillStyle = theme.field;
      ctx.fill();
      if (url.length > 0) {
        ctx.font = labelFont(barH * BAR.fieldFont, 500);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = theme.text;
        ctx.fillText(fitText(ctx, url, fieldW - barH * BAR.fieldPad * 2), width / 2, barH / 2);
      }
    }
  }

  const line = Math.max(1, Math.round(scale));
  ctx.fillStyle = theme.hairline;
  ctx.fillRect(0, barH - line, width, line);
}

/**
 * One screenshot as a finished card at output resolution, with its opaque
 * chrome (window bar or phone bezel) baked in. `screenW` x `screenH` is the
 * screenshot's size on the card in output pixels. `decorate` draws on top of
 * the screenshot, in screenshot pixels of the card, while its clip is active.
 *
 * A glass rim is not part of the card: it is translucent, so it is painted
 * straight onto the composition (see paintGlassRim) and the card stays the
 * bare screenshot.
 */
export function buildCard(
  source: RenderSource,
  screenW: number,
  screenH: number,
  chrome: Chrome,
  frame: FrameSettings,
  scale: number,
  env: RenderEnv,
  decorate?: (ctx: Canvas2DLike) => void,
): ScratchSurface {
  const baked = isWindowBar(chrome.kind) || chrome.kind === 'phone';
  const left = baked ? chrome.left * scale : 0;
  const top = baked ? chrome.top * scale : 0;
  const width = screenW + (baked ? (chrome.left + chrome.right) * scale : 0);
  const height = screenH + (baked ? (chrome.top + chrome.bottom) * scale : 0);
  const inner = chrome.innerRadius * scale;
  const outer = chrome.outerRadius * scale;

  const card = env.createScratch(width, height, false);
  const ctx = card.ctx;
  const whole: Rect = { x: 0, y: 0, w: width, h: height };

  ctx.save();
  if (chrome.kind === 'phone') {
    roundedRectPath(ctx, whole, outer);
    ctx.fillStyle = PHONE.body;
    ctx.fill();
    roundedRectPath(ctx, { x: left, y: top, w: screenW, h: screenH }, inner);
  } else {
    // A window bar sits inside the same rounded outline as the screenshot.
    roundedRectPath(ctx, whole, baked ? outer : inner);
  }
  ctx.clip();
  ctx.translate(left, top);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source.image, 0, 0, source.width, source.height, 0, 0, screenW, screenH);
  decorate?.(ctx);
  ctx.translate(-left, -top);
  if (isWindowBar(chrome.kind)) {
    paintBar(ctx, chrome.kind, barThemeFor(source, env), width, top, scale, frame.url ?? '');
  }
  ctx.restore();

  if (chrome.kind === 'phone') {
    const camW = screenW * PHONE.cameraWidth;
    const camH = screenW * PHONE.cameraHeight;
    roundedRectPath(ctx, { x: left + (screenW - camW) / 2, y: top + screenW * PHONE.cameraTop, w: camW, h: camH }, camH / 2);
    ctx.fillStyle = PHONE.camera;
    ctx.fill();
    // A thin light edge, like the polished rim of a metal frame.
    const line = Math.max(1, 1.5 * scale);
    roundedRectPath(ctx, { x: line / 2, y: line / 2, w: width - line, h: height - line }, outer - line / 2);
    ctx.lineWidth = line;
    ctx.strokeStyle = PHONE.edge;
    ctx.stroke();
  }
  return card;
}

/**
 * The frosted rim of the glass style, painted straight onto the composition
 * under the screenshot card: a translucent band that is lighter at the top,
 * with a bright hairline on its outer edge. `rect` is the outer edge of the
 * rim in output pixels.
 */
export function paintGlassRim(ctx: Canvas2DLike, rect: Rect, radius: number, scale: number): void {
  ctx.save();
  roundedRectPath(ctx, rect, radius);
  const sheen = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.3)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0.12)');
  ctx.fillStyle = sheen;
  ctx.fill();

  const line = Math.max(1, scale);
  roundedRectPath(ctx, { x: rect.x + line / 2, y: rect.y + line / 2, w: rect.w - line, h: rect.h - line }, radius - line / 2);
  ctx.lineWidth = line;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.stroke();
  ctx.restore();
}
