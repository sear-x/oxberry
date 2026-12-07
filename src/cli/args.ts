import { extname } from 'node:path';
import { parseArgs } from 'node:util';
import { OUTPUT_FORMATS, OUTPUT_SCALES, type OutputFormat, type OutputScale } from '../core';

export interface RenderArgs {
  /** Path to the recipe .json file. */
  recipe: string;
  /** Path to the main screenshot. */
  image: string;
  /** Path to the second screenshot of a multi-shot layout. */
  secondary: string | null;
  /** Output file. When null the name comes from the recipe. */
  out: string | null;
  /** Overrides the recipe's output format. */
  format: OutputFormat | null;
  /** Overrides the recipe's output scale. */
  scale: OutputScale | null;
  /** Print a machine-readable JSON summary instead of one line of text. */
  json: boolean;
}

export type ParsedArgs =
  | { kind: 'help' }
  | { kind: 'error'; message: string }
  | { kind: 'render'; args: RenderArgs };

export const HELP_TEXT = `Oxberry headless renderer

Renders a recipe to an image with the same engine as the studio. No window opens.

Usage:
  npm run render -- <recipe.json> --image <screenshot> [options]
  node dist-cli/oxberry.js <recipe.json> --image <screenshot> [options]

Options:
  -i, --image <file>       Main screenshot (png, jpg, webp, svg). Required.
  -s, --secondary <file>   Second screenshot for Desktop + Phone or Before / After.
  -o, --out <file>         Output file (.png or .webp). Default: <recipe name>.<format>
      --format <png|webp>  Output format. Default: from --out, then the recipe.
      --scale <1|2>        Output scale. Default: from the recipe.
      --json               Print the result as JSON.
  -h, --help               Show this help.

Exit codes: 0 ok, 1 could not read, render or write, 2 bad arguments or invalid recipe.
`;

/** The format a file name asks for, or null when its extension is not an image format we write. */
export function formatFromPath(path: string): OutputFormat | null {
  const extension = extname(path).slice(1).toLowerCase();
  return (OUTPUT_FORMATS as readonly string[]).includes(extension) ? (extension as OutputFormat) : null;
}

/** Parses the arguments after the program name. Never throws. */
export function parseCliArgs(argv: readonly string[]): ParsedArgs {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        image: { type: 'string', short: 'i' },
        secondary: { type: 'string', short: 's' },
        out: { type: 'string', short: 'o' },
        format: { type: 'string' },
        scale: { type: 'string' },
        json: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (error) {
    return { kind: 'error', message: error instanceof Error ? error.message : 'Could not read the arguments.' };
  }

  const { values } = parsed;
  if (values.help) return { kind: 'help' };

  // "oxberry render recipe.json" and "oxberry recipe.json" both work.
  const positionals = parsed.positionals[0] === 'render' ? parsed.positionals.slice(1) : parsed.positionals;
  if (positionals.length === 0) return { kind: 'error', message: 'Missing the recipe file.' };
  if (positionals.length > 1) {
    return { kind: 'error', message: `Expected one recipe file, got ${positionals.length}: ${positionals.join(', ')}.` };
  }
  if (!values.image) return { kind: 'error', message: 'Missing --image <screenshot>.' };

  let format: OutputFormat | null = null;
  if (values.format !== undefined) {
    const wanted = values.format.toLowerCase();
    if (!(OUTPUT_FORMATS as readonly string[]).includes(wanted)) {
      return { kind: 'error', message: `--format must be one of: ${OUTPUT_FORMATS.join(', ')}.` };
    }
    format = wanted as OutputFormat;
  }

  let scale: OutputScale | null = null;
  if (values.scale !== undefined) {
    const wanted = Number(values.scale);
    if (!(OUTPUT_SCALES as readonly number[]).includes(wanted)) {
      return { kind: 'error', message: `--scale must be one of: ${OUTPUT_SCALES.join(', ')}.` };
    }
    scale = wanted as OutputScale;
  }

  const out = values.out ?? null;
  if (out !== null) {
    const fromPath = formatFromPath(out);
    if (extname(out) !== '' && fromPath === null) {
      return { kind: 'error', message: `--out must end in .png or .webp, got "${out}".` };
    }
    if (format !== null && fromPath !== null && fromPath !== format) {
      return { kind: 'error', message: `--format ${format} does not match the --out file "${out}".` };
    }
  }

  return {
    kind: 'render',
    args: {
      recipe: positionals[0] ?? '',
      image: values.image,
      secondary: values.secondary ?? null,
      out,
      format,
      scale,
      json: values.json ?? false,
    },
  };
}
