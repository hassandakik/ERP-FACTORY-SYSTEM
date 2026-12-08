import { and, eq, inArray, ne } from "drizzle-orm";
import { containers, intercompanyTrades, purchaseOrders } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db } from "../db";
import {
  isLegacyLinkedPurchase,
  projectLegacyLinkedPurchases,
} from "../services/intercompany/destinationPurchaseNarration";

/** Display-only correction for an already posted voucher. All candidate
 * voucher IDs are taken from the authorized destination daybook page. */
export async function withLinkedPurchaseNarrations(items: unknown[], companyId: number): Promise<unknown[]> {
  const ids = [...new Set(items.filter((item) => isLegacyLinkedPurchase(item, companyId)).map((item) => item.data.id))];
  if (!ids.length) return items;
  const verified = await db
    .select({
      voucherId: purchaseOrders.voucherId,
      containerNumber: containers.containerNumber,
      supplierCode: companyScopedSuppliers.code,
    })
    .from(purchaseOrders)
    .innerJoin(
      intercompanyTrades,
      and(
        eq(intercompanyTrades.destinationPoId, purchaseOrders.id),
        eq(intercompanyTrades.destinationCompanyId, purchaseOrders.companyId),
        eq(intercompanyTrades.state, "active"),
        ne(intercompanyTrades.sourceCompanyId, purchaseOrders.companyId)
      )
    )
    .innerJoin(
      containers,
      and(
        eq(containers.id, intercompanyTrades.physicalContainerId),
        eq(containers.id, purchaseOrders.containerId),
        eq(containers.companyId, intercompanyTrades.sourceCompanyId)
      )
    )
    .innerJoin(
      companyScopedSuppliers,
      and(
        eq(companyScopedSuppliers.id, containers.supplierId),
        eq(companyScopedSuppliers.companyId, containers.companyId)
      )
    )
    .where(and(eq(purchaseOrders.companyId, companyId), inArray(purchaseOrders.voucherId, ids)));
  return projectLegacyLinkedPurchases(items, companyId, verified);
}
