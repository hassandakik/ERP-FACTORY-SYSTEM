/**
 * Hands a hand-written test double to code typed for the real dependency `T`
 * (a drizzle handle, a pg pool, an Express request...). Only members that exist
 * on `T` may be supplied, so a misspelt or stale member is a type error; the
 * values themselves are the test's mocks. The double object itself is returned
 * (no copy), so mutations made by the code under test stay visible to the test.
 */
export function stubAs<T extends object>(members: Partial<Record<keyof T, unknown>>): T {
  return members as T;
}
