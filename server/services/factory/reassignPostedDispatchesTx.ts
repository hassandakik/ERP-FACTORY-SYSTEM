/**
 * Change the customer of an unfinalized loading with financially posted trucks.
 * The caller holds the parent customer_orders row lock and owns the transaction.
 * Existing signed postings are immutable: reverse and repost, never edit the
 * voucher entries, move a bale, or reopen a physical dispatch.
 */
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { tripChargeFingerprint } from "../../routes/factory/customer-orders/loadingDispatchFinancialChargeModel";
import { tripFinancialSchemaInstalledTx } from "./dispatchTripFinancialGuards";
import { loadDispatchTripFinancialSource } from "./dispatchTripFinancialSource";
import {
  lockTripOrder,
  readFinancial,
  readCharges,
  rows,
  numberId,
  money,
  refuse,
  writeAudit,
} from "./assertHardenedFinancialSchemaTx";
import {
  postDispatchTripFinancialTx,
  reverseDispatchTripFinancialTx,
  type DispatchPostingScope,
} from "./dispatchTripFinancialPosting";

type OrderScope = Omit<DispatchPostingScope, "dispatchId">;

export async function reassignPostedDispatchesTx<T>(
  tx: DbTransaction,
  scope: OrderScope,
  oldCustomerId: number | null,
  newCustomerId: number,
  updateOrder: () => Promise<T>
): Promise<T> {
  if (!(await tripFinancialSchemaInstalledTx(tx))) return updateOrder();
  const trips = await readReassignableTrips(tx, scope);
  if (!trips.length) return updateOrder();
  const snapshots = await loadPostedDispatchSnapshots(trips, scope, tx, oldCustomerId);

  const reason = `Loading customer changed from #${oldCustomerId} to #${newCustomerId}; preserve closed dispatch and amounts.`;
  const reversalIds: number[] = [];
  // Reverse all old postings before changing order identity. The only credits
  // excluded from the settlement guard are mirror vouchers just created by
  // this same transaction, not unrelated customer receipts or payments.
  for (const snapshot of snapshots) {
    const reversed = await reverseDispatchTripFinancialTx(
      tx,
      snapshot.tripScope,
      { date: snapshot.date, reason },
      reversalIds
    );
    reversalIds.push(...reversed.reversedVoucherIds);
  }

  const updated = await updateOrder();
  for (const { tripScope, financial, source, date, nextRevision } of snapshots) {
    const nextSource = await loadDispatchTripFinancialSource(tx, scope.companyId, scope.orderId, tripScope.dispatchId);
    if (hasUnexpectedCustomer(nextSource, newCustomerId, source)) {
      refuse(
        "TRIP_SOURCE_CHANGED",
        "Changing customer would alter the signed dispatch quantities or prices. No changes were saved."
      );
    }
    // Preserve every billable charge, discount and internal expense in the new
    // revision. Locked historical charge rows and original vouchers are kept.
    await tx.execute(sql`
      INSERT INTO factory_dispatch_trip_charges
        (financial_id,company_id,order_id,dispatch_id,revision,name,kind,amount,currency,
         ledger_account_id,offset_ledger_account_id,erp_charge_type,notes)
      SELECT financial_id,company_id,order_id,dispatch_id,${nextRevision},name,kind,amount,currency,
             ledger_account_id,offset_ledger_account_id,erp_charge_type,notes
        FROM factory_dispatch_trip_charges
       WHERE financial_id=${financial.id} AND company_id=${scope.companyId}
         AND order_id=${scope.orderId} AND dispatch_id=${tripScope.dispatchId}
         AND revision=${financial.postingRevision}
       ORDER BY id
    `);
    const charges = await readCharges(tx, financial.id, nextRevision, tripScope);
    const posted = await postDispatchTripFinancialTx(tx, tripScope, {
      postingDate: date,
      sourceFingerprint: nextSource.sourceFingerprint,
      chargeFingerprint: tripChargeFingerprint(charges),
    });
    if (isUnexpectedPosting(posted, nextRevision, financial)) {
      refuse(
        "TRIP_REASSIGNMENT_TOTAL_CHANGED",
        "Replacement dispatch totals do not match the original posting. No changes were saved."
      );
    }
    await writeAudit(
      tx,
      tripScope,
      financial.id,
      "TRIP_CUSTOMER_REASSIGNED",
      {
        oldCustomerId,
        newCustomerId,
        originalRevision: financial.postingRevision,
        newRevision: posted.revision,
        voucherIds: posted.voucherIds,
        reversalVoucherIds: reversalIds,
      },
      reason
    );
  }
  return updated;
}

function hasUnexpectedCustomer(
  nextSource: import("./dispatchTripFinancialSourceHelpers").DispatchFinancialSourceSnapshot,
  newCustomerId: number,
  source: import("./dispatchTripFinancialSourceHelpers").DispatchFinancialSourceSnapshot
) {
  return (
    nextSource.customerId !== newCustomerId ||
    JSON.stringify({ ...source, customerId: newCustomerId, sourceFingerprint: nextSource.sourceFingerprint }) !==
      JSON.stringify(nextSource)
  );
}

async function readReassignableTrips(tx: DbTransaction, scope: OrderScope) {
  const trips = await rows(
    tx,
    sql`
    SELECT dispatch_id AS "dispatchId", status, valuation_date::text AS "valuationDate"
      FROM factory_dispatch_trip_financials
     WHERE company_id=${scope.companyId} AND order_id=${scope.orderId}
       AND status IN ('POSTED','CONSOLIDATED')
     ORDER BY dispatch_id FOR UPDATE
  `
  );
  if (!trips.length) return trips;
  if (trips.some((trip) => trip.status !== "POSTED")) {
    refuse(
      "TRIP_ALREADY_CONSOLIDATED",
      "A consolidated invoice needs an accounting correction before changing its customer."
    );
  }
  const [signed] = await rows(
    tx,
    sql`
    SELECT id FROM factory_dispatch_order_consolidations c
     WHERE company_id=${scope.companyId} AND order_id=${scope.orderId}
       AND (status='FINALIZED' OR to_jsonb(c)->>'reconciled_at' IS NOT NULL)
     LIMIT 1
  `
  );
  if (signed)
    refuse(
      "TRIP_RECONCILIATION_SIGNED",
      "This loading has a signed reconciliation. Correct that reconciliation before changing customer."
    );
  // Do not leave legacy order-level accounting on the old customer. Unlike
  // dispatch-owned vouchers, its ownership cannot be proved from trip postings.
  const [legacy] = await rows(
    tx,
    sql`
    SELECT 1 FROM vouchers v
     WHERE v.company_id=${scope.companyId} AND v.deleted_at IS NULL
       AND COALESCE(v.optional,false)=false
       AND (v.voucher_number LIKE ${"CHARGE-PRE-" + scope.orderId + "-%"}
         OR EXISTS (SELECT 1 FROM customer_order_charges c
                     WHERE c.order_id=${scope.orderId} AND c.voucher_id=v.id))
     LIMIT 1
  `
  );
  if (legacy)
    refuse(
      "LOADING_CHARGE_ACCOUNTING_REQUIRED",
      "This loading has separately posted order charges. Reconcile those charges before changing customer."
    );

  return trips;
}
function isUnexpectedPosting(
  posted: Awaited<ReturnType<typeof postDispatchTripFinancialTx>>,
  nextRevision: number,
  financial: NonNullable<Awaited<ReturnType<typeof readFinancial>>>
) {
  return (
    posted.replayed ||
    posted.revision !== nextRevision ||
    !money(posted.goodsSubtotal).eq(financial.goodsSubtotal) ||
    !money(posted.billableChargesTotal).eq(financial.billableChargesTotal) ||
    !money(posted.discountTotal).eq(financial.discountTotal) ||
    !money(posted.customerTotal).eq(financial.customerTotal)
  );
}

async function loadPostedDispatchSnapshots(
  trips: Record<string, unknown>[],
  scope: OrderScope,
  tx: DbTransaction,
  oldCustomerId: number | null
) {
  const snapshots = [];
  for (const trip of trips) {
    const tripScope = { ...scope, dispatchId: numberId(trip.dispatchId) };
    await lockTripOrder(tx, tripScope);
    const financial = await readFinancial(tx, tripScope);
    const source = await loadDispatchTripFinancialSource(tx, scope.companyId, scope.orderId, tripScope.dispatchId);
    if (
      !financial ||
      financial.status !== "POSTED" ||
      source.customerId !== oldCustomerId ||
      source.sourceFingerprint !== financial.sourceFingerprint
    ) {
      refuse(
        "TRIP_SOURCE_CHANGED",
        "The posted dispatch does not match its signed source. Accounting review is required."
      );
    }
    const date = String(trip.valuationDate ?? "");
    const nextRevision = financial.postingRevision + 1;
    if ((await readCharges(tx, financial.id, nextRevision, tripScope)).length) {
      refuse(
        "TRIP_CHARGES_CHANGED",
        "A replacement charge draft already exists. Resolve that draft before changing customer."
      );
    }
    snapshots.push({ tripScope, financial, source, date, nextRevision });
  }
  return snapshots;
}
