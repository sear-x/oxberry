import type { AspectId } from '../recipe/schema';

export interface AspectPreset {
  id: AspectId;
  label: string;
  /** Width divided by height, or null to hug the screenshot. */
  ratio: number | null;
  hint: string;
}

export const ASPECT_PRESETS: readonly AspectPreset[] = [
  { id: 'auto', label: 'Auto', ratio: null, hint: 'Hug the screenshot plus padding' },
  { id: '16:9', label: '16:9', ratio: 16 / 9, hint: 'Widescreen, slides and video thumbnails' },
  { id: 'github-readme', label: 'GitHub README', ratio: 2, hint: '2:1, matches the GitHub social preview' },
  { id: '1:1', label: '1:1', ratio: 1, hint: 'Square' },
];

export function aspectRatio(id: AspectId): number | null {
  return ASPECT_PRESETS.find((preset) => preset.id === id)?.ratio ?? null;
}
