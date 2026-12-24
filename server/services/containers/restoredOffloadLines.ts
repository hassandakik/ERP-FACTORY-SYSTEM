/** The stock effect of an offload's lines when a suspended offload is restored. */
import { sql } from "drizzle-orm";
import type { OffloadOptionalToggleTransaction } from "./lockOffloadOptionalToggleTarget";

export interface RestoredOffloadLine {
  id: number;
  value_moved: string;
  cogs_variance: string;
}

/** What each restored line put into the sub-ledger this time, and its COGS variance. */
export async function recordRestoredLinesTx(
  tx: OffloadOptionalToggleTransaction,
  lines: readonly RestoredOffloadLine[]
): Promise<void> {
  if (lines.length === 0) return;
  await tx.execute(sql`
    UPDATE container_offload_items AS i
       SET value_moved = r.value_moved, cogs_variance = r.cogs_variance
      FROM jsonb_to_recordset(${JSON.stringify(lines)}::jsonb)
        AS r(id int, value_moved numeric, cogs_variance numeric)
     WHERE i.id = r.id
  `);
}
