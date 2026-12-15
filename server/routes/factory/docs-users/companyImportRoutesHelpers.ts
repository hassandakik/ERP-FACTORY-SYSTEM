// Extracted from ./companyImportRoutes.ts: shared helpers.

/** `inserted.id` is `unknown` when the table is only known as a dynamic `PgTable`. */
export const insertedIdOf = (inserted: { id: unknown } | undefined): number | null =>
  inserted && typeof inserted.id === "number" ? inserted.id : null;
