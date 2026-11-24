// Extracted from ./purchase-orders.ts
import { eq } from "drizzle-orm";
import { type DbTransaction } from "../../db";
import * as schema from "@shared/schema";
import type { InsertPurchaseOrder } from "@shared/schema";

export async function resolvePurchaseVoucherDescription(po: InsertPurchaseOrder, tx: DbTransaction) {
  let containerNum = "";
  let supplierDisplayName = "";
  if (po.containerId) {
    const [cont] = await tx
      .select({ containerNumber: schema.containers.containerNumber })
      .from(schema.containers)
      .where(eq(schema.containers.id, po.containerId))
      .limit(1);
    containerNum = cont?.containerNumber || "";
  }
  if (po.supplierId) {
    const [sup] = await tx
      .select({ legalName: schema.suppliers.legalName })
      .from(schema.suppliers)
      .where(eq(schema.suppliers.id, po.supplierId))
      .limit(1);
    supplierDisplayName = sup?.legalName || "";
  }
  const descBase =
    containerNum || supplierDisplayName ? [containerNum, supplierDisplayName].filter(Boolean).join(" ") : "";
  return { containerNum, descBase };
}
