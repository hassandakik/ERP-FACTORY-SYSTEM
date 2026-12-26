import { readFileSync } from "fs";
import path from "path";

/**
 * The reconciliation query for one master, read from
 * docs/engineering/single-masters.md so the tests prove the query people run.
 */
export function mastersReconciliationSql(master: "worker_masters" | "product_masters"): string {
  const doc = readFileSync(path.resolve(import.meta.dirname, "../../docs/engineering/single-masters.md"), "utf8");
  const queries = [...doc.matchAll(/```sql\n([\s\S]*?)```/g)]
    .map((match) => match[1].trim().replace(/;$/, ""))
    .filter((sql) => sql.includes(`LEFT JOIN ${master} m`));
  if (queries.length !== 1) throw new Error(`Expected one reconciliation query for ${master}, found ${queries.length}`);
  return queries[0];
}

export function readMigration(id: string): string {
  return readFileSync(path.resolve(import.meta.dirname, `../../migrations/${id}.sql`), "utf8");
}
