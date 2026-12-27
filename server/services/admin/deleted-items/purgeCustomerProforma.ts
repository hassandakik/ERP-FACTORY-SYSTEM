import { db, type DbTransaction } from "../../../db";
import { sql, eq, and } from "drizzle-orm";
import { customerProformas, customerProformaLines, proformaStockReservations } from "@shared/schema";
import { snapshotRow } from "./permanent-delete-helpers";

interface PurgeCustomerProformaInput {
  itemId: number;
  companyId: number;
  audit: (
    tx: DbTransaction,
    tableName: string,
    row: Record<string, unknown> | null,
    dependents?: Record<string, unknown>
  ) => Promise<void>;
}

export function purgeCustomerProforma({ itemId, companyId, audit }: PurgeCustomerProformaInput) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT 1 FROM ${customerProformas} t WHERE t.id = ${itemId} FOR UPDATE`);
    const row = await snapshotRow(tx, customerProformas, itemId);
    const lines = await tx
      .delete(customerProformaLines)
      .where(eq(customerProformaLines.proformaId, itemId))
      .returning();
    const reservations = await tx
      .delete(proformaStockReservations)
      .where(eq(proformaStockReservations.proformaId, itemId))
      .returning();
    await tx
      .delete(customerProformas)
      .where(and(eq(customerProformas.id, itemId), eq(customerProformas.companyId, companyId)));
    await audit(tx, "customer_proformas", row, { lines, reservations });
  });
}
