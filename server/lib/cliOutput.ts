import { format } from "node:util";

/**
 * Output for command-line entrypoints (the edge operator CLIs): a result line
 * on stdout, a refusal or usage line on stderr. Formatting matches console.log
 * and console.error, so the printed text is unchanged; application code logs
 * through server/lib/logger.ts instead.
 */
export function printLine(...args: unknown[]): void {
  process.stdout.write(`${format(...args)}\n`);
}

export function printError(...args: unknown[]): void {
  process.stderr.write(`${format(...args)}\n`);
}
