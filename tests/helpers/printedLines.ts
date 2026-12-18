/** The lines a spied process.stdout/stderr `write` received, without their trailing newline. */
export function printedLines(calls: ReadonlyArray<readonly unknown[]>): string[] {
  return calls.map(([chunk]) => String(chunk).replace(/\n$/, ""));
}
