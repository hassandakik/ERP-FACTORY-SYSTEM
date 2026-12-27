import { db } from "../../../db";
import { customerProformas, customers, proformaStockReservations } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { logger } from "../../../lib/logger";
import { syncProformaReservations } from "../stock-allocation-v2/_stockReservationHelper";

interface DeleteCustomerProformaInput {
  id: number;
  companyId: number;
}

export async function deleteCustomerProforma({ id, companyId }: DeleteCustomerProformaInput) {
  const [proformaBefore] = await db
    .select()
    .from(customerProformas)
    .where(and(eq(customerProformas.id, id), eq(customerProformas.companyId, companyId)));
  if (proformaBefore) {
    const [custBefore] = await db
      .select({ id: customers.id, legalName: customers.legalName, deletedAt: customers.deletedAt })
      .from(customers)
      .where(eq(customers.id, proformaBefore.customerId));
    logger.info(
      `[PROFORMA DELETE] Deleting proforma id=${id} name="${proformaBefore.name}" customerId=${proformaBefore.customerId} customerName="${custBefore?.legalName}" customerDeletedAt=${custBefore?.deletedAt}`
    );
  }

  await db
    .update(customerProformas)
    .set({ isActive: false, deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(customerProformas.id, id), eq(customerProformas.companyId, companyId)));
  await syncProformaReservations(db, companyId, id);
  await db
    .delete(proformaStockReservations)
    .where(and(eq(proformaStockReservations.companyId, companyId), eq(proformaStockReservations.proformaId, id)));
  const [deleted] = await db
    .select()
    .from(customerProformas)
    .where(and(eq(customerProformas.id, id), eq(customerProformas.companyId, companyId)));
  return { deleted, proformaBefore };
}
