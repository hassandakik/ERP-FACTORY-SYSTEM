import {
  effectivePurchaseItemsTotal,
  effectivePurchaseDocumentCharges,
} from "../intercompany/effectiveAmendmentPoFields";
import { and, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  companies,
  containers,
  intercompanyDestinationReceipts,
  intercompanyTrades,
  purchaseOrders,
  suppliers,
} from "@shared/schema";
import { db } from "../../db";
import { linkedDestinationSaleExists } from "../containers/linkedContainerSaleRead";
import { activeLinkedReceipt } from "../intercompany/activeLinkedReceipt";
import { linkedReceiptEffectiveDate } from "../intercompany/linkedReceiptEffectiveFields";

const trade = intercompanyTrades;
const receipt = intercompanyDestinationReceipts;
const originalPo = alias(purchaseOrders, "report_original_supplier_po");
const originalSupplier = alias(suppliers, "report_original_supplier");
const reportSupplierId = sql<number>`COALESCE(${originalSupplier.id}, ${suppliers.id})`;
function selectedTrade(companyIds: number[]) {
  return and(
    eq(trade.physicalContainerId, containers.id),
    eq(trade.sourceCompanyId, containers.companyId),
    eq(trade.state, "active"),
    inArray(trade.destinationCompanyId, companyIds)
  );
}
const destinationPurchase = and(
  eq(purchaseOrders.id, trade.destinationPoId),
  eq(purchaseOrders.companyId, trade.destinationCompanyId),
  eq(purchaseOrders.containerId, containers.id)
);
const destinationSupplier = and(
  eq(suppliers.id, purchaseOrders.supplierId),
  eq(sql<number>`${suppliers}."company_id"`, trade.destinationCompanyId)
);

/** When both companies are selected, the destination owns the report row.
 * Applies even if that row does not match the requested status or period. */
export function excludeSelectedReportDestinations(companyIds: number[]) {
  return sql`NOT EXISTS (SELECT 1 FROM ${trade}
    INNER JOIN ${purchaseOrders} ON ${destinationPurchase}
    INNER JOIN ${suppliers} ON ${destinationSupplier}
    WHERE ${selectedTrade(companyIds)})`;
}

type Filters = { status?: string; supplierId?: number; startDate?: string; endDate?: string };
export async function readLinkedContainerReportRows(companyIds: number[], filters: Filters) {
  const effectiveStatus = sql<string>`CASE
    WHEN ${linkedDestinationSaleExists(sql<number>`${trade.destinationCompanyId}`)} THEN 'SOLD'
    WHEN ${linkedReceiptEffectiveDate} IS NOT NULL THEN 'OFFLOADED'
    ELSE ${containers.status} END`;
  const date = filters.status === "OFFLOADED" ? linkedReceiptEffectiveDate : containers.importDate;
  const netPurchaseCharges = sql<string>`(
    COALESCE(${purchaseOrders.freight},0) + COALESCE(${purchaseOrders.surcharge},0) +
    COALESCE(${purchaseOrders.fumigation},0) + COALESCE(${effectivePurchaseDocumentCharges},0) +
    COALESCE(${purchaseOrders.otherCharges},0) - COALESCE(${purchaseOrders.discount},0))`;

  const rows = await db
    .select({
      id: containers.id,
      containerNumber: containers.containerNumber,
      // The original seller is a report label and filter, not the destination
      // payable account. All cost and company fields still use the destination.
      supplierId: reportSupplierId,
      supplierName: sql<string>`COALESCE(${originalSupplier.legalName}, ${suppliers.legalName})`,
      status: effectiveStatus,
      importDate: containers.importDate,
      offloadDate: linkedReceiptEffectiveDate,
      itemsTotal: sql<string>`COALESCE(${effectivePurchaseItemsTotal},0)::text`,
      chargesTotal: sql<string>`${netPurchaseCharges}::text`,
      grandTotal: sql<string>`(COALESCE(${effectivePurchaseItemsTotal},0) + ${netPurchaseCharges})::text`,
      companyId: trade.destinationCompanyId,
      companyName: companies.name,
      linkedReceiptLocalCharges: sql<string>`CASE WHEN ${linkedReceiptEffectiveDate} IS NOT NULL
      THEN COALESCE(to_jsonb(${receipt})->>'local_charge_total','0') ELSE '0' END`,
    })
    .from(containers)
    .innerJoin(trade, selectedTrade(companyIds))
    .innerJoin(purchaseOrders, destinationPurchase)
    .innerJoin(suppliers, destinationSupplier)
    .innerJoin(companies, eq(companies.id, trade.destinationCompanyId))
    .leftJoin(
      originalPo,
      and(
        eq(originalPo.id, trade.originalSupplierPoId),
        eq(originalPo.companyId, trade.sourceCompanyId),
        eq(originalPo.containerId, containers.id)
      )
    )
    .leftJoin(
      originalSupplier,
      and(
        eq(originalSupplier.id, sql<number>`COALESCE(${originalPo.supplierId}, ${containers.supplierId})`),
        eq(sql<number>`${originalSupplier}."company_id"`, trade.sourceCompanyId)
      )
    )
    .leftJoin(
      receipt,
      and(
        eq(receipt.tradeId, trade.id),
        eq(receipt.relationshipId, trade.relationshipId),
        eq(receipt.destinationCompanyId, trade.destinationCompanyId),
        activeLinkedReceipt()
      )
    )
    .where(
      and(
        sql`${containers}."deleted_at" IS NULL`,
        // With no effective receipt a linked import is not an offload under the destination,
        // even if an old source-side record has an offloaded status.
        filters.status === "OFFLOADED" ? sql`${linkedReceiptEffectiveDate} IS NOT NULL` : undefined,
        filters.status ? sql`${effectiveStatus} = ${filters.status}` : undefined,
        filters.supplierId ? eq(reportSupplierId, filters.supplierId) : undefined,
        filters.startDate ? sql`${date} >= ${filters.startDate}` : undefined,
        filters.endDate ? sql`${date} <= ${filters.endDate}` : undefined
      )
    );

  if (new Set(rows.map((row) => row.id)).size !== rows.length) throw new Error("Ambiguous linked container receipt");
  return rows;
}
