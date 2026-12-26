/** Checks every row of an import, so all the bad rows are reported at once and not only the first. */
const SHOWN = 20;

/** `Row 3: no amount; Row 7: no amount`, and how many more there are. */
export function listRowErrors(errors: readonly string[]): string {
  const more = errors.length - SHOWN;
  return errors.slice(0, SHOWN).join("; ") + (more > 0 ? `; and ${more} more row(s)` : "");
}

/**
 * Runs `read` on each row. A refusal (an error of class `Refusal`) is kept and
 * the next row is read; at the end all of them are thrown as one, built by
 * `refuse`. Any other error is thrown at once.
 */
export function readEveryRow<Row, Read>(
  rows: readonly Row[],
  read: (row: Row, index: number) => Read,
  Refusal: abstract new (...args: never[]) => Error,
  refuse: (message: string) => Error,
  rowNumber: (index: number) => number
): Read[] {
  const errors: string[] = [];
  const result: Read[] = [];
  rows.forEach((row, index) => {
    try {
      result.push(read(row, index));
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      const reason = error.message;
      errors.push(/^Row \d+:/.test(reason) ? reason : `Row ${rowNumber(index)}: ${reason}`);
    }
  });
  if (errors.length > 0) throw refuse(listRowErrors(errors));
  return result;
}
