import { run } from './run';

/** Entry point of the headless renderer: node dist-cli/oxberry.js <recipe.json> --image <file>. */
process.exitCode = await run(process.argv.slice(2));
