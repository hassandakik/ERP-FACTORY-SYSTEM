// Extracted from ./loadingDispatchOrderOverviewData.ts
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../../db";
import { amount, amt, integer, moneySum, str, txt } from "./loadingDispatchOrderOverviewDataHelpers";
import type { FactoryDispatchOrderOverview } from "./loadingDispatchOrderOverviewDataTypes";

type OverviewRows = (tx: DbTransaction, stmt: ReturnType<typeof sql>) => Promise<Record<string, unknown>[]>;

/** The active trips' charges; reversed charges of archived trips stay in the financial history only. */
async function loadTripChargesTx(tx: DbTransaction, rows: OverviewRows, companyId: number, orderId: number) {
  // Reversed charges on archived trips remain in financial history, not in
  // the active loading's expense totals or charge list.
  return await rows(
    tx,
    sql`
    SELECT c.id::text AS id,c.dispatch_id::text AS "dispatchId",
      d.dispatch_number AS "dispatchNumber",c.name,c.kind,c.amount::text AS amount,
      la.code AS "accountCode",la.name AS "accountName",
      offset_account.code AS "offsetAccountCode",
      c.posted_voucher_id::text AS "postedVoucherId",
      CASE WHEN c.locked_at IS NOT NULL THEN 'POSTED' ELSE 'DRAFT' END AS "chargeStatus"
     FROM factory_dispatch_trip_charges c
     JOIN factory_dispatch_trip_financials f ON f.id=c.financial_id
       AND f.company_id=c.company_id AND f.order_id=c.order_id
       AND f.dispatch_id=c.dispatch_id
     JOIN factory_loading_dispatches d ON d.id=c.dispatch_id
       AND d.company_id=c.company_id AND d.order_id=c.order_id
     LEFT JOIN ledger_accounts la ON la.id=c.ledger_account_id AND la.company_id=c.company_id
     LEFT JOIN ledger_accounts offset_account ON offset_account.id=c.offset_ledger_account_id
       AND offset_account.company_id=c.company_id
    WHERE c.company_id=${companyId} AND c.order_id=${orderId}
      AND NOT (d.status='CANCELLED' AND f.status='REVERSED')
      AND c.revision=CASE WHEN f.posting_revision>0 THEN f.posting_revision
                          WHEN f.snapshot_revision>0 THEN f.snapshot_revision ELSE 1 END
    ORDER BY d.dispatch_number,c.id
  `
  );
}

/** Trip and order charges, invoice totals, notices and the assembled overview. */
export async function finishFactoryDispatchOrderOverviewTx(
  tx: DbTransaction,
  rows: OverviewRows,
  {
    companyId,
    orderId,
    order,
    schemaReady,
    consolidated,
    summary,
    invoice,
    trips,
    charges,
    notices,
  }: {
    companyId: number;
    orderId: number;
    order: Record<string, unknown>;
    schemaReady: boolean;
    consolidated: Record<string, unknown> | null;
    summary: FactoryDispatchOrderOverview["summary"];
    invoice: FactoryDispatchOrderOverview["invoice"];
    trips: FactoryDispatchOrderOverview["trips"];
    charges: FactoryDispatchOrderOverview["charges"];
    notices: string[];
  }
): Promise<FactoryDispatchOrderOverview> {
  const tripCharges = await loadTripChargesTx(tx, rows, companyId, orderId);

  appendTripCharges();
  const original = await rows(
    tx,
    sql`
    SELECT c.id::text AS id,c.name,c.amount::text AS amount,
      la.code AS "accountCode",la.name AS "accountName",
      c.voucher_id::text AS "postedVoucherId"
    FROM customer_order_charges c
    JOIN customer_orders o ON o.id=c.order_id AND o.company_id=${companyId}
    LEFT JOIN ledger_accounts la ON la.id=c.ledger_account_id AND la.company_id=o.company_id
    WHERE c.order_id=${orderId} ORDER BY c.id
  `
  );

  appendOriginalCharges();
  const originalOrderCharges = moneySum(original.map((r) => r.amount));
  summary.originalOrderCharges = originalOrderCharges;
  summary.internalExpenses = moneySum(
    charges.filter((c) => c.kind === "INTERNAL" && c.status === "POSTED").map((c) => c.amount)
  );
  const signedFinal =
    consolidated?.details && typeof consolidated.details === "object" && !Array.isArray(consolidated.details)
      ? (consolidated.details as Record<string, unknown>).finalInvoiceTotal
      : null;
  summary.invoiceTotal =
    summary.finalized && signedFinal !== null && signedFinal !== undefined ? amount(signedFinal) : null;
  if (summary.finalized && summary.invoiceTotal === null) {
    notices.push("Finalized invoice is missing its signed total snapshot. Accounting review is required.");
  }

  checkInvoiceTotal();
  if (trips.some((t) => t.exportedAt))
    notices.push(
      "ERP PO files were generated in Factory. This does NOT confirm manual import, purchase receipt or supplier balance in Normal ERP."
    );
  if (summary.signed && !summary.finalized) {
    notices.push(
      "The order is financially reconciled and signed, but the one combined customer invoice has not yet been finalized."
    );
  }
  if (summary.finalized)
    notices.push(
      "The customer receivable was already posted on individual trucks. The final invoice must not debit that receivable twice."
    );
  return {
    generatedAt: new Date().toISOString(),
    schemaReady,
    companyId,
    order: {
      id: orderId,
      status: str(order.status),
      containerNumber: txt(order.containerNumber),
      customerName: txt(order.customerName),
      invoiceNumber: txt(order.invoiceNumber),
      grandTotal: amount(order.grandTotal),
      deleted: Boolean(order.deletedAt),
    },
    summary,
    invoice,
    trips,
    charges,
    notices,
  };

  function checkInvoiceTotal() {
    if (summary.finalized && summary.invoiceTotal !== null) {
      const calculated = amt(summary.tripCustomerTotal).plus(originalOrderCharges);
      if (!calculated.eq(amt(summary.invoiceTotal))) {
        notices.push(
          "Stored final invoice total does not match currently reported posted trip totals and original charges."
        );
      }
    }
  }

  function appendOriginalCharges() {
    for (const c of original) {
      charges.push({
        id: "order-" + str(c.id),
        dispatchId: null,
        dispatchNumber: null,
        name: str(c.name),
        kind: "ORDER",
        amount: amount(c.amount),
        accountCode: txt(c.accountCode),
        accountName: txt(c.accountName),
        offsetAccountCode: null,
        postedVoucherId: txt(c.postedVoucherId),
        status: c.postedVoucherId ? "POSTED" : "UNLINKED",
      });
    }
  }

  function appendTripCharges() {
    for (const c of tripCharges) {
      charges.push({
        id: str(c.id),
        dispatchId: str(c.dispatchId),
        dispatchNumber: integer(c.dispatchNumber),
        name: str(c.name),
        kind: str(c.kind) as "BILLABLE" | "DISCOUNT" | "INTERNAL",
        amount: amount(c.amount),
        accountCode: txt(c.accountCode),
        accountName: txt(c.accountName),
        offsetAccountCode: txt(c.offsetAccountCode),
        postedVoucherId: txt(c.postedVoucherId),
        status: c.chargeStatus === "POSTED" ? "POSTED" : "DRAFT",
      });
    }
  }
}
