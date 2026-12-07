import { describe, expect, it } from 'vitest';
import { formatFromPath, parseCliArgs, type RenderArgs } from '../../src/cli/args';

function renderArgs(argv: string[]): RenderArgs {
  const parsed = parseCliArgs(argv);
  if (parsed.kind !== 'render') throw new Error(`Expected render args, got ${JSON.stringify(parsed)}`);
  return parsed.args;
}

function errorOf(argv: string[]): string {
  const parsed = parseCliArgs(argv);
  if (parsed.kind !== 'error') throw new Error(`Expected an error, got ${JSON.stringify(parsed)}`);
  return parsed.message;
}

describe('parseCliArgs', () => {
  it('reads the documented command', () => {
    expect(renderArgs(['recipe.json', '--image', 'raw.png', '--secondary', 'phone.png', '-o', 'out.png'])).toEqual({
      recipe: 'recipe.json',
      image: 'raw.png',
      secondary: 'phone.png',
      out: 'out.png',
      format: null,
      scale: null,
      json: false,
    });
  });

  it('accepts short flags, any order, and an optional "render" word', () => {
    const args = renderArgs(['render', '-i', 'a.png', '-s', 'b.png', 'r.json', '--json']);
    expect(args).toMatchObject({ recipe: 'r.json', image: 'a.png', secondary: 'b.png', json: true });
  });

  it('keeps Windows paths with spaces and backslashes intact', () => {
    const args = renderArgs(['C:\\My Shots\\recipe.json', '--image', 'C:\\My Shots\\raw shot.png']);
    expect(args.recipe).toBe('C:\\My Shots\\recipe.json');
    expect(args.image).toBe('C:\\My Shots\\raw shot.png');
  });

  it('reads format and scale overrides', () => {
    const args = renderArgs(['r.json', '-i', 'a.png', '--format', 'WEBP', '--scale', '2']);
    expect(args.format).toBe('webp');
    expect(args.scale).toBe(2);
  });

  it('asks for help', () => {
    expect(parseCliArgs(['--help'])).toEqual({ kind: 'help' });
    expect(parseCliArgs(['-h'])).toEqual({ kind: 'help' });
  });

  it('reports what is missing', () => {
    expect(errorOf([])).toMatch(/recipe/i);
    expect(errorOf(['r.json'])).toMatch(/--image/);
    expect(errorOf(['a.json', 'b.json', '-i', 'x.png'])).toMatch(/one recipe/);
  });

  it('rejects unknown flags and bad values', () => {
    expect(errorOf(['r.json', '-i', 'a.png', '--quality', '9'])).toMatch(/quality/);
    expect(errorOf(['r.json', '-i', 'a.png', '--format', 'jpeg'])).toMatch(/--format/);
    expect(errorOf(['r.json', '-i', 'a.png', '--scale', '3'])).toMatch(/--scale/);
  });

  it('rejects an output file it cannot write', () => {
    expect(errorOf(['r.json', '-i', 'a.png', '-o', 'out.jpg'])).toMatch(/\.png or \.webp/);
    expect(errorOf(['r.json', '-i', 'a.png', '-o', 'out.png', '--format', 'webp'])).toMatch(/does not match/);
  });

  it('allows an output name without an extension', () => {
    expect(renderArgs(['r.json', '-i', 'a.png', '-o', 'shots/hero']).out).toBe('shots/hero');
  });
});

describe('formatFromPath', () => {
  it('reads the format from the extension', () => {
    expect(formatFromPath('out.png')).toBe('png');
    expect(formatFromPath('C:\\shots\\Hero.WEBP')).toBe('webp');
    expect(formatFromPath('out.jpg')).toBeNull();
    expect(formatFromPath('out')).toBeNull();
  });
});
