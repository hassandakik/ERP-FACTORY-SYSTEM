import { type SQL, and, eq, gt, inArray, or, sql } from "drizzle-orm";
import {
  containerCharges,
  containerDocuments,
  containerFreight,
  containerFreightPayments,
  containerSales,
  containerOffloadItems,
  containerOffloads,
  containers,
  poLineItems,
  purchaseOrders,
  stockItems,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { boundedEvidence, MAX_EVIDENCE_ROWS } from "../payment-core/cutoverAuditCore";
import { collectAuditPartitions } from "../payment-core/collectAuditPartitions";

const limit = MAX_EVIDENCE_ROWS + 1;

interface CutoverCompanies {
  allCompanyIds: number[];
  relatedCompanyIds: number[];
}

/**
 * Which orders and containers belong to the audit, as subqueries: every query below uses the same
 * selection without expanding thousands of IDs into parameters.
 */
export function cutoverDocumentScope(tx: DbTransaction, companies: CutoverCompanies, supplierRefs: SQL) {
  const { allCompanyIds, relatedCompanyIds } = companies;
  const relevantPos = tx
    .select({ id: purchaseOrders.id })
    .from(purchaseOrders)
    .where(
      and(
        inArray(purchaseOrders.companyId, allCompanyIds),
        or(inArray(purchaseOrders.companyId, relatedCompanyIds), supplierRefs)
      )
    );
  const relevantContainerIds = tx
    .select({ id: purchaseOrders.containerId })
    .from(purchaseOrders)
    .where(inArray(purchaseOrders.id, relevantPos));
  return { allCompanyIds, relatedCompanyIds, relevantPos, relevantContainerIds };
}

export type CutoverDocumentScope = ReturnType<typeof cutoverDocumentScope>;

/** The containers and order lines of the selected orders. */
export async function collectContainersAndLines(tx: DbTransaction, scope: CutoverDocumentScope) {
  const { allCompanyIds, relevantPos, relevantContainerIds } = scope;
  const physical = boundedEvidence(
    await tx
      .select({
        id: containers.id,
        companyId: containers.companyId,
        containerNumber: containers.containerNumber,
        supplierId: containers.supplierId,
        status: containers.status,
        importDate: containers.importDate,
        offloadDate: containers.offloadDate,
        itemsTotal: containers.itemsTotal,
        chargesTotal: containers.chargesTotal,
        grandTotal: containers.grandTotal,
        deleted: sql<boolean>`${containers}."deleted_at" IS NOT NULL`,
      })
      .from(containers)
      .where(and(inArray(containers.companyId, allCompanyIds), inArray(containers.id, relevantContainerIds)))
      .orderBy(containers.id)
      .limit(limit),
    "containers"
  );
  const lines = await collectAuditPartitions(
    "PO lines",
    (after, size) =>
      tx
        .select({
          line: poLineItems,
          stockCode: stockItems.code,
          stockCompanyId: stockItems.companyId,
          stockName: stockItems.name,
          stockUom: stockItems.uom,
          stockActive: stockItems.active,
          stockDeletedAt: stockItems.deletedAt,
        })
        .from(poLineItems)
        .leftJoin(stockItems, eq(stockItems.id, poLineItems.stockItemId))
        .where(and(inArray(poLineItems.poId, relevantPos), gt(poLineItems.id, after)))
        .orderBy(poLineItems.id)
        .limit(size),
    (row) => row.line.id
  );
  return { physical, lines };
}

/** Charges and files recorded against the containers. */
export async function collectContainerCharges(tx: DbTransaction, scope: CutoverDocumentScope) {
  const { allCompanyIds, relevantContainerIds } = scope;
  const charges = boundedEvidence(
    await tx
      .select()
      .from(containerCharges)
      .where(inArray(containerCharges.containerId, relevantContainerIds))
      .orderBy(containerCharges.id)
      .limit(limit),
    "container charges"
  );
  const attachedDocuments = boundedEvidence(
    await tx
      .select({
        id: containerDocuments.id,
        companyId: containerDocuments.companyId,
        containerId: containerDocuments.containerId,
        docTypeId: containerDocuments.docTypeId,
        fileName: containerDocuments.fileName,
      })
      .from(containerDocuments)
      .where(
        and(
          inArray(containerDocuments.companyId, allCompanyIds),
          inArray(containerDocuments.containerId, relevantContainerIds)
        )
      )
      .orderBy(containerDocuments.id)
      .limit(limit),
    "attached documents"
  );
  return { charges, attachedDocuments };
}

/** Freight invoices of the containers and every payment against either. */
export async function collectContainerFreight(tx: DbTransaction, scope: CutoverDocumentScope) {
  const { allCompanyIds, relevantContainerIds } = scope;
  const freight = boundedEvidence(
    await tx
      .select()
      .from(containerFreight)
      .where(
        and(
          inArray(containerFreight.companyId, allCompanyIds),
          inArray(containerFreight.containerId, relevantContainerIds)
        )
      )
      .orderBy(containerFreight.id)
      .limit(limit),
    "freight invoices"
  );
  const freightIds = tx
    .select({ id: containerFreight.id })
    .from(containerFreight)
    .where(
      and(
        inArray(containerFreight.companyId, allCompanyIds),
        inArray(containerFreight.containerId, relevantContainerIds)
      )
    );
  const freightPayments = boundedEvidence(
    await tx
      .select()
      .from(containerFreightPayments)
      .where(
        and(
          inArray(containerFreightPayments.companyId, allCompanyIds),
          or(
            inArray(containerFreightPayments.containerId, relevantContainerIds),
            inArray(containerFreightPayments.containerFreightId, freightIds)
          )
        )
      )
      .orderBy(containerFreightPayments.id)
      .limit(limit),
    "freight payments"
  );
  return { freight, freightPayments };
}

/** Container sales, offloads and offloaded lines. */
export async function collectContainerMovements(tx: DbTransaction, scope: CutoverDocumentScope) {
  const { allCompanyIds, relevantContainerIds } = scope;
  const sales = boundedEvidence(
    await tx
      .select()
      .from(containerSales)
      .where(
        and(inArray(containerSales.companyId, allCompanyIds), inArray(containerSales.containerId, relevantContainerIds))
      )
      .orderBy(containerSales.id)
      .limit(limit),
    "container sales"
  );
  const receipts = boundedEvidence(
    await tx
      .select()
      .from(containerOffloads)
      .where(inArray(containerOffloads.containerId, relevantContainerIds))
      .orderBy(containerOffloads.id)
      .limit(limit),
    "offloads"
  );
  const receiptIds = tx
    .select({ id: containerOffloads.id })
    .from(containerOffloads)
    .where(inArray(containerOffloads.containerId, relevantContainerIds));
  const receiptLines = await collectAuditPartitions(
    "offload lines",
    (after, size) =>
      tx
        .select()
        .from(containerOffloadItems)
        .where(and(inArray(containerOffloadItems.offloadId, receiptIds), gt(containerOffloadItems.id, after)))
        .orderBy(containerOffloadItems.id)
        .limit(size),
    (row) => row.id,
    MAX_EVIDENCE_ROWS
  );
  return { sales, receipts, receiptLines };
}
