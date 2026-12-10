// Extracted from ./loadingDispatchOrderReconciliationData.ts
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../../db";
import { resultRows } from "../../../../lib/queryResult";
import {
  OrderReconciliationError,
  type OrderFinancialTripEvidence,
  type OrderReconciliationResult,
} from "./loadingDispatchOrderReconciliationModel";

export interface OrderReconciliationScope {
  companyId: number;
  orderId: number;
  userId: string;
  username: string;
}
export interface ApprovedReconciliation {
  fingerprint: string;
  approvedAt: string;
  approvedByUserId: string;
  reason: string;
  includedPostingIds: string[];
  summary: Record<string, unknown>;
  customerTotal: string;
}
export type RepoRead = {
  result: OrderReconciliationResult;
  stored: ApprovedReconciliation | null;
  orderStatus: string;
};
export function str(raw: unknown): string {
  return String(raw ?? "");
}
export function id(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num <= 0)
    throw new OrderReconciliationError(
      "RECONCILIATION_DATA_INVALID",
      "Invalid row identifier in reconciliation source"
    );
  return num;
}
function approved(row: Record<string, unknown> | undefined): ApprovedReconciliation | null {
  if (!row || !row.reconciledAt) return null;
  if (
    !row.reconciliationSnapshot ||
    typeof row.reconciliationSnapshot !== "object" ||
    Array.isArray(row.reconciliationSnapshot)
  ) {
    throw new OrderReconciliationError("RECONCILIATION_SNAPSHOT_MISSING", "Signed reconciliation evidence is missing");
  }
  const snap = row.reconciliationSnapshot as Record<string, unknown>;
  return {
    fingerprint: str(row.reconciliationFingerprint),
    approvedAt: str(row.reconciledAt),
    approvedByUserId: str(row.reconciledByUserId),
    reason: str(row.reconciliationReason),
    includedPostingIds: Array.isArray(row.includedPostingIds) ? row.includedPostingIds.map(str) : [],
    summary: (snap.summary ?? {}) as Record<string, unknown>,
    customerTotal: str(row.customerTotal),
  };
}
export async function readOrderDispatchApprovalTx(
  tx: DbTransaction,
  scope: OrderReconciliationScope,
  lock = false
): Promise<ApprovedReconciliation | null> {
  const [row] = resultRows(
    await tx.execute(sql`
    SELECT reconciliation_fingerprint AS "reconciliationFingerprint",
           reconciliation_snapshot AS "reconciliationSnapshot",
           reconciled_at AS "reconciledAt",
           reconciled_by_user_id AS "reconciledByUserId",
           reconciliation_reason AS "reconciliationReason",
           included_posting_ids AS "includedPostingIds",
           customer_total::text AS "customerTotal"
      FROM factory_dispatch_order_consolidations
     WHERE company_id=${scope.companyId} AND order_id=${scope.orderId}
     ${lock ? sql`FOR UPDATE` : sql``} LIMIT 1
  `)
  );
  return approved(row);
}

function financialEvidence(row: Record<string, unknown>): OrderFinancialTripEvidence {
  return {
    dispatchId: str(row.dispatchId),
    status: str(row.status) as OrderFinancialTripEvidence["status"],
    revision: Number(row.revision ?? 0),
    financialId: str(row.financialId),
    postingId: row.postingId == null ? null : str(row.postingId),
    postingVerified: false,
    sourceFingerprint: row.sourceFingerprint == null ? null : str(row.sourceFingerprint),
    goodsSubtotal: str(row.goodsSubtotal),
    billableChargesTotal: str(row.billableChargesTotal),
    discountTotal: str(row.discountTotal),
    customerTotal: str(row.customerTotal),
    exportedPoNumber: row.exportedPoNumber == null ? null : str(row.exportedPoNumber),
    exportedAt: row.exportedAt == null ? null : str(row.exportedAt),
    financialBales: [],
  };
}

// Archived reversed trips retain accounting history without participating in
// this reconciliation. Keep any other unmatched financial records visible.
export async function loadOrderTripFinancialsTx(tx: DbTransaction, scope: OrderReconciliationScope) {
  const financialRows = resultRows(
    await tx.execute(sql`
    SELECT f.id::text AS "financialId",f.dispatch_id::text AS "dispatchId",
           f.status,f.posting_revision AS revision,
           f.source_fingerprint AS "sourceFingerprint",
           f.goods_subtotal::text AS "goodsSubtotal",
           f.billable_charges_total::text AS "billableChargesTotal",
           f.discount_total::text AS "discountTotal",
           f.customer_total::text AS "customerTotal",
           p.id::text AS "postingId",
           p.source_fingerprint AS "postedFingerprint",
           p.amount::text AS "postedAmount",
           p.voucher_ids AS "voucherIds",
           e.po_number AS "exportedPoNumber",
           e.exported_at AS "exportedAt"
      FROM factory_dispatch_trip_financials f
      LEFT JOIN factory_dispatch_trip_postings p ON p.financial_id=f.id
       AND p.company_id=f.company_id AND p.order_id=f.order_id
       AND p.dispatch_id=f.dispatch_id AND p.posting_revision=f.posting_revision
       AND p.kind='POST'
      LEFT JOIN factory_dispatch_trip_exports e ON e.financial_id=f.id
       AND e.company_id=f.company_id AND e.order_id=f.order_id
       AND e.dispatch_id=f.dispatch_id
     WHERE f.company_id=${scope.companyId} AND f.order_id=${scope.orderId}
       AND NOT EXISTS (
         SELECT 1 FROM factory_loading_dispatches archived
          WHERE archived.id=f.dispatch_id AND archived.company_id=f.company_id
            AND archived.order_id=f.order_id AND archived.status='CANCELLED'
            AND f.status='REVERSED'
       )
     ORDER BY f.dispatch_id
  `)
  );
  return { financialRows, mapped: financialRows.map(financialEvidence) };
}

// Scope the posted voucher ledger check to the Factory order's actual
// customer. A linked voucher existing with the right ID does not prove it
// still carries the signed customer receivable or goods clearing.
export async function readOrderCustomerIdTx(tx: DbTransaction, scope: OrderReconciliationScope) {
  const [invoiceCustomer] = resultRows(
    await tx.execute(sql`
    SELECT customer_id AS "customerId" FROM customer_orders
    WHERE company_id=${scope.companyId} AND id=${scope.orderId}
  `)
  );
  return id(invoiceCustomer?.customerId);
}

export async function attachFinancialBalesTx(
  tx: DbTransaction,
  scope: OrderReconciliationScope,
  mapped: OrderFinancialTripEvidence[]
) {
  const baleRows = resultRows(
    await tx.execute(sql`
      SELECT f.id::text AS "financialId",b.bale_id AS "baleId",
             b.bale_reference AS "baleReference",b.article_code AS "articleCode",
             b.weight_kg::text AS "weightKg", b.line_total::text AS "lineTotal"
        FROM factory_dispatch_trip_financials f
        JOIN factory_dispatch_trip_financial_bales b
          ON b.financial_id=f.id AND b.company_id=f.company_id
         AND b.order_id=f.order_id AND b.dispatch_id=f.dispatch_id
         AND b.snapshot_revision=f.snapshot_revision
       WHERE f.company_id=${scope.companyId} AND f.order_id=${scope.orderId}
         AND f.status IN ('POSTED','CONSOLIDATED')
       ORDER BY f.dispatch_id,b.bale_id
    `)
  );
  const byId = new Map(mapped.map((f) => [f.financialId, f]));
  for (const bale of baleRows) {
    const financial = byId.get(str(bale.financialId));
    if (!financial)
      throw new OrderReconciliationError(
        "RECONCILIATION_FINANCIAL_MISMATCH",
        "Signed trip has a bale belonging to an unknown financial record"
      );
    financial.financialBales.push({
      baleId: id(bale.baleId),
      baleReference: str(bale.baleReference),
      articleCode: str(bale.articleCode),
      weightKg: str(bale.weightKg),
      lineTotal: str(bale.lineTotal),
    });
  }
}

export async function readOrderChargesTx(tx: DbTransaction, scope: OrderReconciliationScope) {
  return resultRows(
    await tx.execute(sql`
    SELECT c.id, c.name,c.amount::text
      FROM customer_order_charges c
      JOIN customer_orders o ON o.id=c.order_id AND o.company_id=${scope.companyId}
     WHERE c.order_id=${scope.orderId}
     ORDER BY c.id
  `)
  );
}
