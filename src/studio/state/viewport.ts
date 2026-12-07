import { clamp, type Point, type Size } from '../../core';

/**
 * How the composition is placed on the stage.
 * `zoom` is CSS pixels per 1x layout unit; `panX` / `panY` is the CSS position
 * of the composition's top-left corner inside the stage.
 */
export interface ViewState {
  zoom: number;
  panX: number;
  panY: number;
  /** True while the view is still the automatic fit, so layout changes re-fit it. */
  fitted: boolean;
}

export const ZOOM_MIN = 0.05;
export const ZOOM_MAX = 16;
export const ZOOM_STEP = 1.25;

/**
 * Space kept free around the artwork so shadows breathe and the floating
 * controls stay clear: the tool dock on the left, the readout pill below.
 * Left and right match so the fitted artwork stays centred on the stage.
 */
export const FIT_INSETS = { top: 48, right: 72, bottom: 76, left: 72 };

export const INITIAL_VIEW: ViewState = { zoom: 1, panX: 0, panY: 0, fitted: true };

function centered(stage: Size, canvas: Size, zoom: number, reserveRight: number): Pick<ViewState, 'panX' | 'panY'> {
  const freeW = stage.width - FIT_INSETS.left - FIT_INSETS.right - reserveRight;
  const freeH = stage.height - FIT_INSETS.top - FIT_INSETS.bottom;
  return {
    panX: FIT_INSETS.left + (freeW - canvas.width * zoom) / 2,
    panY: FIT_INSETS.top + (freeH - canvas.height * zoom) / 2,
  };
}

/**
 * Largest zoom (never above 100%) that shows the whole composition, centred.
 * `reserveRight` keeps extra CSS pixels free on the right, for an editing aid
 * that sits beside the artwork.
 */
export function fitView(stage: Size, canvas: Size, reserveRight = 0): ViewState {
  const freeW = Math.max(1, stage.width - FIT_INSETS.left - FIT_INSETS.right - reserveRight);
  const freeH = Math.max(1, stage.height - FIT_INSETS.top - FIT_INSETS.bottom);
  const zoom = clamp(Math.min(freeW / canvas.width, freeH / canvas.height, 1), ZOOM_MIN, ZOOM_MAX);
  return { zoom, ...centered(stage, canvas, zoom, reserveRight), fitted: true };
}

/** Zooms by `factor`, keeping the layout point under `anchor` (stage CSS pixels) fixed. */
export function zoomAt(view: ViewState, factor: number, anchor: Point): ViewState {
  const zoom = clamp(view.zoom * factor, ZOOM_MIN, ZOOM_MAX);
  const k = zoom / view.zoom;
  return {
    zoom,
    panX: anchor.x - (anchor.x - view.panX) * k,
    panY: anchor.y - (anchor.y - view.panY) * k,
    fitted: false,
  };
}

/** Sets an exact zoom, keeping the centre of the stage fixed. */
export function zoomTo(view: ViewState, zoom: number, stage: Size): ViewState {
  return zoomAt(view, zoom / view.zoom, { x: stage.width / 2, y: stage.height / 2 });
}

export function panBy(view: ViewState, dx: number, dy: number): ViewState {
  return { ...view, panX: view.panX + dx, panY: view.panY + dy, fitted: false };
}

/** Keeps the composition's centre in place when its size changes (padding, aspect). */
export function recenterForResize(view: ViewState, before: Size, after: Size): ViewState {
  return {
    ...view,
    panX: view.panX - ((after.width - before.width) * view.zoom) / 2,
    panY: view.panY - ((after.height - before.height) * view.zoom) / 2,
  };
}

export function stageToLayout(view: ViewState, point: Point): Point {
  return { x: (point.x - view.panX) / view.zoom, y: (point.y - view.panY) / view.zoom };
}

export function layoutToStage(view: ViewState, point: Point): Point {
  return { x: view.panX + point.x * view.zoom, y: view.panY + point.y * view.zoom };
}

export function sameView(a: ViewState, b: ViewState): boolean {
  return (
    a.fitted === b.fitted &&
    Math.abs(a.zoom - b.zoom) < 1e-6 &&
    Math.abs(a.panX - b.panX) < 0.01 &&
    Math.abs(a.panY - b.panY) < 0.01
  );
}
