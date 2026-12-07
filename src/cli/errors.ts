/**
 * A failure the CLI reports to the user instead of crashing with a stack trace.
 * Exit code 1: something could not be read, rendered or written.
 * Exit code 2: the request itself is wrong (bad arguments, invalid recipe).
 */
export class CliError extends Error {
  constructor(
    readonly exitCode: 1 | 2,
    message: string,
    /** Extra lines printed under the message, e.g. one per recipe problem. */
    readonly details: readonly string[] = [],
  ) {
    super(message);
    this.name = 'CliError';
  }
}
