import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * DESIGN.md bans emojis and Unicode arrow / symbol glyphs in the app. The
 * simplest rule that guarantees it: everything shipped to the browser is plain
 * ASCII. Icons are inline SVG paths, never characters.
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const TEXT_EXTENSIONS = new Set(['.ts', '.css', '.html', '.svg', '.json', '.bat', '.yml']);
const TARGETS = ['src', 'index.html', 'preview.bat', '.github'];

function collect(path: string, out: string[]): void {
  let stats;
  try {
    stats = statSync(path);
  } catch {
    return;
  }
  if (stats.isDirectory()) {
    for (const entry of readdirSync(path)) collect(join(path, entry), out);
  } else if (TEXT_EXTENSIONS.has(extname(path))) {
    out.push(path);
  }
}

function findNonAscii(text: string): { line: number; column: number; code: string }[] {
  const hits: { line: number; column: number; code: string }[] = [];
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    for (let i = 0; i < line.length; i++) {
      const code = line.charCodeAt(i);
      const allowed = (code >= 0x20 && code <= 0x7e) || code === 0x09 || code === 0x0d;
      if (!allowed) hits.push({ line: index + 1, column: i + 1, code: `U+${code.toString(16).toUpperCase().padStart(4, '0')}` });
    }
  });
  return hits;
}

describe('no emojis or Unicode glyphs in shipped files', () => {
  const files: string[] = [];
  for (const target of TARGETS) collect(join(ROOT, target), files);

  it('finds files to check', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it('every shipped text file is plain ASCII', () => {
    const problems: string[] = [];
    for (const file of files) {
      for (const hit of findNonAscii(readFileSync(file, 'utf8'))) {
        problems.push(`${relative(ROOT, file)}:${hit.line}:${hit.column} ${hit.code}`);
      }
    }
    expect(problems).toEqual([]);
  });
});
