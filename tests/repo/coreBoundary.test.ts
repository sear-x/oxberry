import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * src/core is shared by the browser studio and the headless CLI, so it must
 * not reach into either of them or touch the page. The core's own TypeScript
 * project already has no DOM types; this adds a plain-text guard that fails
 * with the file and line.
 */

const CORE = fileURLToPath(new URL('../../src/core', import.meta.url));
const FORBIDDEN: readonly { pattern: RegExp; why: string }[] = [
  { pattern: /from\s+['"][^'"]*\/(studio|cli)\//, why: 'imports from the studio or the CLI' },
  { pattern: /from\s+['"](node:|@napi-rs\/)/, why: 'imports a Node or canvas library' },
  // A bare global, not a property that happens to share the name (layout.window).
  { pattern: /(?<![.\w])(document|window|navigator)\s*\./, why: 'uses a browser global' },
  { pattern: /\bHTML[A-Z][A-Za-z]*Element\b|\bCanvasRenderingContext2D\b/, why: 'uses a DOM type' },
];

function files(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) files(path, out);
    else if (path.endsWith('.ts')) out.push(path);
  }
  return out;
}

describe('src/core stays free of the DOM, the studio and the CLI', () => {
  it('has no forbidden imports or globals', () => {
    const problems: string[] = [];
    for (const path of files(CORE)) {
      readFileSync(path, 'utf8')
        .split('\n')
        .forEach((line, index) => {
          // Comments may mention the browser; code may not use it.
          const code = line.replace(/\/\/.*$/, '');
          if (/^\s*(\*|\/\*)/.test(code)) return;
          for (const rule of FORBIDDEN) {
            if (rule.pattern.test(code)) problems.push(`${relative(CORE, path)}:${index + 1} ${rule.why}`);
          }
        });
    }
    expect(problems).toEqual([]);
  });
});
