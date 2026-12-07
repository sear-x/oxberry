import { DEFAULT_NAME, type OutputFormat, type OutputScale } from '../recipe/schema';

/** Quality used for lossy formats. PNG ignores it. */
export const WEBP_QUALITY = 0.92;

export function mimeFor(format: OutputFormat): string {
  return format === 'webp' ? 'image/webp' : 'image/png';
}

export function extensionFor(format: OutputFormat): string {
  return format === 'webp' ? 'webp' : 'png';
}

export function formatLabel(format: OutputFormat): string {
  return format === 'webp' ? 'WebP' : 'PNG';
}

/** Removes a trailing file extension: "shot.final.png" becomes "shot.final". */
export function stripExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

/** Makes a shot name safe to use as a file name on Windows, macOS and Linux. */
export function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/[\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  return cleaned.length > 0 ? cleaned : DEFAULT_NAME;
}

export function exportFileName(name: string, format: OutputFormat, scale: OutputScale): string {
  const suffix = scale === 1 ? '' : `@${scale}x`;
  return `${sanitizeFileName(name)}${suffix}.${extensionFor(format)}`;
}

export function recipeFileName(name: string): string {
  return `${sanitizeFileName(name)}.oxberry.json`;
}

/** Human file size: "0.8 KB", "128 KB", "1.24 MB". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 KB';
  const kb = bytes / 1024;
  if (kb < 10) return `${kb.toFixed(1)} KB`;
  if (kb < 1000) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}
