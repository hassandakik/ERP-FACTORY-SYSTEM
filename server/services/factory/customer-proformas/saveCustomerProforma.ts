import { syncProformaReservations } from "../stock-allocation-v2/_stockReservationHelper";
import { db, type DbTransaction } from "../../../db";
import { customerProformas } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { saveProformaLineChanges, type ProformaLineChanges } from "./saveProformaLineChanges";
import { loadProformaPriceDefaults } from "./proformaPriceDefaults";

/** The header and its changed lines are saved together: all of it, or nothing. */
export async function saveProforma(
  scope: { id: number; companyId: number },
  header: Partial<typeof customerProformas.$inferInsert>,
  lines: ProformaLineChanges | undefined
) {
  return db.transaction((tx) => saveProformaTx(tx, scope, header, lines));
}
export async function saveProformaTx(
  tx: DbTransaction,
  scope: { id: number; companyId: number },
  header: Partial<typeof customerProformas.$inferInsert>,
  lines: ProformaLineChanges | undefined
) {
  const [updated] = await tx
    .update(customerProformas)
    .set({ ...header, updatedAt: new Date() })
    .where(and(eq(customerProformas.id, scope.id), eq(customerProformas.companyId, scope.companyId)))
    .returning();
  const repriced = lines
    ? await saveProformaLineChanges(tx, scope, lines, await loadProformaPriceDefaults(tx, updated))
    : [];
  await syncProformaReservations(tx, scope.companyId, scope.id);
  return { updated, repriced };
}
