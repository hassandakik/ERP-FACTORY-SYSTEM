import {
  effectivePurchaseItemsTotal,
  effectivePurchaseDocumentCharges,
} from "../intercompany/effectiveAmendmentPoFields";
import { db } from "../../db";
import { purchaseOrders, companies, containers } from "@shared/schema";
import { eq, desc, sql, type SQL } from "drizzle-orm";
import { resolveSupplierDestinations } from "../intercompany/supplierDestinationRead";

interface LoadSupplierPurchaseOrdersPageInput {
  condition: SQL<unknown> | undefined;
  structured: boolean;
  limit: number;
  offset: number;
  companyIds: number[];
}

export async function loadSupplierPurchaseOrdersPage({
  condition,
  structured,
  limit,
  offset,
  companyIds,
}: LoadSupplierPurchaseOrdersPageInput) {
  const selectOrders = () =>
    db
      .select({
        id: purchaseOrders.id,
        poNumber: purchaseOrders.poNumber,
        companyId: purchaseOrders.companyId,
        companyName: companies.name,
        containerId: purchaseOrders.containerId,
        containerNumber: containers.containerNumber,
        importDate: containers.importDate,
        itemsTotal: effectivePurchaseItemsTotal,
        freight: purchaseOrders.freight,
        surcharge: purchaseOrders.surcharge,
        fumigation: purchaseOrders.fumigation,
        documentCharges: effectivePurchaseDocumentCharges,
        discount: purchaseOrders.discount,
        otherCharges: purchaseOrders.otherCharges,
        currency: purchaseOrders.currency,
        createdAt: purchaseOrders.createdAt,
        voucherId: purchaseOrders.voucherId,
      })
      .from(purchaseOrders)
      .leftJoin(containers, eq(purchaseOrders.containerId, containers.id))
      .leftJoin(companies, eq(purchaseOrders.companyId, companies.id))
      .where(condition)
      .orderBy(desc(purchaseOrders.createdAt), desc(purchaseOrders.id));
  const [countRows, rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(purchaseOrders)
      .where(condition),
    structured ? selectOrders().limit(limit).offset(offset) : selectOrders(),
  ]);
  const destinations = await resolveSupplierDestinations({
    accessibleCompanyIds: companyIds,
    poIds: rows.map((po) => po.id),
  });
  const attributedRows = rows.map((po) => {
    const destination = destinations.byPoId.get(po.id);
    return {
      ...po,
      destinationCustomerId: destination?.destinationCustomerId,
      destinationCompanyId: destination?.destinationCompanyId ?? po.companyId,
      destinationCompanyName: destination?.destinationCompanyName ?? po.companyName ?? "Unknown",
    };
  });

  const total = countRows[0]?.total ?? 0;
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  return { total, totalPages, attributedRows };
}
