import { formatBytes } from '../core';
import { HELP_TEXT, parseCliArgs } from './args';
import { CliError } from './errors';
import { renderToFile } from './render';

export interface CliIo {
  stdout(text: string): void;
  stderr(text: string): void;
  /** Folder that relative paths are resolved against. */
  cwd: string;
}

const processIo = (): CliIo => ({
  stdout: (text) => void process.stdout.write(text),
  stderr: (text) => void process.stderr.write(text),
  cwd: process.cwd(),
});

/**
 * Runs the CLI with the given arguments (everything after the program name)
 * and returns the exit code. It never throws and never calls process.exit, so
 * tests and other tools can call it directly.
 */
export async function run(argv: readonly string[], io: CliIo = processIo()): Promise<number> {
  const parsed = parseCliArgs(argv);
  if (parsed.kind === 'help') {
    io.stdout(HELP_TEXT);
    return 0;
  }
  if (parsed.kind === 'error') {
    io.stderr(`oxberry: ${parsed.message}\nRun with --help for usage.\n`);
    return 2;
  }

  const { args } = parsed;
  try {
    const result = await renderToFile({
      recipePath: args.recipe,
      imagePath: args.image,
      secondaryPath: args.secondary,
      outPath: args.out,
      format: args.format,
      scale: args.scale,
      cwd: io.cwd,
    });
    for (const warning of result.warnings) io.stderr(`oxberry: note: ${warning}\n`);
    if (args.json) {
      io.stdout(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      io.stdout(`${result.outPath}  ${result.width} x ${result.height} px  ${formatBytes(result.bytes)}\n`);
    }
    return 0;
  } catch (error) {
    if (error instanceof CliError) {
      io.stderr(`oxberry: ${error.message}\n`);
      for (const line of error.details) io.stderr(`  ${line}\n`);
      return error.exitCode;
    }
    const reason = error instanceof Error ? error.message : String(error);
    io.stderr(`oxberry: unexpected failure: ${reason}\n`);
    return 1;
  }
}
