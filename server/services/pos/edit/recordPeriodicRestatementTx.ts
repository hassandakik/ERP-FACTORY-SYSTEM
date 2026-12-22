// Extracted from ./rebuildPosSaleUpdate.ts
import { type DbTransaction } from "../../../db";
import { sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import { nextCanonicalSourceRevision } from "../../inventory/canonicalSourceRevision";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { isPerpetualInventoryActive } from "../../accounting/perpetualInventory/cutover";

export async function recordPeriodicRestatementTx({
  tx,
  companyId,
  voucherId,
  canonicalRevision,
  isSpCompanyEdit,
  restatementResiduals,
}: {
  tx: DbTransaction;
  companyId: number;
  voucherId: number;
  canonicalRevision: Awaited<ReturnType<typeof nextCanonicalSourceRevision>>;
  isSpCompanyEdit: boolean;
  restatementResiduals: Array<{ stockItemId: number; locationId: number; value: Decimal }>;
}) {
  // For periodic inventory the report replays the replacement document on its
  // booked date. Persist only item-level excess restoration as separate
  // historical evidence, atomically with the edit. No balancing voucher.
  const editDay = await companyBusinessDate(companyId, tx);
  if (!isSpCompanyEdit && !(await isPerpetualInventoryActive(tx, companyId, editDay))) {
    for (const [index, row] of restatementResiduals.entries()) {
      const sourceId = `${voucherId}:${canonicalRevision}:${index}`;
      await tx.execute(sql`
        INSERT INTO inventory_value_movements
          (company_id, source_number, source_type, source_id, movement_date,
           stock_item_id, location_id, quantity_delta, value_delta)
        VALUES (${companyId}, ${`POS-EDIT-RESTATEMENT-${companyId}-${sourceId}`},
          'pos-edit-restatement', ${sourceId}, ${editDay}::date,
          ${row.stockItemId}, ${row.locationId}, 0, ${row.value.toFixed(2)})
      `);
    }
  }
}
