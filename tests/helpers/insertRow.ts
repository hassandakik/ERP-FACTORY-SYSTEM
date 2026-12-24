/** Insert one row by column name and return its `id`, through a world's own `one` helper. */
export type One = (text: string, params?: unknown[]) => Promise<number>;

/** A table or column name as SQL text: a plain lower-case identifier, quoted; anything else is refused. */
function identifier(name: string): string {
  if (!/^[a-z][a-z0-9_]*$/.test(name)) throw new Error(`Not a table or column name: ${name}`);
  return `"${name}"`;
}

export function rowInserter(one: One) {
  return (table: string, values: Record<string, unknown>): Promise<number> => {
    const names = Object.keys(values);
    return one(
      `INSERT INTO ${identifier(table)}(${names.map(identifier).join(",")}) VALUES(${names.map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`,
      Object.values(values)
    );
  };
}
