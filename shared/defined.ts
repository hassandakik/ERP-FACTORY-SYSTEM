/**
 * Narrows a value the caller knows is present, and fails loudly if it is not.
 *
 * This replaces the non-null assertion (`value!`), which ESLint forbids: `!`
 * only silences the compiler, so a wrong assumption surfaces later as an
 * unrelated TypeError, or as `undefined` written to a row or a response.
 * `defined` stops at the broken assumption and names it. Use it only for real
 * invariants (a row just inserted, a key just set, a worksheet a template
 * always has); when the value can legitimately be missing, handle that case.
 */
export function defined<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${what} to be defined`);
  }
  return value;
}
