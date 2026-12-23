/** Insert one row by column name and return its `id`, through a world's own `one` helper. */
export type One = (text: string, params?: unknown[]) => Promise<number>;

export function rowInserter(one: One) {
  return (table: string, values: Record<string, unknown>): Promise<number> => {
    const names = Object.keys(values);
    return one(
      `INSERT INTO ${table}(${names.join(",")}) VALUES(${names.map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`,
      Object.values(values)
    );
  };
}
