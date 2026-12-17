import { format } from "node:util";

/**
 * Output for the browser and shell runners under tests/e2e, which are
 * command-line programs: progress and results on stdout, failures on stderr.
 * Formatting matches console.log and console.error.
 */
export function printLine(...args) {
  process.stdout.write(`${format(...args)}\n`);
}

export function printError(...args) {
  process.stderr.write(`${format(...args)}\n`);
}
