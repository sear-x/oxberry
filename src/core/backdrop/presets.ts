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
  /** `studio` presets are the rich mesh gradients; `quiet` ones stay out of the way. */
  group: 'studio' | 'quiet';
  paint: BackdropPaint;
}

/**
 * Studio backdrops. The quiet ones (four dark, one soft mesh, two light
 * neutrals) stay out of the way; the studio ones are rich multi-colour mesh
 * gradients for launch shots.
 */
export const BACKDROP_PRESETS: readonly BackdropPreset[] = [
  {
    id: 'graphite',
    label: 'Graphite', group: 'quiet',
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
    label: 'Slate', group: 'quiet',
    paint: {
      type: 'linear',
      angle: 160,
      stops: [
        { at: 0, color: '#323a4a' },
        { at: 1, color: '#1a1f2a' },
      ],
    },
  },
  { id: 'ink', label: 'Ink', group: 'quiet', paint: { type: 'solid', color: '#0b0c0e' } },
  {
    id: 'dusk',
    label: 'Dusk', group: 'quiet',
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
    label: 'Mesh', group: 'quiet',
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
    label: 'Cool Stone', group: 'quiet',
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
    label: 'Paper', group: 'quiet',
    paint: {
      type: 'linear',
      angle: 180,
      stops: [
        { at: 0, color: '#f3f4f6' },
        { at: 1, color: '#dfe2e7' },
      ],
    },
  },
  {
    id: 'midnight-aurora',
    label: 'Midnight Aurora',
    group: 'studio',
    paint: {
      type: 'mesh',
      base: '#0a0f24',
      blobs: [
        { x: 0.12, y: 0.16, r: 0.62, rgb: [45, 212, 170], alpha: 0.62 },
        { x: 0.9, y: 0.08, r: 0.58, rgb: [99, 102, 241], alpha: 0.72 },
        { x: 0.62, y: 1.0, r: 0.62, rgb: [168, 85, 247], alpha: 0.55 },
        { x: 0.02, y: 0.98, r: 0.48, rgb: [14, 165, 233], alpha: 0.45 },
        { x: 0.5, y: 0.45, r: 0.4, rgb: [10, 15, 36], alpha: 0.5 },
      ],
    },
  },
  {
    id: 'sunset-ember',
    label: 'Sunset Ember',
    group: 'studio',
    paint: {
      type: 'mesh',
      base: '#2b0f22',
      blobs: [
        { x: 0.08, y: 0.12, r: 0.7, rgb: [255, 132, 72], alpha: 0.92 },
        { x: 0.95, y: 0.15, r: 0.6, rgb: [255, 77, 109], alpha: 0.85 },
        { x: 0.8, y: 1.02, r: 0.66, rgb: [124, 58, 237], alpha: 0.7 },
        { x: 0.12, y: 1.0, r: 0.52, rgb: [255, 184, 77], alpha: 0.7 },
        { x: 0.5, y: 0.5, r: 0.42, rgb: [244, 63, 94], alpha: 0.35 },
      ],
    },
  },
  {
    id: 'cobalt-studio',
    label: 'Cobalt Studio',
    group: 'studio',
    paint: {
      type: 'mesh',
      base: '#0a1a4f',
      blobs: [
        { x: 0.18, y: 0.08, r: 0.72, rgb: [59, 130, 246], alpha: 0.92 },
        { x: 0.98, y: 0.42, r: 0.56, rgb: [34, 211, 238], alpha: 0.5 },
        { x: 0.5, y: 1.08, r: 0.62, rgb: [23, 37, 120], alpha: 0.9 },
        { x: 0.0, y: 0.92, r: 0.46, rgb: [129, 140, 248], alpha: 0.6 },
        { x: 0.72, y: 0.0, r: 0.4, rgb: [147, 197, 253], alpha: 0.4 },
      ],
    },
  },
  {
    id: 'emerald-mist',
    label: 'Emerald Mist',
    group: 'studio',
    paint: {
      type: 'mesh',
      base: '#05261e',
      blobs: [
        { x: 0.1, y: 0.1, r: 0.68, rgb: [16, 185, 129], alpha: 0.82 },
        { x: 0.95, y: 0.2, r: 0.56, rgb: [45, 212, 191], alpha: 0.6 },
        { x: 0.7, y: 1.04, r: 0.6, rgb: [6, 95, 70], alpha: 0.85 },
        { x: 0.1, y: 1.0, r: 0.46, rgb: [163, 230, 53], alpha: 0.3 },
        { x: 0.55, y: 0.35, r: 0.38, rgb: [167, 243, 208], alpha: 0.22 },
      ],
    },
  },
  {
    id: 'warm-sand',
    label: 'Warm Sand',
    group: 'studio',
    paint: {
      type: 'mesh',
      base: '#ead9c2',
      blobs: [
        { x: 0.08, y: 0.1, r: 0.66, rgb: [251, 186, 140], alpha: 0.85 },
        { x: 0.95, y: 0.12, r: 0.58, rgb: [255, 236, 200], alpha: 0.95 },
        { x: 0.82, y: 1.02, r: 0.62, rgb: [216, 154, 116], alpha: 0.62 },
        { x: 0.1, y: 1.0, r: 0.5, rgb: [255, 246, 228], alpha: 0.8 },
        { x: 0.5, y: 0.5, r: 0.4, rgb: [244, 205, 170], alpha: 0.4 },
      ],
    },
  },
  {
    id: 'porcelain',
    label: 'Porcelain',
    group: 'studio',
    paint: {
      type: 'mesh',
      base: '#eceef3',
      blobs: [
        { x: 0.08, y: 0.08, r: 0.66, rgb: [199, 210, 254], alpha: 0.85 },
        { x: 0.95, y: 0.15, r: 0.56, rgb: [255, 255, 255], alpha: 0.95 },
        { x: 0.85, y: 1.02, r: 0.6, rgb: [251, 207, 232], alpha: 0.62 },
        { x: 0.1, y: 1.0, r: 0.5, rgb: [207, 240, 244], alpha: 0.7 },
        { x: 0.5, y: 0.5, r: 0.36, rgb: [255, 255, 255], alpha: 0.45 },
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
