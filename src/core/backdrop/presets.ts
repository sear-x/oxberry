import type { BackdropPresetId } from '../recipe/schema';

export interface GradientStop {
  /** Position along the gradient, 0 to 1. */
  at: number;
  color: string;
}

export interface MeshBlob {
  /** Centre as a fraction of canvas width / height. */
  x: number;
  y: number;
  /** Radius as a fraction of the longer canvas side. */
  r: number;
  rgb: readonly [number, number, number];
  alpha: number;
}

export type BackdropPaint =
  | { type: 'solid'; color: string }
  /** `angle` in degrees, CSS convention: 180 runs top to bottom, 90 left to right. */
  | { type: 'linear'; angle: number; stops: readonly GradientStop[] }
  | { type: 'mesh'; base: string; blobs: readonly MeshBlob[] };

export interface BackdropPreset {
  id: BackdropPresetId;
  label: string;
  paint: BackdropPaint;
}

/** Quiet studio backdrops: four dark, one soft mesh, two light neutrals. */
export const BACKDROP_PRESETS: readonly BackdropPreset[] = [
  {
    id: 'graphite',
    label: 'Graphite',
    paint: {
      type: 'linear',
      angle: 180,
      stops: [
        { at: 0, color: '#24272d' },
        { at: 1, color: '#15171b' },
      ],
    },
  },
  {
    id: 'slate',
    label: 'Slate',
    paint: {
      type: 'linear',
      angle: 160,
      stops: [
        { at: 0, color: '#323a4a' },
        { at: 1, color: '#1a1f2a' },
      ],
    },
  },
  { id: 'ink', label: 'Ink', paint: { type: 'solid', color: '#0b0c0e' } },
  {
    id: 'dusk',
    label: 'Dusk',
    paint: {
      type: 'linear',
      angle: 150,
      stops: [
        { at: 0, color: '#27406f' },
        { at: 1, color: '#111a30' },
      ],
    },
  },
  {
    id: 'mesh',
    label: 'Mesh',
    paint: {
      type: 'mesh',
      base: '#14161c',
      blobs: [
        { x: 0.12, y: 0.1, r: 0.62, rgb: [76, 141, 255], alpha: 0.34 },
        { x: 0.92, y: 0.2, r: 0.5, rgb: [142, 108, 232], alpha: 0.26 },
        { x: 0.7, y: 1.02, r: 0.6, rgb: [38, 166, 154], alpha: 0.22 },
      ],
    },
  },
  {
    id: 'stone',
    label: 'Cool Stone',
    paint: {
      type: 'linear',
      angle: 180,
      stops: [
        { at: 0, color: '#c9ced6' },
        { at: 1, color: '#a3aab5' },
      ],
    },
  },
  {
    id: 'paper',
    label: 'Paper',
    paint: {
      type: 'linear',
      angle: 180,
      stops: [
        { at: 0, color: '#f3f4f6' },
        { at: 1, color: '#dfe2e7' },
      ],
    },
  },
];

export function getBackdropPreset(id: BackdropPresetId): BackdropPreset {
  const preset = BACKDROP_PRESETS.find((candidate) => candidate.id === id);
  if (!preset) throw new Error(`Unknown backdrop preset "${id}".`);
  return preset;
}

/** Start and end points of a CSS-style angled gradient covering a width x height box. */
export function linearGradientLine(
  angle: number,
  width: number,
  height: number,
): { x0: number; y0: number; x1: number; y1: number } {
  const radians = (angle * Math.PI) / 180;
  const dx = Math.sin(radians);
  const dy = -Math.cos(radians);
  const half = (Math.abs(width * dx) + Math.abs(height * dy)) / 2;
  const cx = width / 2;
  const cy = height / 2;
  return { x0: cx - dx * half, y0: cy - dy * half, x1: cx + dx * half, y1: cy + dy * half };
}
