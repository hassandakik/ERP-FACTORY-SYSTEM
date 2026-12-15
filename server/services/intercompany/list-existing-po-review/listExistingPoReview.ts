import { and, eq, gt, inArray, sql } from "drizzle-orm";
import {
  containerOffloads,
  containers,
  intercompanyRelationshipPolicies,
  intercompanyTradeSourcePos,
  intercompanyTrades,
  poLineItems,
  purchaseOrders,
  vouchers,
} from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db } from "../../../db";
import { TradingImportError } from "../container-trading-workbook/containerTradingWorkbook";
import { classifyExistingPo, existingPoTransferScope } from "./existingPoReview";
import { eligibleDestinations, withinTrustedPair } from "../getTradingSetup";
import { defined } from "@shared/defined";

const PAGE_SIZE = 100;

function selectedCompanies<T extends { id: number }>(companies: T[], destinationCompanyId: number | undefined) {
  if (destinationCompanyId !== undefined && !companies.some((company) => company.id === destinationCompanyId)) {
    throw new TradingImportError(403, "The requested ERP company is not authorized for Properties trading");
  }
  return companies.filter((company) => destinationCompanyId === undefined || company.id === destinationCompanyId);
}

/**
 * Discovery only, scoped to the same verified owner/developer pairs as the
 * Properties importer. A classification must never be accepted as a posting
 * authorization. No payment allocation, journal, stock or PO is changed here.
 */
export async function listExistingPoReview(input: {
  sourceCompanyId: number;
  userId: string;
  role: string;
  destinationCompanyId?: number;
  afterId: number;
}) {
  const { sourceCompanyId, userId, role, destinationCompanyId, afterId } = input;
  const destinations = await eligibleDestinations(sourceCompanyId, userId, role);
  const companies = destinations.map(({ id, name, baseCurrency }) => ({ id, name, baseCurrency }));
  const selected = selectedCompanies(companies, destinationCompanyId);
  const ids = selected.map((company) => company.id);
  const empty = { sourceCompanyId, companies, rows: [], nextAfterId: null };
  if (ids.length === 0) return empty;
  return withinTrustedPair(sourceCompanyId, ids, async () => {
    const policies = await db
      .select({
        destinationCompanyId: intercompanyRelationshipPolicies.destinationCompanyId,
        destinationSupplierId: intercompanyRelationshipPolicies.destinationSupplierId,
      })
      .from(intercompanyRelationshipPolicies)
      .where(
        and(
          eq(intercompanyRelationshipPolicies.sourceCompanyId, sourceCompanyId),
          eq(intercompanyRelationshipPolicies.relationshipType, "container_trade"),
          inArray(intercompanyRelationshipPolicies.destinationCompanyId, ids)
        )
      );
    const candidates = await db
      .select({
        poId: purchaseOrders.id,
        companyId: purchaseOrders.companyId,
        poNumber: purchaseOrders.poNumber,
        containerId: purchaseOrders.containerId,
        containerNumber: containers.containerNumber,
        containerStatus: containers.status,
        offloadDate: containers.offloadDate,
        poStatus: purchaseOrders.status,
        supplierId: purchaseOrders.supplierId,
        supplierName: companyScopedSuppliers.legalName,
        currency: purchaseOrders.currency,
        freightPaidBy: purchaseOrders.freightPaidBy,
        voucherId: purchaseOrders.voucherId,
        voucherDate: vouchers.voucherDate,
        voucherTotal: vouchers.totalAmount,
        voucherCurrency: vouchers.currency,
        baseCost: sql<string | null>`(${purchaseOrders.itemsTotal}
          + coalesce(${purchaseOrders.freight}, 0)
          + coalesce(${purchaseOrders.surcharge}, 0)
          + coalesce(${purchaseOrders.fumigation}, 0)
          + coalesce(${purchaseOrders.documentCharges}, 0)
          + coalesce(${purchaseOrders.otherCharges}, 0)
          - coalesce(${purchaseOrders.discount}, 0))::text`,
        containerOwnedByErp: sql<boolean>`coalesce(${containers.companyId} = ${purchaseOrders.companyId}, false)`,
        containerDeleted: sql<boolean>`${containers}."deleted_at" IS NOT NULL`,
        supplierActive: sql<boolean>`coalesce(${companyScopedSuppliers.active} AND ${companyScopedSuppliers.deletedAt} IS NULL, false)`,
        purchaseVoucherValid: sql<boolean>`coalesce(${vouchers.voucherType} = 'Purchase' AND NOT ${vouchers.optional}
          AND ${vouchers.deletedAt} IS NULL, false)`,
        purchaseVoucherReversed: sql<boolean>`(${vouchers.reversalOfVoucherId} IS NOT NULL OR EXISTS (
          SELECT 1 FROM ${vouchers} AS reversal
          WHERE reversal.reversal_of_voucher_id = ${vouchers.id}
          AND reversal.company_id = ${purchaseOrders.companyId} AND reversal.deleted_at IS NULL
        ))`,
        hasOffloadEvidence: sql<boolean>`EXISTS (
          SELECT 1 FROM ${containerOffloads} AS receipt WHERE receipt.container_id = ${containers.id}
        )`,
        hasTradeHistory: sql<boolean>`(EXISTS (
          SELECT 1 FROM ${intercompanyTrades} AS linked_trade
          WHERE linked_trade.physical_container_id = ${purchaseOrders.containerId}
             OR linked_trade.original_supplier_po_id = ${purchaseOrders.id}
             OR linked_trade.destination_po_id = ${purchaseOrders.id}
        ) OR EXISTS (
          SELECT 1 FROM ${intercompanyTradeSourcePos} AS linked_source
          WHERE linked_source.source_po_id = ${purchaseOrders.id}
        ))`,
        siblingPoCount: sql<number>`(SELECT count(*)::int FROM ${purchaseOrders} AS sibling
          WHERE sibling.container_id = ${purchaseOrders.containerId}
          AND sibling.company_id = ${purchaseOrders.companyId})`,
        lineCount: sql<number>`(SELECT count(*)::int FROM ${poLineItems} AS detail
          WHERE detail.po_id = ${purchaseOrders.id})`,
        hasHistoricalFx: sql<boolean>`(${purchaseOrders.historicalExchangeRate} IS NOT NULL
          OR ${purchaseOrders.nativeLineCount} IS NOT NULL OR ${vouchers.currency} IS DISTINCT FROM 'USD')`,
      })
      .from(purchaseOrders)
      .leftJoin(
        containers,
        and(eq(containers.id, purchaseOrders.containerId), inArray(containers.companyId, [sourceCompanyId, ...ids]))
      )
      .leftJoin(
        companyScopedSuppliers,
        and(
          eq(companyScopedSuppliers.id, purchaseOrders.supplierId),
          eq(companyScopedSuppliers.companyId, purchaseOrders.companyId)
        )
      )
      .leftJoin(
        vouchers,
        and(eq(vouchers.id, purchaseOrders.voucherId), eq(vouchers.companyId, purchaseOrders.companyId))
      )
      .where(and(inArray(purchaseOrders.companyId, ids), gt(purchaseOrders.id, afterId)))
      .orderBy(purchaseOrders.id)
      .limit(PAGE_SIZE + 1);

    const rows = candidates.slice(0, PAGE_SIZE).map((row) => {
      const company = defined(
        selected.find((entry) => entry.id === row.companyId),
        `selected company ${row.companyId}`
      );
      const usesPropertiesSupplier = policies.some(
        (policy) => policy.destinationCompanyId === row.companyId && policy.destinationSupplierId === row.supplierId
      );
      const hasHistoricalFx = row.hasHistoricalFx || (company.baseCurrency ?? "USD") !== "USD";
      const reviewCategory = classifyExistingPo({ ...row, usesPropertiesSupplier, hasHistoricalFx });
      return {
        ...row,
        companyName: company.name,
        usesPropertiesSupplier,
        hasHistoricalFx,
        reviewCategory,
        transferScope: existingPoTransferScope(row, reviewCategory),
        paymentStatus: "not-reconciled" as const,
      };
    });
    return {
      sourceCompanyId,
      companies,
      rows,
      nextAfterId: candidates.length > PAGE_SIZE ? rows[rows.length - 1].poId : null,
    };
  });
}
